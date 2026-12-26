// 读浏览器里的东西：浏览记录、收藏夹、打开的标签页。不在扩展里（开发模式）时都返回空。
import { isSearchResultsUrl, isEngineId, engineOfResultsUrl, type EngineId } from '../../data/searchEngines'
import { SEARCH_ENGINE_KEY } from '../../data/storageKeys'
import { setLocation } from '../../open/location'

export interface HistoryEntry {
  url: string
  title: string
  visitCount: number
  typedCount: number
  lastVisit: number
}

export interface BookmarkEntry {
  url: string
  title: string
}

export interface TabEntry {
  url: string
  title: string
  tabId: number
  windowId: number
}

// 其他设备上开着的标签页（来自 Chrome 同步）
export interface DeviceTab {
  url: string
  title: string
  device: string
  lastVisit: number
}

interface SessionTab {
  url?: string
  title?: string
  active?: boolean
  index?: number
}

interface ClosedTab {
  url?: string
  sessionId?: string
}

interface ChromeLike {
  sessions?: {
    getRecentlyClosed?(): Promise<{ tab?: ClosedTab; window?: { sessionId?: string; tabs?: ClosedTab[] } }[]>
    restore?(sessionId: string): Promise<unknown>
    getDevices(filter?: { maxResults?: number }): Promise<
      { deviceName: string; sessions: { lastModified: number; window?: { tabs?: SessionTab[] }; tab?: SessionTab }[] }[]
    >
  }
  history?: {
    search(q: { text: string; startTime?: number; maxResults?: number }): Promise<
      { url?: string; title?: string; visitCount?: number; typedCount?: number; lastVisitTime?: number }[]
    >
    deleteUrl(details: { url: string }): Promise<void>
    getVisits?(details: { url: string }): Promise<{ visitTime?: number; transition?: string }[]>
  }
  bookmarks?: {
    search(query: string): Promise<{ url?: string; title: string }[]>
  }
  tabs?: {
    query(info: Record<string, unknown>): Promise<{ id?: number; windowId: number; url?: string; title?: string }[]>
    getCurrent(): Promise<{ id?: number; index?: number; windowId?: number } | undefined>
    update(id: number, props: { active?: boolean; url?: string }): Promise<unknown>
    remove(id: number): Promise<void>
    create(props: { url: string; active: boolean; index?: number; openerTabId?: number }): Promise<unknown>
  }
  windows?: { update(id: number, props: { focused: boolean }): Promise<unknown> }
  storage?: { local: { get(keys: string[]): Promise<Record<string, unknown>> } }
}

const api = (): ChromeLike => (globalThis as { chrome?: ChromeLike }).chrome ?? {}

// 只推荐普通网页和本地文件
const openable = (url: string | undefined): url is string => !!url && /^(https?|file):\/\//i.test(url)

export async function searchHistory(text: string): Promise<HistoryEntry[]> {
  const history = api().history
  if (!history) return []
  try {
    const items = await history.search({ text, startTime: 0, maxResults: 150 })
    return items
      .filter((item) => openable(item.url) && !isSearchResultsUrl(item.url))
      .map((item) => ({
        url: item.url!,
        title: item.title ?? '',
        visitCount: item.visitCount ?? 0,
        typedCount: item.typedCount ?? 0,
        lastVisit: item.lastVisitTime ?? 0,
      }))
  } catch {
    return []
  }
}

// 补全用的浏览记录：最近 90 天里的网页，读一次留着用，打第一个字时不用等查询
const INDEX_DAYS = 90
let historyIndex: { at: number; list: HistoryEntry[] } | null = null

export async function loadHistoryIndex(maxAge = 30_000): Promise<HistoryEntry[]> {
  if (historyIndex && Date.now() - historyIndex.at < maxAge) return historyIndex.list
  const history = api().history
  if (!history) return []
  try {
    const items = await history.search({ text: '', startTime: Date.now() - INDEX_DAYS * 86400e3, maxResults: 5000 })
    const list = items
      .filter((item) => openable(item.url) && /^https?:/i.test(item.url!) && !isSearchResultsUrl(item.url))
      .map((item) => ({
        url: item.url!,
        title: item.title ?? '',
        visitCount: item.visitCount ?? 0,
        typedCount: item.typedCount ?? 0,
        lastVisit: item.lastVisitTime ?? 0,
      }))
    historyIndex = { at: Date.now(), list }
    return list
  } catch {
    return historyIndex?.list ?? []
  }
}

// 亲手输入、从地址栏选的、首页按钮打开的都算“输入”，和 Chrome 地址栏计 typed 的方式一样
const TYPED_TRANSITIONS = new Set(['typed', 'generated', 'keyword', 'auto_bookmark'])
const visitCache = new Map<string, { last: number; visits: { time: number; typed: boolean }[] }>()

// 常去的几十个网页逐次读访问记录（每次是输入的还是点进来的、什么时候），算更准的常用分
export async function loadVisits(
  entries: HistoryEntry[],
  limit = 60,
): Promise<Map<string, { time: number; typed: boolean }[]>> {
  const history = api().history
  const out = new Map<string, { time: number; typed: boolean }[]>()
  if (!history?.getVisits) return out
  const top = [...entries]
    .sort((a, b) => b.typedCount * 20 + b.visitCount - (a.typedCount * 20 + a.visitCount))
    .slice(0, limit)
  await Promise.all(
    top.map(async (entry) => {
      const cached = visitCache.get(entry.url)
      if (cached && cached.last === entry.lastVisit) {
        out.set(entry.url, cached.visits)
        return
      }
      try {
        const raw = await history.getVisits!({ url: entry.url })
        const visits = raw
          .filter((v) => typeof v.visitTime === 'number')
          .map((v) => ({ time: v.visitTime!, typed: TYPED_TRANSITIONS.has(v.transition ?? '') }))
        visitCache.set(entry.url, { last: entry.lastVisit, visits })
        out.set(entry.url, visits)
      } catch {
        // 读不到就按次数估
      }
    }),
  )
  return out
}

export async function deleteHistoryUrl(url: string): Promise<boolean> {
  try {
    await api().history?.deleteUrl({ url })
    return true
  } catch {
    return false
  }
}

export async function searchBookmarks(text: string): Promise<BookmarkEntry[]> {
  const bookmarks = api().bookmarks
  if (!bookmarks) return []
  try {
    const items = await bookmarks.search(text)
    return items
      .filter((item) => openable(item.url))
      .slice(0, 80)
      .map((item) => ({ url: item.url!, title: item.title }))
  } catch {
    return []
  }
}

let currentTabId: number | null | undefined

const ownTabId = async (): Promise<number | null> => {
  if (currentTabId !== undefined) return currentTabId
  try {
    currentTabId = (await api().tabs?.getCurrent())?.id ?? null
  } catch {
    currentTabId = null
  }
  return currentTabId
}

export async function listTabs(): Promise<TabEntry[]> {
  const tabs = api().tabs
  if (!tabs) return []
  try {
    const [all, own] = await Promise.all([tabs.query({}), ownTabId()])
    return all
      .filter((tab) => tab.id !== undefined && tab.id !== own && openable(tab.url))
      .map((tab) => ({ url: tab.url!, title: tab.title ?? '', tabId: tab.id!, windowId: tab.windowId }))
  } catch {
    return []
  }
}

// 没登录或没开同步时就是空的
export async function listDeviceTabs(): Promise<DeviceTab[]> {
  const sessions = api().sessions
  if (!sessions?.getDevices) return []
  try {
    const devices = await sessions.getDevices({ maxResults: 10 })
    const out: DeviceTab[] = []
    for (const device of devices) {
      for (const session of device.sessions ?? []) {
        // lastModified 是秒
        const lastVisit = (session.lastModified ?? 0) * 1000
        const tabs = session.window?.tabs ?? (session.tab ? [session.tab] : [])
        // 每个窗口里正在看的那页排前面
        const ordered = [...tabs].sort((a, b) => Number(!!b.active) - Number(!!a.active))
        for (const tab of ordered) {
          if (!tab.url || !/^https?:\/\//i.test(tab.url)) continue
          out.push({ url: tab.url, title: tab.title ?? '', device: device.deviceName || '其他设备', lastVisit })
        }
      }
    }
    return out.slice(0, 300)
  } catch {
    return []
  }
}

// 切到那个标签页。这个新标签页还什么都没打开过时顺手关掉，和地址栏一样
export async function switchToTab(tab: TabEntry): Promise<boolean> {
  const chrome = api()
  if (!chrome.tabs) return false
  try {
    await chrome.tabs.update(tab.tabId, { active: true })
    await chrome.windows?.update(tab.windowId, { focused: true })
  } catch {
    return false
  }
  const own = await ownTabId()
  if (own !== null && window.history.length <= 1) void chrome.tabs.remove(own).catch(() => {})
  return true
}

export async function closeTab(id: number): Promise<boolean> {
  const tabs = api().tabs
  if (!tabs) return false
  try {
    await tabs.remove(id)
    return true
  } catch {
    return false
  }
}

// 把刚关掉的一页找回来：从 Chrome 最近关掉的里恢复，看到哪儿、前进后退都在（和 Ctrl+Shift+T 一样会切过去）。
// 那一页是窗口里最后一页时，记下的是整个窗口。都找不到就在后台重新打开这个网址
export async function reopenTab(url: string): Promise<void> {
  const sessions = api().sessions
  try {
    for (const { tab, window: win } of (await sessions?.getRecentlyClosed?.()) ?? []) {
      const lastOne = win?.tabs?.length === 1 && win.tabs[0].url === url ? win.sessionId : undefined
      const id = tab?.url === url ? tab.sessionId : lastOne
      if (!id || !sessions?.restore) continue
      await sessions.restore(id)
      return
    }
  } catch {
    // 恢复不了就重新打开
  }
  openInNewTab(url)
}

// 一次关掉的几页都找回来，然后回到这个新标签页，不停在最后找回来的那一页上。
// urls 按关掉的先后；从最后关的开始找，才能各回各的位置
export async function reopenTabs(urls: readonly string[]): Promise<void> {
  const own = await api().tabs?.getCurrent().catch(() => undefined)
  for (const url of [...urls].reverse()) await reopenTab(url)
  if (own?.id === undefined) return
  try {
    await api().tabs?.update(own.id, { active: true })
    if (own.windowId !== undefined) await api().windows?.update(own.windowId, { focused: true })
  } catch {
    // 这个新标签页自己也关了
  }
}

// Ctrl 或中键点：在后台新标签页打开，和浏览器里点链接一样；Alt+回车在前台打开
export function openInNewTab(url: string, active = false) {
  const tabs = api().tabs
  if (tabs) void tabs.create({ url, active }).catch(() => window.open(url, '_blank', 'noopener'))
  else window.open(url, '_blank', 'noopener')
}

// 一次在几个站里搜：每个网址一个标签页，按顺序排在这个标签页右边。
// 用标签页接口开，一次开几个也不会被浏览器当成弹窗拦下。
// inPlace：第一个在这个标签页打开，其余在后台；否则全开新标签页，foreground 时第一个切过去
export async function openSearchTabs(urls: string[], options: { inPlace: boolean; foreground?: boolean }) {
  if (urls.length === 0) return
  const tabs = api().tabs
  const rest = options.inPlace ? urls.slice(1) : urls
  if (tabs) {
    let own: number | null = null
    let index: number | undefined
    try {
      const current = await tabs.getCurrent()
      own = current?.id ?? null
      index = current?.index !== undefined ? current.index + 1 : undefined
    } catch {
      own = null
    }
    await Promise.all(
      rest.map((url, i) =>
        tabs
          .create({
            url,
            active: !options.inPlace && !!options.foreground && i === 0,
            ...(index !== undefined ? { index: index + i } : {}),
            ...(own !== null ? { openerTabId: own } : {}),
          })
          .catch(() => window.open(url, '_blank', 'noopener')),
      ),
    )
  } else {
    for (const url of rest) window.open(url, '_blank', 'noopener')
  }
  if (options.inPlace) setLocation(urls[0])
}

// chrome://、about:、file:// 这类地址网页里不能直接跳，要用标签页接口在这个标签页打开
export async function openInThisTab(url: string): Promise<boolean> {
  const tabs = api().tabs
  const own = await ownTabId()
  if (!tabs || own === null) return false
  try {
    await tabs.update(own, { url })
    return true
  } catch {
    return false
  }
}

// --- 默认搜索引擎是哪个 ---
// 后台在你搜索后记下的（最准）；没有时按最近一个月浏览记录里最常出现的搜索引擎猜
export const LEARNED_ENGINE_KEY = SEARCH_ENGINE_KEY

let guessed: Promise<EngineId | null> | null = null

export function guessDefaultEngine(): Promise<EngineId | null> {
  guessed ??= (async () => {
    const chrome = api()
    try {
      const stored = await chrome.storage?.local.get([LEARNED_ENGINE_KEY])
      const learned = (stored?.[LEARNED_ENGINE_KEY] as { id?: unknown } | undefined)?.id
      if (isEngineId(learned)) return learned
    } catch {
      // 读不到就往下猜
    }
    if (!chrome.history) return null
    try {
      const items = await chrome.history.search({
        text: '',
        startTime: Date.now() - 30 * 24 * 3600 * 1000,
        maxResults: 3000,
      })
      const counts = new Map<EngineId, number>()
      for (const item of items) {
        const id = item.url ? engineOfResultsUrl(item.url) : null
        if (id) counts.set(id, (counts.get(id) ?? 0) + (item.visitCount ?? 1))
      }
      let best: EngineId | null = null
      for (const [id, count] of counts) if (!best || count > counts.get(best)!) best = id
      return best
    } catch {
      return null
    }
  })()
  return guessed
}
