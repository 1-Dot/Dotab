// 268 标签栏右键：在浏览器顶上的标签上右键，直接放进稍后读或加成快捷方式；选中了几个就一起放。
// Chrome 150 起标签的右键菜单才收扩展的项。更早的版本给 'tab' 会直接报错，认不出来就不加，网页上的右键照旧。
import { READ_LATER_KEY, SHORTCUTS_KEY } from '../data/storageKeys'
import { addPagesToReadLater, type PageLike } from '../model/readLater'
import { pageLinkName } from '../model/siteMatch'
import { defaultShortcutName, findSameUrl, isPageUrl } from '../utils/newShortcut'

const ADD_ID = 'dotab-tab-add'
const READ_LATER_ID = 'dotab-tab-read-later'

export interface AddCount {
  added: number
  // 本来就有
  exists: number
  // 不是网页（chrome:// 这类）
  invalid: number
  failed: number
  // 架子放不下的
  full?: number
}

export const createTabMenu = () => {
  if (!chrome.contextMenus.ContextType?.TAB) return
  chrome.contextMenus.create({ id: ADD_ID, title: '添加到 Micatab', contexts: ['tab'] })
  chrome.contextMenus.create({ id: READ_LATER_ID, title: '放进 Micatab 稍后读', contexts: ['tab'] })
}

// 点的时候 Chrome 只给右键的那一个标签。它在选中的几个里时，这几个都算，按标签栏的顺序；
// 右键的是没选中的那个时，和 Chrome 自己的菜单一样只算它
export const clickedTabs = async (tab: chrome.tabs.Tab): Promise<chrome.tabs.Tab[]> => {
  try {
    const selected = await chrome.tabs.query({ windowId: tab.windowId, highlighted: true })
    if (selected.some((t) => t.id === tab.id)) return selected.sort((a, b) => a.index - b.index)
  } catch {
    // 读不到就只算这一个
  }
  return [tab]
}

const isHome = (url: string) => {
  const u = new URL(url)
  return u.pathname === '/' && !u.search
}

// 名字和“添加到 Micatab”一样用网站名。几个页面会撞成同一个名字时（同一个网站开了几页，或者已经有叫这个的），
// 首页留着网站名，其余的用网页标题
const nameFor = (page: PageLike & { url: string }, taken: readonly string[]) => {
  const name = defaultShortcutName(page.url)
  return isHome(page.url) || !taken.includes(name) ? name : pageLinkName(page.url, page.title ?? '', [name])
}

export const addPagesAsShortcuts = async (pages: readonly PageLike[]): Promise<AddCount> => {
  const links = pages.filter((page): page is PageLike & { url: string } => isPageUrl(page.url))
  const count: AddCount = { added: 0, exists: 0, invalid: pages.length - links.length, failed: 0 }
  if (!links.length) return count
  try {
    const stored = await chrome.storage.local.get([SHORTCUTS_KEY])
    const list = Array.isArray(stored[SHORTCUTS_KEY]) ? (stored[SHORTCUTS_KEY] as { name?: string; url: string }[]) : []
    const fresh: (PageLike & { url: string })[] = []
    for (const page of links) {
      if (findSameUrl([...list, ...fresh], page.url)) count.exists++
      else fresh.push(page)
    }
    if (!fresh.length) return count
    const next = [
      ...list,
      ...fresh.map((page) => {
        const others = fresh.filter((other) => other !== page).map((other) => defaultShortcutName(other.url))
        const name = nameFor(page, [...list.map((s) => s.name ?? ''), ...others])
        return { id: crypto.randomUUID(), name, url: page.url }
      }),
    ]
    await chrome.storage.local.set({ [SHORTCUTS_KEY]: next })
    count.added = fresh.length
  } catch {
    count.failed = links.length - count.exists
  }
  return count
}

type Target = 'shortcut' | 'readLater'

// 不是标签栏上的那两项时返回 false。show 把结果写到工具栏图标上，在那个窗口正看着的标签页上显示：
// 右键的常常是后台的标签，写在它自己身上看不见
export const handleTabMenu = (
  info: Pick<chrome.contextMenus.OnClickData, 'menuItemId'>,
  tab: chrome.tabs.Tab | undefined,
  show: (count: AddCount, tabId: number | undefined, target: Target) => unknown,
): boolean => {
  const target: Target | null = info.menuItemId === ADD_ID ? 'shortcut' : info.menuItemId === READ_LATER_ID ? 'readLater' : null
  if (!target) return false
  if (!tab) return true
  void (async () => {
    // 刚开始打开的标签还没有网址，用它要去的那个
    const pages = (await clickedTabs(tab)).map((t) => ({ url: t.url || t.pendingUrl, title: t.title }))
    const count = target === 'readLater' ? await addPagesToReadLater(READ_LATER_KEY, pages) : await addPagesAsShortcuts(pages)
    const [active] = await chrome.tabs.query({ windowId: tab.windowId, active: true }).catch(() => [])
    await show(count, active?.id ?? tab.id, target)
  })()
  return true
}
