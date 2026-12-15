// 记住你打什么字时选了哪个网页（Chrome 地址栏也这样学）：
// 打 gh 选过 github.com，下次打 gh 它就排第一；选的次数越多、越近，排得越靠前。
//
// 只记网页，不记搜索词，也不记你打完整的一句话；只存在本机（chrome.storage.local），不同步、不进备份。
import { shallowRef, type ShallowRef } from 'vue'
import { readJson, writeJson } from '../storage'
import { urlKey, type UrlCandidate } from './rank'
import { PICKS_KEY } from '../../data/storageKeys'

export { PICKS_KEY }

export interface PickEntry {
  text: string // 你打的字（小写）
  url: string
  title: string
  hits: number
  last: number
}

const MAX_ENTRIES = 300
const MAX_TEXT = 40
const DAY = 24 * 3600 * 1000

export function parsePicks(raw: unknown): PickEntry[] {
  if (!Array.isArray(raw)) return []
  const list: PickEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const e = item as Record<string, unknown>
    if (typeof e.text !== 'string' || typeof e.url !== 'string' || !/^https?:\/\//i.test(e.url)) continue
    list.push({
      text: e.text.toLowerCase().slice(0, MAX_TEXT),
      url: e.url,
      title: typeof e.title === 'string' ? e.title.slice(0, 200) : '',
      hits: typeof e.hits === 'number' && e.hits > 0 ? Math.min(Math.floor(e.hits), 1000) : 1,
      last: typeof e.last === 'number' ? e.last : 0,
    })
  }
  return list.slice(0, MAX_ENTRIES)
}

const normalize = (typed: string): string => typed.trim().toLowerCase().replace(/\s+/g, ' ')

export function recordPick(list: PickEntry[], typed: string, url: string, title: string, now = Date.now()): PickEntry[] {
  const text = normalize(typed)
  if (!text || text.length > MAX_TEXT || !/^https?:\/\//i.test(url)) return list
  const key = urlKey(url)
  const existing = list.find((e) => e.text === text && urlKey(e.url) === key)
  const entry: PickEntry = existing
    ? { ...existing, url, title: title || existing.title, hits: existing.hits + 1, last: now }
    : { text, url, title, hits: 1, last: now }
  const rest = list.filter((e) => e !== existing)
  return [entry, ...rest].slice(0, MAX_ENTRIES)
}

export function forgetPicks(list: PickEntry[], url: string): PickEntry[] {
  const key = urlKey(url)
  return list.filter((e) => urlKey(e.url) !== key)
}

// 现在打的字是以前打过的字的开头（或一样）时，那次选的网页加分
// 打得越完整、选的次数越多、越近，加得越多
export function pickBoost(list: PickEntry[], query: string, url: string, now = Date.now()): number {
  const q = normalize(query)
  if (!q) return 0
  const key = urlKey(url)
  let best = 0
  for (const e of list) {
    if (!e.text.startsWith(q) || urlKey(e.url) !== key) continue
    const complete = q.length / e.text.length
    const days = Math.max(0, now - e.last) / DAY
    const recency = Math.max(0.3, Math.pow(0.5, days / 30))
    const boost = (90 + 25 * Math.log2(1 + e.hits)) * (0.4 + 0.6 * complete) * recency
    best = Math.max(best, boost)
  }
  return best
}

// 以前选过、但这次浏览记录里搜不到的网页（例如打 gh，标题和网址里都没有 gh）
export function pickCandidates(list: PickEntry[], query: string): UrlCandidate[] {
  const q = normalize(query)
  if (!q) return []
  return list.filter((e) => e.text.startsWith(q)).map((e) => ({ url: e.url, title: e.title, source: 'pick' as const }))
}

// --- 存取：搜索框和设置页共用一份 ---
export const loadPicks = (): PickEntry[] => parsePicks(readJson(PICKS_KEY))
export const savePicks = (list: PickEntry[]) => writeJson(PICKS_KEY, list)

let shared: ShallowRef<PickEntry[]> | null = null
// 第一次用到时才读（要等存储初始化完）
export function usePicks(): ShallowRef<PickEntry[]> {
  shared ??= shallowRef(loadPicks())
  return shared
}
export function setPicks(list: PickEntry[]) {
  usePicks().value = list
  void savePicks(list)
}
