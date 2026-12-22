// 189 已打开就切过去：判断某个快捷方式的网站是不是已经在别的标签页里开着
//
// 规则：
// - 主机名相同（不计 www.），http 和 https 都算
// - 快捷方式只是网站首页（路径为空或 /）时，这个网站的任何页面都算开着
// - 快捷方式带路径（比如 github.com/1-Dot/Dotab）时，只有这个路径和它下面的页面才算
export interface OpenTab {
  id: number
  windowId: number
  url: string
  title?: string
  lastAccessed: number
}

const host = (h: string) => h.toLowerCase().replace(/^www\./, '')

const parse = (url: string): URL | null => {
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null
  } catch {
    return null
  }
}

export function tabMatchesShortcut(shortcutUrl: string, tabUrl: string): boolean {
  const s = parse(shortcutUrl)
  const t = parse(tabUrl)
  if (!s || !t || host(s.hostname) !== host(t.hostname)) return false
  const path = s.pathname.replace(/\/+$/, '')
  if (!path) return true
  const tabPath = t.pathname.replace(/\/+$/, '')
  return tabPath === path || tabPath.startsWith(path + '/')
}

// 250 这个网站开着的所有标签页。同一个窗口里的排前面，再按最近看过的排
export function openTabsOf(shortcutUrl: string, tabs: readonly OpenTab[], ownWindowId: number | null): OpenTab[] {
  return tabs
    .filter((tab) => tabMatchesShortcut(shortcutUrl, tab.url))
    .sort((a, b) => {
      const wa = a.windowId === ownWindowId ? 1 : 0
      const wb = b.windowId === ownWindowId ? 1 : 0
      return wb - wa || b.lastAccessed - a.lastAccessed
    })
}

// 直接点图标时切到哪一个：排在最前的那个
export const pickOpenTab = (shortcutUrl: string, tabs: readonly OpenTab[], ownWindowId: number | null): OpenTab | null =>
  openTabsOf(shortcutUrl, tabs, ownWindowId)[0] ?? null

// 图标下的短横：开着几页就分成几段，最多 5 段（再多也是 5 段，具体哪几页看右键菜单）。
// 段多了每段短一点，整条从 8px 长到最多 28px，不到图标的一半。段与段之间空 2px；
// 总宽都是双数，居中时边缘正好落在像素上，不发虚
export const MAX_TAB_SEGMENTS = 5
const SEGMENT_WIDTHS = [0, 8, 6, 4, 4, 4]
export const tabSegmentWidth = (count: number): number => SEGMENT_WIDTHS[Math.min(Math.max(count, 0), MAX_TAB_SEGMENTS)]
