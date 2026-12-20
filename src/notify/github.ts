// 后台查 GitHub 的未读通知
import { SITES, UNREAD_REFRESH_MESSAGE, type SiteUnread } from '../model/siteUnread'
import {
  GH_INDICATOR_URL,
  GH_UNREAD_PAGE_URL,
  isLoginRedirect,
  parseIndicator,
  parseUnreadPage,
} from '../model/githubUnread'
import { createSitePoller, type FetchResult } from './sitePoller'

export const GITHUB_ALARM = 'dotab-github-unread'
const TIMEOUT = 10_000
// 通知页比较大：有未读时最多这么久重新数一次条数，中间沿用上次的条数；离开 GitHub 时不等这么久
const PAGE_GAP = 90_000

let lastPage = 0

const get = (url: string, accept: string) =>
  fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { Accept: accept, 'X-Requested-With': 'XMLHttpRequest' },
  })

export const resetGithubPageTimer = () => {
  lastPage = 0
}

export const fetchGithubUnread = async (previous: SiteUnread | null, now: number): Promise<FetchResult> => {
  const indicator = await get(GH_INDICATOR_URL, 'application/json, text/html;q=0.9')
  if (isLoginRedirect(indicator)) return null
  if (!indicator.ok) return 'keep'
  const state = parseIndicator(await indicator.text())
  if (state.kind !== 'ok') return 'keep'
  if (!state.unread) {
    lastPage = 0
    return { count: 0, dot: false, checkedAt: now }
  }
  if (state.count !== null) return { count: state.count, dot: false, checkedAt: now }
  // 刚才也是有未读、条数读过不久：沿用
  if (previous && (previous.count > 0 || previous.dot) && now - lastPage < PAGE_GAP) {
    return { ...previous, checkedAt: now }
  }
  lastPage = now
  try {
    const page = await get(GH_UNREAD_PAGE_URL, 'text/html')
    if (isLoginRedirect(page)) return null
    const count = page.ok ? parseUnreadPage(await page.text()) : null
    return count ? { count, dot: false, checkedAt: now } : { count: 0, dot: true, checkedAt: now }
  } catch {
    // 条数没读到，至少显示一个点
    return { count: 0, dot: true, checkedAt: now }
  }
}

const poller = createSitePoller({
  spec: SITES.github,
  alarm: GITHUB_ALARM,
  periodMinutes: 2,
  fetchUnread: fetchGithubUnread,
})

export const pollGithub = poller.poll
export const registerGithubPolling = () => poller.register(UNREAD_REFRESH_MESSAGE)
