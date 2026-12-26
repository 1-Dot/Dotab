// 在设置清单里找。结果还是一项项设置，页面照样画，能直接改：
// - 搜到细项：连着它上面那一项一起给，别的细项不给；收着的展开
// - 搜到现在用不了的（比如没用背景图时的“模糊”）：说明要先开什么，按钮带过去
import { ref } from 'vue'
import { isShown, read, type Setting, type SettingGroup, type SettingPage } from './types'

const normalize = (text: string) => text.normalize('NFKC').toLowerCase()
export const wordsOf = (query: string): string[] => normalize(query).split(/\s+/).filter(Boolean)

// 越大越靠前
const enum Weight {
  none = 0,
  page = 1,
  desc = 2,
  keyword = 3,
  title = 4,
}

const weigh = (item: Setting, words: string[], around: string): number => {
  const options = item.select ? read(item.select.options).map((o) => o.label) : []
  const places: [string, Weight][] = [
    [read(item.title), Weight.title],
    [[item.keywords ?? '', ...options].join('\n'), Weight.keyword],
    [read(item.desc) ?? '', Weight.desc],
    [around, Weight.page],
  ]
  let total = 0
  for (const word of words) {
    const best = places.find(([text]) => normalize(text).includes(word))
    if (!best) return Weight.none
    total += best[1]
  }
  return total
}

interface Hit {
  item: Setting
  weight: number
}

export function searchSettings(pages: SettingPage[], query: string, reveal: (id: string) => void): SettingGroup[] {
  const words = wordsOf(query)
  if (!words.length) return []

  const locked = (item: Setting, needs: NonNullable<Setting['needs']>): Setting => ({
    id: item.id,
    title: item.title,
    icon: item.icon,
    indent: !item.icon,
    desc: needs.text,
    actions: [{ label: '前往', run: () => reveal(needs.id) }],
  })

  const find = (item: Setting, around: string): Hit | null => {
    const own = weigh(item, words, around)
    if (!isShown(item)) {
      if (own && item.needs) return { item: locked(item, item.needs), weight: own }
      // 整个不在时，里面的细项也一样要先开上面说的那个
      const child = item.needs && item.children?.map((c) => ({ c, weight: weigh(c, words, '') })).find((c) => c.weight)
      return child ? { item: locked({ ...child.c, icon: item.icon }, item.needs!), weight: child.weight } : null
    }
    // 自己的标题、说明就对得上：原样给，不拆细项
    if (own > words.length * Weight.page) return { item, weight: own }
    const children = (item.children ?? []).map((c) => find(c, '')).filter((hit) => hit !== null)
    if (children.length) {
      return {
        item: {
          ...item,
          children: children.map((hit) => hit.item),
          expander: item.expander && { ...item.expander, open: ref(true) },
        },
        weight: Math.max(...children.map((hit) => hit.weight)),
      }
    }
    return own ? { item, weight: own } : null
  }

  return pages
    .map((page) => {
      const hits = page.groups
        .flatMap((group) => group.items.map((item) => find(item, `${page.label}\n${group.title ?? ''}`)))
        .filter((hit) => hit !== null)
        .sort((a, b) => b.weight - a.weight)
      return { title: page.label, items: hits.map((hit) => hit.item), weight: hits[0]?.weight ?? 0 }
    })
    .filter((group) => group.items.length > 0)
    .sort((a, b) => b.weight - a.weight)
    .map(({ title, items }) => ({ title, items }))
}
