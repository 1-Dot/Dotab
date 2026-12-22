// 站内搜索标签的联想词：加了某个网站的标签时，下拉给这个网站自己的联想词，而不是默认搜索引擎的。
//
// 只接有可靠接口的网站，其余照旧用默认搜索引擎的联想：
// - 搜索引擎本身（Google、Bing、百度等）：用它自己的联想接口，权限本来就有
// - YouTube、YouTube Music：Google 联想加 ds=yt，就是 YouTube 搜索框用的那份
// - B站：s.search.bilibili.com 的联想接口。它不允许别的网站直接读，要多一条可选权限，第一次用到时在下拉里问
// - 维基百科：官方 API，允许任何网页直接读（origin=*），不用权限；按标签里的语言版本
// - npm：官方 registry 的搜索接口，允许任何网页直接读，不用权限；列包名和一句话简介
// GitHub 没有公开的联想接口（它的搜索 API 不登录每分钟只给 10 次，边打边查不够用），所以不做。
//
// 和普通联想一样不带 Cookie，网站拿不到你的账号，也就不会把你以前搜过的词混进来。
import { engineById, engineOfResultsUrl, type EngineId } from '../../data/searchEngines'
import { fillTemplate } from '../../data/siteSearch'
import { fetchSuggestions, parseSuggestions, plainText, type EngineSuggestion } from './engine'

export const BILI_SUGGEST_ORIGIN = 'https://s.search.bilibili.com/*'

export type SiteSuggestSource =
  | { kind: 'engine'; engine: EngineId; dataset?: 'yt' } // 搜索引擎的联想接口
  | { kind: 'bilibili'; name: string; origins: string[] } // 要可选权限
  | { kind: 'wikipedia'; host: string }
  | { kind: 'npm' }

const hostOf = (template: string): string | null => {
  try {
    return new URL(fillTemplate(template, 'x')).hostname.toLowerCase()
  } catch {
    return null
  }
}

const endsWith = (host: string, domain: string) => host === domain || host.endsWith('.' + domain)

// 这个站内搜索标签有没有自己的联想；没有返回 null（用默认搜索引擎的）
export function siteSuggestSource(urlTemplate: string): SiteSuggestSource | null {
  const host = hostOf(urlTemplate)
  if (!host) return null
  if (endsWith(host, 'youtube.com')) return { kind: 'engine', engine: 'google', dataset: 'yt' }
  if (endsWith(host, 'bilibili.com')) return { kind: 'bilibili', name: 'bilibili', origins: [BILI_SUGGEST_ORIGIN] }
  if (/^[a-z-]+\.wikipedia\.org$/.test(host) && host !== 'www.wikipedia.org') return { kind: 'wikipedia', host }
  if (endsWith(host, 'npmjs.com')) return { kind: 'npm' }
  // 模板本身是某个搜索引擎的结果页（Google、Bing、百度、DuckDuckGo……），用它自己的联想
  const engine = engineOfResultsUrl(fillTemplate(urlTemplate, 'x'))
  if (engine && engineById(engine).suggest) return { kind: 'engine', engine }
  return null
}

// --- 各网站的返回格式 ---

const MAX = 8
const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined

// 去重，去掉和输入一模一样的
const tidy = (rows: EngineSuggestion[], query: string): EngineSuggestion[] => {
  const typed = query.trim().toLowerCase()
  const seen = new Set<string>()
  return rows
    .filter((row) => {
      const key = row.text.toLowerCase()
      if (key === typed || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, MAX)
}

// B站：{ code: 0, result: { tag: [{ value, term, name }] } }，没有结果时 result 是空数组或空对象
export function parseBilibili(data: unknown, query: string): EngineSuggestion[] {
  const result = (data as { result?: { tag?: unknown } } | null)?.result
  const tags = result && typeof result === 'object' && Array.isArray(result.tag) ? (result.tag as unknown[]) : []
  const rows: EngineSuggestion[] = []
  for (const tag of tags) {
    if (!tag || typeof tag !== 'object') continue
    const item = tag as Record<string, unknown>
    // value 是纯文字；name 带高亮的 <em>，只在前两个没有时用
    const text = plainText(str(item.value) ?? str(item.term) ?? str(item.name))
    if (text) rows.push({ kind: 'search', text })
  }
  return tidy(rows, query)
}

// npm：{ objects: [{ package: { name, description } }] }
export function parseNpm(data: unknown, query: string): EngineSuggestion[] {
  const objects = (data as { objects?: unknown } | null)?.objects
  if (!Array.isArray(objects)) return []
  const rows: EngineSuggestion[] = []
  for (const object of objects) {
    const pkg = (object as { package?: Record<string, unknown> } | null)?.package
    const name = str(pkg?.name)
    if (!name) continue
    const detail = plainText(str(pkg?.description))
    rows.push(detail ? { kind: 'search', text: name, detail } : { kind: 'search', text: name })
  }
  return tidy(rows, query)
}

export function siteSuggestUrl(source: Exclude<SiteSuggestSource, { kind: 'engine' }>, query: string): string {
  const q = encodeURIComponent(query)
  switch (source.kind) {
    case 'bilibili':
      return `https://s.search.bilibili.com/main/suggest?term=${q}&main_ver=v1`
    case 'wikipedia':
      return `https://${source.host}/w/api.php?action=opensearch&format=json&namespace=0&limit=${MAX}&origin=*&search=${q}`
    case 'npm':
      return `https://registry.npmjs.org/-/v1/search?size=${MAX}&text=${q}`
  }
}

const cache = new Map<string, EngineSuggestion[]>()

export async function fetchSiteSuggestions(
  source: SiteSuggestSource,
  query: string,
  signal?: AbortSignal,
): Promise<EngineSuggestion[]> {
  if (source.kind === 'engine') return fetchSuggestions(source.engine, query, signal, source.dataset)
  const url = siteSuggestUrl(source, query)
  const hit = cache.get(url)
  if (hit) return hit
  const response = await fetch(url, { credentials: 'omit', signal, cache: 'no-store' })
  if (!response.ok) throw new Error(`suggest ${response.status}`)
  const data: unknown = await response.json()
  const list =
    source.kind === 'bilibili'
      ? parseBilibili(data, query)
      : source.kind === 'npm'
        ? parseNpm(data, query)
        : parseSuggestions(data, query).filter((s) => s.kind === 'search') // 维基百科是 OpenSearch 格式
  cache.set(url, list)
  if (cache.size > 80) cache.delete(cache.keys().next().value!)
  return list
}

// --- B站 这类要权限的：有没有给，问过没有 ---

const extensionPermissions = (): typeof chrome.permissions | undefined =>
  (globalThis as { chrome?: typeof chrome }).chrome?.permissions

export async function hasSitePermission(origins: string[]): Promise<boolean> {
  const permissions = extensionPermissions()
  // 开发模式里没有扩展 API，当作没有（只会用默认联想）
  if (!permissions) return false
  try {
    return await permissions.contains({ origins })
  } catch {
    return false
  }
}

// 要在点击里直接调用，Chrome 才肯弹授权框
export function requestSitePermission(origins: string[]): Promise<boolean> {
  const permissions = extensionPermissions()
  if (!permissions) return Promise.resolve(false)
  return permissions.request({ origins }).catch(() => false)
}
