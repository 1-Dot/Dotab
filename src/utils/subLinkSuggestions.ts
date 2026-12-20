// 239 子页面从历史推荐：编辑子页面时，从浏览记录和开着的标签页里找出这个网站你最常去的几页。
// 只在本机读，不往外发；搜索结果页、登录页不推荐。
import { isSearchResultsUrl } from '../data/searchEngines'
import { pageLinkName, siteDomain, siteHost, siteMatchLevel } from '../model/siteMatch'
import { shortcutUrlKey } from './newShortcut'
import { stripTracking } from './cleanUrl'

export interface PageVisit {
  url: string
  title: string
  visitCount: number
  typedCount: number
  lastVisit: number
  open?: boolean // 现在正开着
}

export interface SubLinkSuggestion {
  name: string
  url: string
  open: boolean
}

// 登录、退出、授权回调这类页面加成子页面没有意义
const AUTH = /(^|[/._-])(log-?in|log-?out|sign-?in|sign-?up|sign-?out|signin|oauth2?|auth(orize)?|callback|sso|passport|register)([/._?-]|$)/i

const DAY = 86400e3

const parse = (url: string): URL | null => {
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null
  } catch {
    return null
  }
}

// 同一页的不同写法（跟踪参数、# 后面、结尾的 /）合成一条
const pageKey = (url: string) => shortcutUrlKey(stripTracking(url))

export function rankSubLinkSuggestions(
  shortcut: { url: string; name: string },
  visits: readonly PageVisit[],
  exclude: readonly string[] = [],
  options: { max?: number; now?: number } = {},
): SubLinkSuggestion[] {
  const max = options.max ?? 6
  const now = options.now ?? Date.now()
  const excluded = new Set([shortcut.url, ...exclude].map(pageKey))
  const merged = new Map<string, PageVisit & { best: number }>()
  for (const visit of visits) {
    const u = parse(visit.url)
    if (!u || !siteMatchLevel(shortcut.url, visit.url)) continue
    if (isSearchResultsUrl(visit.url) || AUTH.test(u.hostname + u.pathname)) continue
    const key = pageKey(visit.url)
    if (excluded.has(key)) continue
    const entry = merged.get(key)
    if (!entry) {
      merged.set(key, { ...visit, url: stripTracking(visit.url).replace(/#.*$/, ''), best: visit.visitCount })
      continue
    }
    entry.visitCount += visit.visitCount
    entry.typedCount += visit.typedCount
    entry.lastVisit = Math.max(entry.lastVisit, visit.lastVisit)
    entry.open = entry.open || visit.open
    // 名字用去得最多的那条记录的标题；开着的标签页标题更新
    if (visit.title && (visit.open || visit.visitCount > entry.best || !entry.title)) {
      entry.title = visit.title
      entry.best = Math.max(entry.best, visit.visitCount)
    }
  }
  const scored = [...merged.values()]
    // 只去过一次的（看过的某个视频、某篇文章）不算常去，除非正开着或者是亲手输入的
    .filter((entry) => entry.visitCount >= 2 || entry.typedCount > 0 || entry.open)
    .map((entry) => {
      const depth = parse(entry.url)!.pathname.split('/').filter(Boolean).length
      const score =
        entry.visitCount +
        entry.typedCount * 3 +
        (entry.open ? 3 : 0) +
        (now - entry.lastVisit < 7 * DAY ? 2 : 0) +
        // 浅一点的页面（通知、动态、收藏夹）更像入口，比某一篇内容更适合当子页面
        Math.max(0, 3 - depth) * 0.5
      return { entry, score }
    })
    .sort((a, b) => b.score - a.score || b.entry.lastVisit - a.entry.lastVisit)
  const out: SubLinkSuggestion[] = []
  const names = new Set<string>()
  for (const { entry } of scored) {
    if (out.length >= max) break
    const name = pageLinkName(entry.url, entry.title, [shortcut.name])
    // 名字一样的（同一页带不同参数）只留分高的
    if (names.has(name)) continue
    names.add(name)
    out.push({ name, url: entry.url, open: !!entry.open })
  }
  return out
}

// --- 从浏览器里读 ---
interface ChromeLike {
  history?: {
    search(q: { text: string; startTime?: number; maxResults?: number }): Promise<
      { url?: string; title?: string; visitCount?: number; typedCount?: number; lastVisitTime?: number }[]
    >
  }
  tabs?: {
    query(info: Record<string, unknown>): Promise<{ url?: string; title?: string; incognito?: boolean; lastAccessed?: number }[]>
  }
}

const api = (): ChromeLike => (globalThis as { chrome?: ChromeLike }).chrome ?? {}

export async function loadSiteVisits(shortcutUrl: string, days = 90): Promise<PageVisit[]> {
  const u = parse(shortcutUrl)
  if (!u) return []
  const chrome = api()
  // 按网站主域名搜，子域名（t.bilibili.com）也能搜到；具体算不算这个网站由 siteMatchLevel 决定
  const text = siteHost(u.hostname) === siteDomain(u.hostname) ? siteDomain(u.hostname) : siteHost(u.hostname)
  const [history, tabs] = await Promise.all([
    chrome.history
      ?.search({ text, startTime: Date.now() - days * DAY, maxResults: 2000 })
      .catch(() => []) ?? Promise.resolve([]),
    chrome.tabs?.query({}).catch(() => []) ?? Promise.resolve([]),
  ])
  const visits: PageVisit[] = []
  for (const item of history) {
    if (!item.url) continue
    visits.push({
      url: item.url,
      title: item.title ?? '',
      visitCount: item.visitCount ?? 0,
      typedCount: item.typedCount ?? 0,
      lastVisit: item.lastVisitTime ?? 0,
    })
  }
  for (const tab of tabs) {
    if (!tab.url || tab.incognito) continue
    visits.push({ url: tab.url, title: tab.title ?? '', visitCount: 0, typedCount: 0, lastVisit: tab.lastAccessed ?? 0, open: true })
  }
  return visits
}
