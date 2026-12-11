// 用浏览器的默认搜索引擎搜索（chrome.search，需要 "search" 权限）。
// 不在扩展里（开发模式）或调用失败时退回 Google。
const GOOGLE_SEARCH_URL = 'https://www.google.com/search?q='

interface ChromeSearchApi {
  query(options: { text: string; disposition?: 'CURRENT_TAB' | 'NEW_TAB' | 'NEW_WINDOW' }): Promise<void> | void
}

const fallback = (query: string) => {
  window.location.href = GOOGLE_SEARCH_URL + encodeURIComponent(query)
}

export function searchWeb(query: string) {
  const api = (globalThis as { chrome?: { search?: ChromeSearchApi } }).chrome?.search
  if (!api?.query) {
    fallback(query)
    return
  }
  try {
    const result = api.query({ text: query, disposition: 'CURRENT_TAB' })
    if (result && typeof result.catch === 'function') result.catch(() => fallback(query))
  } catch {
    fallback(query)
  }
}
