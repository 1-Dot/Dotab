// 常见搜索引擎：怎么认出它的搜索结果页，以及它的联想接口。
//
// 用途有两个：
// 1. 搜索框下面的联想词。Chrome 不让扩展读默认搜索引擎是哪个，所以由后台在你搜索后看一眼跳到了哪里，
//    记下来；还没记到时按浏览记录里最常用的那个猜，都没有就用 Google。
// 2. 浏览记录里的搜索结果页不出现在推荐里（不展示你以前搜过的词）。
import { SITE_SEARCH_PATTERNS } from './siteSearch'

export type EngineId =
  | 'google'
  | 'bing'
  | 'baidu'
  | 'duckduckgo'
  | 'yahoo'
  | 'yandex'
  | 'ecosia'
  | 'brave'
  | 'naver'
  | 'sogou'
  | 'so360'

export interface SearchEngine {
  id: EngineId
  name: string
  // 结果页：域名（按后缀匹配，google 匹配所有国家域名）、路径、查询参数
  hosts: RegExp
  paths: RegExp
  params: string[]
  // 联想接口，{q} 是输入，{lang} 是界面语言。没有就借用 Google 的
  suggest?: string
}

export const ENGINES: SearchEngine[] = [
  {
    id: 'google',
    name: 'Google',
    hosts: /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/,
    paths: /^\/(search|webhp)?$/,
    params: ['q'],
    suggest: 'https://suggestqueries.google.com/complete/search?client=chrome&ie=utf-8&oe=utf-8&hl={lang}&q={q}',
  },
  {
    id: 'bing',
    name: 'Bing',
    hosts: /(^|\.)bing\.com$/,
    paths: /^\/search$/,
    params: ['q'],
    suggest: 'https://www.bing.com/osjson.aspx?query={q}&language={lang}',
  },
  {
    id: 'baidu',
    name: '百度',
    hosts: /(^|\.)baidu\.com$/,
    paths: /^\/(s|baidu)$/,
    params: ['wd', 'word'],
    suggest: 'https://www.baidu.com/su?wd={q}&action=opensearch&ie=utf-8',
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    hosts: /(^|\.)duckduckgo\.com$/,
    paths: /^\/(html\/?|lite\/?)?$/,
    params: ['q'],
    suggest: 'https://duckduckgo.com/ac/?q={q}&type=list',
  },
  {
    id: 'yahoo',
    name: 'Yahoo',
    hosts: /(^|\.)search\.yahoo\.(com|co\.jp|[a-z]{2})$/,
    paths: /^\/search/,
    params: ['p'],
    suggest: 'https://search.yahoo.com/sugg/chrome?output=fxjson&appid=crmas&command={q}',
  },
  {
    id: 'yandex',
    name: 'Yandex',
    hosts: /(^|\.)yandex\.(com|ru|by|kz|com\.tr)$/,
    paths: /^\/search\/?$/,
    params: ['text'],
    suggest: 'https://suggest.yandex.com/suggest-ff.cgi?part={q}&uil={lang}',
  },
  {
    id: 'ecosia',
    name: 'Ecosia',
    hosts: /(^|\.)ecosia\.org$/,
    paths: /^\/search$/,
    params: ['q'],
    suggest: 'https://ac.ecosia.org/autocomplete?q={q}&type=list',
  },
  {
    id: 'brave',
    name: 'Brave',
    hosts: /^search\.brave\.com$/,
    paths: /^\/search$/,
    params: ['q'],
    suggest: 'https://search.brave.com/api/suggest?q={q}',
  },
  {
    id: 'naver',
    name: 'Naver',
    hosts: /^(m\.)?search\.naver\.com$/,
    paths: /^\/search\.naver$/,
    params: ['query'],
    suggest: 'https://ac.search.naver.com/nx/ac?of=os&ie=utf-8&oe=utf-8&q={q}',
  },
  { id: 'sogou', name: '搜狗', hosts: /(^|\.)sogou\.com$/, paths: /^\/(web|sogou)$/, params: ['query'] },
  { id: 'so360', name: '360搜索', hosts: /(^|\.)so\.com$/, paths: /^\/s$/, params: ['q'] },
]

export const isEngineId = (value: unknown): value is EngineId => ENGINES.some((e) => e.id === value)
export const engineById = (id: EngineId): SearchEngine => ENGINES.find((e) => e.id === id) ?? ENGINES[0]

const parse = (url: string): URL | null => {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

// 这是哪个搜索引擎的结果页（要带着搜索词）
export function engineOfResultsUrl(url: string): EngineId | null {
  const u = parse(url)
  if (!u || !/^https?:$/.test(u.protocol)) return null
  const host = u.hostname.toLowerCase()
  for (const engine of ENGINES) {
    if (!engine.hosts.test(host) || !engine.paths.test(u.pathname)) continue
    if (engine.params.some((p) => (u.searchParams.get(p) ?? '').trim() !== '')) return engine.id
  }
  return null
}

// 站内搜索模板的“前缀”，例如 youtube.com/results?search_query=
const SITE_TEMPLATE_PREFIXES = SITE_SEARCH_PATTERNS.map((p) =>
  p.urlTemplate
    .split('{query}')[0]
    .replace(/^https?:\/\/(www\.)?/, '')
    .toLowerCase(),
).filter((prefix) => prefix.length > 4)

// 一般网站的搜索参数名
const SEARCH_PARAMS = [
  'q', 'query', 'wd', 'word', 'keyword', 'keywords', 'search_query', 'search', 'searchterm', 'search_term',
  'text', 'kw', 'term', 'qw', 's', 'phrase',
]
const SEARCH_PATH = /(^|\/)(search|s|results?|find|so|web|sou|query)(\/|$|\.|_)/i

// 是不是一张搜索结果页。这些页面不会出现在推荐里，免得把搜过的词翻出来
export function isSearchResultsUrl(url: string): boolean {
  if (engineOfResultsUrl(url)) return true
  const u = parse(url)
  if (!u) return false
  const bare = url.replace(/^https?:\/\/(www\.)?/i, '').toLowerCase()
  if (SITE_TEMPLATE_PREFIXES.some((prefix) => bare.startsWith(prefix))) return true
  const host = u.hostname.toLowerCase()
  const hasSearchParam = [...u.searchParams.keys()].some(
    (key) => SEARCH_PARAMS.includes(key.toLowerCase()) && (u.searchParams.get(key) ?? '').trim() !== '',
  )
  if (!hasSearchParam) return false
  // WordPress 之类的站内搜索：首页加 ?s=
  if (u.pathname === '/' && (u.searchParams.get('s') ?? '').trim() !== '') return true
  return /^(search|so|s|sou|find)\./.test(host) || SEARCH_PATH.test(u.pathname)
}

// 填好联想接口的地址；这个引擎没有联想接口时用 Google 的
export function suggestUrl(id: EngineId, query: string, lang: string): { url: string; engine: EngineId } {
  const engine = engineById(id)
  const usable = engine.suggest ? engine : engineById('google')
  return {
    url: usable.suggest!.replace('{q}', encodeURIComponent(query)).replace('{lang}', encodeURIComponent(lang)),
    engine: usable.id,
  }
}

// manifest 里 host_permissions 要包含的地址（测试里核对）
export const SUGGEST_ORIGINS = ENGINES.filter((e) => e.suggest).map((e) => new URL(e.suggest!).origin + '/*')
