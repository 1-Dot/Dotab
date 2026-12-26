// 已打开就切过去：判断某个快捷方式的网站是不是已经在别的标签页里开着
//
// 规则：
// - 主机名相同（不计 www.），http 和 https 都算
// - 快捷方式只是网站首页（路径为空或 /）时，这个网站的任何页面都算开着
// - 快捷方式带路径（比如 github.com/1-Dot/Dotab）时，只有这个路径和它下面的页面才算
// - 子页面、稍后读这种指着某一页的，得正好是那一页（见 isSamePage）
import { stripTracking } from './cleanUrl'

export interface OpenTab {
  id: number
  windowId: number
  url: string
  title?: string
  lastAccessed: number
  pinned?: boolean
  audible?: boolean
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

// 同一个窗口里的排前面，再按最近看过的排
const nearestFirst = (ownWindowId: number | null) => (a: OpenTab, b: OpenTab) => {
  const wa = a.windowId === ownWindowId ? 1 : 0
  const wb = b.windowId === ownWindowId ? 1 : 0
  return wb - wa || b.lastAccessed - a.lastAccessed
}

// 这个网站开着的所有标签页
export function openTabsOf(shortcutUrl: string, tabs: readonly OpenTab[], ownWindowId: number | null): OpenTab[] {
  return tabs.filter((tab) => tabMatchesShortcut(shortcutUrl, tab.url)).sort(nearestFirst(ownWindowId))
}

// 是不是同一页：主机（不计 www.）、端口、路径、参数都一样，跟踪参数、参数的先后、结尾的 / 不算。
// # 后面是页内的位置时不算，是单页应用的路由（#/reply、#!/x）时算
const pageKey = (url: string): string | null => {
  const u = parse(stripTracking(url))
  if (!u) return null
  const params = [...u.searchParams].map(([name, value]) => JSON.stringify([name, value])).sort()
  const route = /^#!?\//.test(u.hash) ? u.hash.replace(/\/+$/, '') : ''
  return [host(u.hostname), u.port, u.pathname.replace(/\/+$/, ''), params.join('&'), route].join('\n')
}

export function isSamePage(a: string, b: string): boolean {
  const key = pageKey(a)
  return key !== null && key === pageKey(b)
}

// 同一页开着的归到一组，先后照旧
export function groupSamePages<T extends OpenTab>(tabs: readonly T[]): T[][] {
  const groups = new Map<string | number, T[]>()
  for (const tab of tabs) {
    const key = pageKey(tab.url) ?? tab.id
    const group = groups.get(key)
    if (group) group.push(tab)
    else groups.set(key, [tab])
  }
  return [...groups.values()]
}

// 同一页开着的这几个里哪些是多余的。固定的标签页都留着；没有固定的就留正在出声的那个，再没有就留排在最前的
export function extraTabs<T extends OpenTab>(group: readonly T[]): T[] {
  if (group.some((tab) => tab.pinned)) return group.filter((tab) => !tab.pinned)
  const keep = group.find((tab) => tab.audible) ?? group[0]
  return group.filter((tab) => tab !== keep)
}

// 正开着这一页的标签页，最该切过去的那个
export function openTabOfPage(url: string, tabs: readonly OpenTab[], ownWindowId: number | null): OpenTab | null {
  const key = pageKey(url)
  if (key === null) return null
  return tabs.filter((tab) => pageKey(tab.url) === key).sort(nearestFirst(ownWindowId))[0] ?? null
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
