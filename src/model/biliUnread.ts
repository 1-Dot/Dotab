// B站未读消息：接口地址、返回内容的整理和数字的拼法。不依赖 Vue，后台脚本和新标签页都用它。
//
// 用的是 B站网页版自己调的两个接口（没有公开文档，改了要跟着修）：
// - 消息中心：回复、@、赞、系统通知、UP主小助手
// - 私信：只算关注的人发来的。陌生人私信在 B站里是折起来的，算进来容易出现点进去找不到的数字
// 请求在后台发，带的是 Chrome 里已经登录的 B站 Cookie，不另外登录。

export const BILI_ORIGINS = ['https://api.bilibili.com/*', 'https://api.vc.bilibili.com/*']

export const BILI_FEED_URL = 'https://api.bilibili.com/x/msgfeed/unread?build=0&mobi_app=web'
export const BILI_DM_URL =
  'https://api.vc.bilibili.com/session_svr/v1/session_svr/single_unread?build=0&mobi_app=web&unread_type=0'

// 新标签页打开时发给后台，催它查一次
export const BILI_REFRESH_MESSAGE = 'dotab-bili-refresh'

export const BILI_MESSAGE_CENTER = 'https://message.bilibili.com/'

// 稍后再看：只有这个接口会给总数（连带整个列表一起返回，所以查得比未读消息少）
export const BILI_TOVIEW_URL = 'https://api.bilibili.com/x/v2/history/toview'

export interface BiliToview {
  count: number
  checkedAt: number
}

export interface BiliCounts {
  reply: number
  at: number
  like: number
  system: number
  up: number
  dm: number
}

// 后台写进 storage 的样子；没登录、没开、出错太久都是 null（不显示）
export interface BiliUnread {
  counts: BiliCounts
  total: number
  checkedAt: number
}

export type FeedResult = { kind: 'ok'; counts: Omit<BiliCounts, 'dm'> } | { kind: 'loggedOut' } | { kind: 'error' }
export type DmResult = { kind: 'ok'; dm: number } | { kind: 'loggedOut' } | { kind: 'error' }

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0

const envelope = (raw: unknown): { code: unknown; data: Record<string, unknown> | null } => {
  const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const data = body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : null
  return { code: body.code, data }
}

// -101 是 B站的“账号未登录”
const LOGGED_OUT = -101

export const parseFeed = (raw: unknown): FeedResult => {
  const { code, data } = envelope(raw)
  if (code === LOGGED_OUT) return { kind: 'loggedOut' }
  // 字段名都对不上就当接口改了，不显示，免得出一个莫名其妙的数字
  if (code !== 0 || !data || !('reply' in data || 'at' in data || 'sys_msg' in data)) return { kind: 'error' }
  return {
    kind: 'ok',
    counts: {
      reply: count(data.reply),
      at: count(data.at),
      like: count(data.like),
      system: count(data.sys_msg),
      up: count(data.up),
    },
  }
}

export const parseDm = (raw: unknown): DmResult => {
  const { code, data } = envelope(raw)
  if (code === LOGGED_OUT) return { kind: 'loggedOut' }
  if (code !== 0 || !data || !('follow_unread' in data)) return { kind: 'error' }
  return { kind: 'ok', dm: count(data.follow_unread) }
}

export const totalOf = (counts: BiliCounts): number =>
  counts.reply + counts.at + counts.like + counts.system + counts.up + counts.dm

// 消息中心本身就是一个出错的结果：登录状态以它为准，私信接口单独出错时沿用上一次的私信数
export const combine = (
  feed: FeedResult,
  dm: DmResult,
  previous: BiliUnread | null,
  now: number,
): BiliUnread | null | 'keep' => {
  if (feed.kind === 'loggedOut') return null
  if (feed.kind === 'error') return 'keep'
  const dmCount = dm.kind === 'ok' ? dm.dm : dm.kind === 'error' ? (previous?.counts.dm ?? 0) : 0
  const counts: BiliCounts = { ...feed.counts, dm: dmCount }
  return { counts, total: totalOf(counts), checkedAt: now }
}

export const parseStored = (raw: unknown): BiliUnread | null => {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const c = value.counts && typeof value.counts === 'object' ? (value.counts as Record<string, unknown>) : null
  if (!c) return null
  const counts: BiliCounts = {
    reply: count(c.reply),
    at: count(c.at),
    like: count(c.like),
    system: count(c.system),
    up: count(c.up),
    dm: count(c.dm),
  }
  return { counts, total: totalOf(counts), checkedAt: count(value.checkedAt) }
}

// 快捷方式是不是 B站（bilibili.com 和它的子域名）
export const isBiliUrl = (url: string | undefined): boolean => {
  if (!url) return false
  try {
    const { protocol, hostname } = new URL(url)
    if (protocol !== 'https:' && protocol !== 'http:') return false
    const host = hostname.toLowerCase()
    return host === 'bilibili.com' || host.endsWith('.bilibili.com')
  } catch {
    return false
  }
}

export const badgeText = (total: number): string => (total > 99 ? '99+' : String(total))

// 未读的几类，按显示的先后。UP主小助手的消息在私信那一栏里
const SECTIONS: { key: keyof BiliCounts; name: string; url: string; icon: string }[] = [
  { key: 'reply', name: '回复', url: BILI_MESSAGE_CENTER + '#/reply', icon: 'comment' },
  { key: 'at', name: '@我的', url: BILI_MESSAGE_CENTER + '#/at', icon: 'person_feedback' },
  { key: 'dm', name: '私信', url: BILI_MESSAGE_CENTER + '#/whisper', icon: 'mail' },
  { key: 'like', name: '赞', url: BILI_MESSAGE_CENTER + '#/love', icon: 'heart' },
  { key: 'system', name: '系统通知', url: BILI_MESSAGE_CENTER + '#/system', icon: 'alert' },
  { key: 'up', name: 'UP主小助手', url: BILI_MESSAGE_CENTER + '#/whisper', icon: 'bot' },
]

export type BiliSection = (typeof SECTIONS)[number] & { count: number }

// 有未读的那几类，各去哪一栏
export const unreadSections = (counts: BiliCounts): BiliSection[] =>
  SECTIONS.map((section) => ({ ...section, count: counts[section.key] })).filter(({ count }) => count > 0)

// 点数字去消息中心里最该看的那一栏
const URGENT: (keyof BiliCounts)[] = ['reply', 'at', 'dm', 'up', 'like', 'system']
export const messageCenterUrl = (counts: BiliCounts): string => {
  const first = URGENT.find((key) => counts[key] > 0)
  return SECTIONS.find(({ key }) => key === first)?.url ?? BILI_MESSAGE_CENTER
}

// 鼠标停在数字上时的说明
export const describe = (counts: BiliCounts): string => {
  const text = unreadSections(counts)
    .map(({ key, name, count }) => `${key === 'at' ? '@' : name} ${count}`)
    .join(' · ')
  return text ? `B站未读：${text}。点这里打开消息中心` : ''
}

export type ToviewResult = { kind: 'ok'; count: number } | { kind: 'loggedOut' } | { kind: 'error' }

export const parseToview = (raw: unknown): ToviewResult => {
  const { code, data } = envelope(raw)
  if (code === LOGGED_OUT) return { kind: 'loggedOut' }
  if (code !== 0 || !data || typeof data.count !== 'number') return { kind: 'error' }
  return { kind: 'ok', count: count(data.count) }
}

export const parseStoredToview = (raw: unknown): BiliToview | null => {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  if (typeof value.count !== 'number') return null
  return { count: count(value.count), checkedAt: count(value.checkedAt) }
}

const hostPath = (url: string | undefined): { host: string; path: string } | null => {
  if (!url) return null
  try {
    const { protocol, hostname, pathname } = new URL(url)
    if (protocol !== 'https:' && protocol !== 'http:') return null
    return { host: hostname.toLowerCase(), path: pathname }
  } catch {
    return null
  }
}

// 子链接是不是 B站 消息中心
export const isBiliMessageUrl = (url: string | undefined): boolean => hostPath(url)?.host === 'message.bilibili.com'

// 子链接是不是 B站 稍后再看（www.bilibili.com/watchlater/…）
export const isBiliWatchlaterUrl = (url: string | undefined): boolean => {
  const target = hostPath(url)
  if (!target) return false
  return (target.host === 'www.bilibili.com' || target.host === 'bilibili.com') && /^\/watchlater(\/|$)/.test(target.path)
}
