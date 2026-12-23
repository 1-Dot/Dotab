// 用浏览器的默认搜索引擎搜索（chrome.search，需要 "search" 权限）。
// 不在扩展里（开发模式）或调用失败时退回 Google。
import { setLocation } from '../open/location'

const GOOGLE_SEARCH_URL = 'https://www.google.com/search?q='

interface ChromeSearchApi {
  query(options: { text: string; disposition?: 'CURRENT_TAB' | 'NEW_TAB' | 'NEW_WINDOW' }): Promise<void> | void
}

const fallback = (query: string, newTab = false) => {
  const url = GOOGLE_SEARCH_URL + encodeURIComponent(query)
  if (newTab) window.open(url, '_blank', 'noopener')
  else setLocation(url)
}

interface ChromeRuntimeApi {
  sendMessage(message: unknown): Promise<unknown> | void
}

// 告诉后台“我要用默认引擎搜了”，后台看这个标签页跳去了哪里，就知道默认搜索引擎是哪个，
// 搜索框下面的联想词跟着它走。只记引擎是哪个，不记搜了什么
const noteSearch = () => {
  try {
    const runtime = (globalThis as { chrome?: { runtime?: ChromeRuntimeApi } }).chrome?.runtime
    const result = runtime?.sendMessage?.({ type: 'dotab-searched' })
    if (result && typeof result.catch === 'function') result.catch(() => {})
  } catch {
    // 后台不在也没关系
  }
}

export function searchWeb(query: string, newTab = false) {
  const api = (globalThis as { chrome?: { search?: ChromeSearchApi } }).chrome?.search
  if (api?.query && !newTab) noteSearch()
  if (!api?.query) {
    fallback(query, newTab)
    return
  }
  try {
    const result = api.query({ text: query, disposition: newTab ? 'NEW_TAB' : 'CURRENT_TAB' })
    if (result && typeof result.catch === 'function') result.catch(() => fallback(query, newTab))
  } catch {
    fallback(query, newTab)
  }
}
