// GitHub 的未读通知。不用 token：带 Chrome 里已登录的 GitHub Cookie，先问网页顶栏铃铛用的那个小接口有没有未读，
// 有未读时再读一次“未读”筛选的通知页数条数。两处都是网页版内部的东西（没有公开文档），
// 认不出来时只显示一个点或者干脆不显示，不出错数字。

export const GH_ORIGINS = ['https://github.com/*']
export const GH_INDICATOR_URL = 'https://github.com/notifications/indicator'
export const GH_UNREAD_PAGE_URL = 'https://github.com/notifications?query=is%3Aunread'
export const GH_NOTIFICATIONS = 'https://github.com/notifications'

export type IndicatorResult = { kind: 'ok'; unread: boolean; count: number | null } | { kind: 'error' }

const COUNT_KEYS = ['unread_count', 'unreadCount', 'notifications_count', 'notificationsCount', 'count']
const FLAG_KEYS = ['has_unread', 'hasUnread', 'is_unread', 'isUnread', 'unread']

const fromHtml = (html: string): IndicatorResult => {
  const flag = /data-has-unread="(true|false)"/i.exec(html)
  if (flag) return { kind: 'ok', unread: flag[1].toLowerCase() === 'true', count: null }
  if (/aria-label="You have no unread notifications"/i.test(html)) return { kind: 'ok', unread: false, count: null }
  if (/aria-label="You have unread notifications"/i.test(html)) return { kind: 'ok', unread: true, count: null }
  // 老版顶栏：<span class="mail-status unread">
  const status = /class="([^"]*\bmail-status\b[^"]*)"/i.exec(html)
  if (status) return { kind: 'ok', unread: /\bunread\b/.test(status[1]), count: null }
  return { kind: 'error' }
}

const fromObject = (body: Record<string, unknown>): IndicatorResult => {
  for (const key of COUNT_KEYS) {
    const value = body[key]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      const count = Math.floor(value)
      return { kind: 'ok', unread: count > 0, count }
    }
  }
  for (const key of FLAG_KEYS) {
    if (typeof body[key] === 'boolean') return { kind: 'ok', unread: body[key] as boolean, count: null }
  }
  // 有的版本把一段顶栏 HTML 放在 JSON 里
  for (const value of Object.values(body)) {
    if (typeof value === 'string' && value.includes('<')) {
      const result = fromHtml(value)
      if (result.kind === 'ok') return result
    }
  }
  return { kind: 'error' }
}

export const parseIndicator = (text: string): IndicatorResult => {
  const trimmed = text.trim()
  if (trimmed.startsWith('{')) {
    try {
      const body = JSON.parse(trimmed) as unknown
      if (body && typeof body === 'object') return fromObject(body as Record<string, unknown>)
    } catch {
      // 不是 JSON，按 HTML 看
    }
  }
  return fromHtml(trimmed)
}

const toNumber = (text: string) => Number(text.replace(/,/g, ''))

// 未读筛选页：优先认翻页处的“1-25 of 132”，没有就数列表里的条目；都认不出返回 null
export const parseUnreadPage = (html: string): number | null => {
  const range = /\b\d[\d,]*\s*[-–]\s*\d[\d,]*\s+of\s+(\d[\d,]*)/.exec(html)
  if (range) {
    const total = toNumber(range[1])
    if (Number.isFinite(total) && total > 0) return total
  }
  const items = html.match(/class="[^"]*\bnotifications-list-item\b[^"]*"/g)
  return items && items.length > 0 ? items.length : null
}

// 被送去登录页说明没登录
export const isLoginRedirect = (response: { redirected: boolean; url: string }): boolean => {
  if (!response.redirected) return false
  try {
    const path = new URL(response.url).pathname
    return path === '/login' || path.startsWith('/login/') || path === '/session'
  } catch {
    return false
  }
}
