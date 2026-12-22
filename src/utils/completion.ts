import type { Shortcut } from '../stores/shortcuts'
import { preferCustomSearch, SITE_SEARCH_PATTERNS, siteSearchOf, type SiteSearch } from '../data/siteSearch'

export interface Completion {
  // 匹配到的快捷方式；只匹配到站内搜索网站时为 null
  shortcut: Shortcut | null
  // 名字补全的剩余部分，显示成灰字；按域名匹配时没有
  rest: string
  // 能在这个网站里站内搜索时，按 Tab 进入
  site: SiteSearch | null
}

const CJK = /[㐀-鿿豈-﫿]/

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}

// 输入两个以上字母（或一个汉字）、不含空格时开始补全：
// 1. 快捷方式名字的开头
// 2. 快捷方式域名的开头
// 3. 内置站内搜索网站的域名或名字的开头（只能 Tab 进站内搜索）
export function findCompletion(query: string, shortcuts: readonly Shortcut[]): Completion | null {
  const q = query.toLowerCase()
  if (!q || /\s/.test(q) || (q.length < 2 && !CJK.test(q))) return null

  for (const shortcut of shortcuts) {
    if (shortcut.name.toLowerCase().startsWith(q)) {
      return { shortcut, rest: shortcut.name.slice(query.length), site: siteSearchOf(shortcut) }
    }
  }
  for (const shortcut of shortcuts) {
    if (hostOf(shortcut.url).startsWith(q)) {
      return { shortcut, rest: '', site: siteSearchOf(shortcut) }
    }
  }
  const site = SITE_SEARCH_PATTERNS.find(
    (p) => p.pattern.replace(/\.\*$/, '').startsWith(q) || p.name.toLowerCase().startsWith(q),
  )
  return site ? { shortcut: null, rest: '', site: preferCustomSearch(site, shortcuts) } : null
}
