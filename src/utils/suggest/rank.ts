// 把各处找到的网页合在一起、打分、排出推荐列表。纯函数，方便测试。
//
// 排法参考 Chrome 地址栏：
// - 同一个网页（忽略 http/https、www 和末尾的 /）只出现一次，来源合并
// - 每个词都要在标题或网址里出现；网址开头、域名开头匹配的分最高，其次是词的开头
// - 常去、亲手输入过、最近去过、收藏过、Micatab 里有快捷方式的加分
// - 很有把握的网页排在搜索联想前面，其余排在后面
import type { EngineSuggestion } from './engine'

// pick：你以前打同样的字时选过它
// device：其他设备上开着
export type UrlSource = 'shortcut' | 'tab' | 'bookmark' | 'history' | 'pick' | 'device' | 'engine'

export interface UrlCandidate {
  url: string
  title: string
  source: UrlSource
  visitCount?: number
  typedCount?: number
  lastVisit?: number
  tabId?: number
  windowId?: number
  device?: string
  visitScore?: number // 按最近几次访问算出的常用分（见 visitScore）
}

export interface UrlRow {
  kind: 'url'
  key: string
  url: string
  title: string
  // 显示的图标和右侧标签按这个来：打开的标签页 > 快捷方式 > 收藏夹 > 浏览记录 > 引擎推荐
  source: UrlSource
  tabId?: number
  windowId?: number
  inHistory: boolean // 能从浏览记录里删掉
  picked: boolean // 你以前打同样的字时选过它（能“不再推荐”）
  bookmarked: boolean // 也在收藏夹里（标签页优先显示时仍然标个星）
  device?: string // 在哪台设备上开着
  score: number
}

export interface SearchRow {
  kind: 'search'
  key: string
  text: string
  detail?: string
  image?: string
  color?: string
  prefix?: string
  shown?: string
  answer?: boolean
}

// 编号直达（BV 号、owner/repo 等），排在最前面
export interface JumpRow {
  kind: 'jump'
  key: string
  url: string
  label: string
  target: string
}

export type SuggestionRow = UrlRow | SearchRow | JumpRow

export interface Autofill {
  // 补全后的完整文字，例如 github.com
  text: string
  url: string
}

// 从推荐列表拖出来的网页带着这个类型，搜索框认得出来
export const SUGGESTION_DRAG_TYPE = 'application/x-dotab-suggestion'

const SOURCE_ORDER: UrlSource[] = ['tab', 'shortcut', 'bookmark', 'history', 'pick', 'device', 'engine']

const CJK = /[㐀-鿿豈-﫿぀-ヿ가-힯]/

export const urlKey = (url: string): string =>
  url
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/#.*$/, '')
    .replace(/\/$/, '')
    .toLowerCase()

export const displayUrl = (url: string): string => {
  let text = url.replace(/^https?:\/\//i, '').replace(/^www\./i, '')
  try {
    text = decodeURI(text)
  } catch {
    // 保持原样
  }
  return text.replace(/\/$/, '')
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}

export const queryTerms = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean)

const WORD_START = /[^\p{L}\p{N}]/u

// 这个词是不是从某个“词”的开头开始出现
const atWordStart = (hay: string, term: string): boolean => {
  let from = 0
  for (;;) {
    const i = hay.indexOf(term, from)
    if (i < 0) return false
    if (i === 0 || WORD_START.test(hay[i - 1]) || CJK.test(term)) return true
    from = i + 1
  }
}

// 匹配得多好；不匹配时返回 0
export function matchQuality(query: string, url: string, title: string): number {
  const terms = queryTerms(query)
  if (!terms.length) return 0
  const t = title.toLowerCase()
  const u = displayUrl(url).toLowerCase()
  for (const term of terms) {
    if (!t.includes(term) && !u.includes(term)) return 0
  }
  const q = terms.join(' ')
  if (terms.length === 1 && hostOf(url).startsWith(q)) return 100
  if (u.startsWith(q)) return 90
  if (t.startsWith(q)) return 70
  if (terms.every((term) => atWordStart(t, term) || atWordStart(u, term))) return 60
  // 词中间匹配只认长一点的词，免得一个字母到处都中
  if (terms.every((term) => term.length >= 3 || CJK.test(term))) return 30
  return 0
}

const DAY = 24 * 3600 * 1000

// 常用程度，参考 Chrome 地址栏的做法：
// - 亲手在地址栏输入过的次数比点链接进去的次数重要得多
// - 次数取对数，去过 1000 次的不会把其他一切压下去
// - 越久没去分越低（两周减半，但最多降到四成），只看次数不看时间的话老网页会一直霸榜
// - 打开着的标签页、收藏夹、Micatab 快捷方式再加分；打开着的标签页加得多，免得被挤出列表
export function frecency(
  c: Pick<Merged, 'visitCount' | 'typedCount' | 'lastVisit' | 'sources'> & { visitScore?: number },
  now: number,
): number {
  const often = Math.log2(1 + c.typedCount) * 22 + Math.log2(1 + c.visitCount) * 8
  let recency = 0.6
  if (c.lastVisit) {
    const days = Math.max(0, now - c.lastVisit) / DAY
    recency = 0.4 + 0.6 * Math.pow(0.5, days / 14)
  }
  let score = often * recency
  // 有逐次访问记录时，按最近几次是亲手输入还是点进来的再加一点（visitScore 已经含了时间）
  if (c.visitScore) score += Math.log2(1 + c.visitScore) * 6
  if (c.lastVisit && now - c.lastVisit < DAY) score += 6
  if (c.sources.has('shortcut')) score += 25
  if (c.sources.has('bookmark')) score += 20
  if (c.sources.has('tab')) score += 30
  if (c.sources.has('device')) score += 10
  return score
}

interface Merged {
  url: string
  title: string
  sources: Set<UrlSource>
  visitCount: number
  typedCount: number
  lastVisit: number
  tabId?: number
  windowId?: number
  device?: string
  visitScore: number
}

// 照 Chrome 地址栏（HistoryQuick 打分）的思路，用最近 10 次访问算常用分：
// 亲手输入或从地址栏选的一次顶 20 次点链接进来的，越久以前的越不算数，
// 再按总访问次数把这 10 次外推回去
export interface VisitLike {
  time: number
  typed: boolean
}
const recencyWeight = (days: number): number => {
  if (days <= 4) return 1
  if (days <= 14) return 0.7
  if (days <= 31) return 0.5
  if (days <= 90) return 0.3
  return 0.1
}
export function visitScore(visits: VisitLike[], visitCount: number, now = Date.now()): number {
  const recent = [...visits].sort((a, b) => b.time - a.time).slice(0, 10)
  if (!recent.length) return 0
  let sum = 0
  for (const v of recent) sum += (v.typed ? 20 : 1) * recencyWeight(Math.max(0, now - v.time) / DAY)
  return (sum / recent.length) * Math.max(recent.length, visitCount)
}

export function mergeCandidates(list: UrlCandidate[]): Merged[] {
  const byKey = new Map<string, Merged>()
  for (const c of list) {
    const key = urlKey(c.url)
    let m = byKey.get(key)
    if (!m) {
      m = { url: c.url, title: c.title, sources: new Set(), visitCount: 0, typedCount: 0, lastVisit: 0, visitScore: 0 }
      byKey.set(key, m)
    }
    m.sources.add(c.source)
    if (!m.title && c.title) m.title = c.title
    // 快捷方式和收藏夹的名字是你自己起的，优先用
    if ((c.source === 'shortcut' || c.source === 'bookmark') && c.title) m.title = c.title
    m.visitCount = Math.max(m.visitCount, c.visitCount ?? 0)
    m.typedCount = Math.max(m.typedCount, c.typedCount ?? 0)
    m.lastVisit = Math.max(m.lastVisit, c.lastVisit ?? 0)
    m.visitScore = Math.max(m.visitScore, c.visitScore ?? 0)
    if (c.device && !m.device) m.device = c.device
    if (c.tabId !== undefined) {
      m.tabId = c.tabId
      m.windowId = c.windowId
      m.url = c.url // 切换标签页时以标签页的地址为准
    }
  }
  return [...byKey.values()]
}

// boost：按网址给的额外分（例如你以前打同样的字时选过它）
export function rankUrls(
  query: string,
  list: UrlCandidate[],
  now = Date.now(),
  boost: (url: string) => number = () => 0,
): UrlRow[] {
  const rows: UrlRow[] = []
  for (const m of mergeCandidates(list)) {
    const extra = boost(m.url)
    // 选过的网页即使标题和网址里没有你打的字也列出来
    const quality = Math.max(matchQuality(query, m.url, m.title), extra > 0 ? 90 : 0)
    if (!quality) continue
    // 只来自引擎的网址没有访问数据，给个中间分
    const base = (m.sources.size === 1 && m.sources.has('engine') ? 20 : frecency(m, now)) + extra
    rows.push({
      kind: 'url',
      key: 'u:' + urlKey(m.url),
      url: m.url,
      title: m.title,
      source: SOURCE_ORDER.find((s) => m.sources.has(s))!,
      tabId: m.tabId,
      windowId: m.windowId,
      inHistory: m.sources.has('history'),
      picked: extra > 0,
      bookmarked: m.sources.has('bookmark'),
      device: m.sources.has('tab') ? undefined : m.device,
      score: quality + base,
    })
  }
  return rows.sort((a, b) => b.score - a.score)
}

// 像地址栏一样把网址直接补进输入框，参考 Chrome 的 HistoryURL 补全：
// - 只补亲手输入过的网站，或者常去的（几次以上）、收藏过、你在这里选过的
// - 打网站开头（忽略 www.）就补；同一个网站的各个页面合起来算，常去某个网站的几个子页面也能把网站补出来
// - 打到路径了，或者你打这些字时选过某个网页，补整个网址
// - 多个网站都能补时，选按访问次数、亲手输入次数和远近算下来最常用的那个，一个字也补
const hostWeight = (m: Merged, now: number): number => {
  if (m.visitScore) return m.visitScore
  // 没有逐次访问记录时按次数估：亲手输入一次算 20 次点进来
  let recency = 0.3
  if (m.lastVisit) recency = recencyWeight(Math.max(0, now - m.lastVisit) / DAY)
  return (m.typedCount * 20 + Math.max(m.visitCount - m.typedCount, 0)) * recency
}

// 每个网站（忽略 www.）有多常用，各页面合起来算
export function siteWeights(list: UrlCandidate[], now = Date.now()): Map<string, number> {
  const out = new Map<string, number>()
  for (const m of mergeCandidates(list)) {
    const host = hostOf(m.url)
    if (host) out.set(host, (out.get(host) ?? 0) + hostWeight(m, now))
  }
  return out
}

export const siteOf = hostOf

export function findAutofill(
  query: string,
  list: UrlCandidate[],
  boost: (url: string) => number = () => 0,
  now = Date.now(),
): Autofill | null {
  const q = query.toLowerCase()
  if (!q || /\s/.test(q) || /^https?:/.test(q)) return null
  const merged = mergeCandidates(list).filter((m) => /^https?:/i.test(m.url))

  // 打到路径了，或者你打这些字时选过的网页：补整个网址
  let page: { text: string; url: string; weight: number } | null = null
  for (const m of merged) {
    const extra = boost(m.url)
    const bare = displayUrl(m.url)
    if (!bare.toLowerCase().startsWith(q) || bare.length <= q.length) continue
    if (!q.includes('/') && extra <= 0) continue
    const trusted = m.typedCount >= 1 || m.visitCount >= 4 || m.sources.has('bookmark') || extra > 0
    if (!trusted) continue
    const weight = hostWeight(m, now) + (m.sources.has('bookmark') ? 5 : 0) + extra * 2
    if (!page || weight > page.weight || (weight === page.weight && bare.length < page.text.length)) {
      page = { text: bare, url: m.url, weight }
    }
  }
  if (page && q.includes('/')) return { text: page.text, url: page.url }

  // 网站：同一个网站的页面合起来算
  const hosts = new Map<string, { weight: number; typed: number; visits: number; trusted: boolean; origin: string; root: boolean }>()
  for (const m of merged) {
    const host = hostOf(m.url)
    if (!host.startsWith(q) || host.length <= q.length) continue
    let origin: string
    try {
      origin = new URL(m.url).origin + '/'
    } catch {
      continue
    }
    const extra = boost(m.url)
    let h = hosts.get(host)
    if (!h) hosts.set(host, (h = { weight: 0, typed: 0, visits: 0, trusted: false, origin, root: false }))
    h.weight += hostWeight(m, now) + (m.sources.has('bookmark') ? 5 : 0) + extra * 2
    h.typed += m.typedCount
    h.visits += m.visitCount
    if (m.sources.has('bookmark') || extra > 0) h.trusted = true
    // 网站首页本身去过的话用它的写法（http/https、带不带 www）
    if (urlKey(m.url) === host || urlKey(m.url) === 'www.' + host) {
      if (!h.root) h.origin = origin
      h.root = true
    }
  }
  let best: { text: string; url: string; weight: number } | null = null
  for (const [host, h] of hosts) {
    if (!(h.trusted || h.typed >= 1 || h.visits >= 4)) continue
    if (!best || h.weight > best.weight || (h.weight === best.weight && host.length < best.text.length)) {
      best = { text: host, url: h.origin, weight: h.weight }
    }
  }
  // 选过的网页比网站更常用时补网页
  if (page && (!best || page.weight >= best.weight)) return { text: page.text, url: page.url }
  return best ? { text: best.text, url: best.url } : null
}

export interface BuildOptions {
  maxRows?: number
  maxUrls?: number
  autofill?: Autofill | null
}

// 把网页和搜索联想排成最终的列表
export function buildRows(
  query: string,
  urls: UrlRow[],
  searches: EngineSuggestion[],
  { maxRows = 8, maxUrls = 4, autofill = null }: BuildOptions = {},
): SuggestionRow[] {
  const searchRows: SearchRow[] = searches
    .filter((s) => s.kind === 'search' && s.text.trim().toLowerCase() !== query.trim().toLowerCase())
    .map(({ kind: _kind, title: _title, ...rest }) => ({ ...rest, kind: 'search', key: 's:' + rest.text.toLowerCase() }))
  const urlLimit = searchRows.length ? maxUrls : maxRows
  let urlRows = urls.slice(0, urlLimit)

  // 补全的那个网页放第一行（回车就是打开它）
  if (autofill) {
    const key = 'u:' + urlKey(autofill.url)
    const i = urlRows.findIndex((r) => r.key === key)
    if (i > 0) urlRows = [urlRows[i], ...urlRows.slice(0, i), ...urlRows.slice(i + 1)]
  }

  // 很有把握的（域名开头匹配又常去，或补全的那个）排在搜索联想前面，最多两个
  const strong: UrlRow[] = []
  const rest: UrlRow[] = []
  urlRows.forEach((row, i) => {
    const isAutofill = !!autofill && i === 0 && row.key === 'u:' + urlKey(autofill.url)
    if ((isAutofill || row.score >= 130) && strong.length < 2) strong.push(row)
    else rest.push(row)
  })

  const room = maxRows - strong.length
  const searchCount = Math.min(searchRows.length, Math.max(room - rest.length, Math.min(5, room)))
  const rows: SuggestionRow[] = [...strong, ...searchRows.slice(0, searchCount), ...rest]
  return rows.slice(0, maxRows)
}

// 空搜索框时的推荐：其他设备上开着的标签页，按设备分组，最近用过的设备在前
export function deviceRows(
  list: UrlCandidate[],
  { perDevice = 4, maxDevices = 3, skip = new Set<string>() }: { perDevice?: number; maxDevices?: number; skip?: Set<string> } = {},
): UrlRow[] {
  const groups = new Map<string, { last: number; rows: UrlRow[] }>()
  const seen = new Set(skip)
  for (const c of list) {
    if (c.source !== 'device' || !c.device) continue
    const key = 'u:' + urlKey(c.url)
    if (seen.has(key)) continue
    let g = groups.get(c.device)
    if (!g) groups.set(c.device, (g = { last: 0, rows: [] }))
    g.last = Math.max(g.last, c.lastVisit ?? 0)
    if (g.rows.length >= perDevice) continue
    seen.add(key)
    g.rows.push({
      kind: 'url',
      key,
      url: c.url,
      title: c.title,
      source: 'device',
      inHistory: false,
      picked: false,
      bookmarked: false,
      device: c.device,
      score: 0,
    })
  }
  return [...groups.values()]
    .sort((a, b) => b.last - a.last)
    .slice(0, maxDevices)
    .flatMap((g) => g.rows)
}
