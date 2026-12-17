// YouTube 和 GitHub 的未读数：存法、显示和“哪个快捷方式算这个网站”。不依赖 Vue，后台和新标签页都用。
// B站 的拆得更细（回复、@、私信……），还在 biliUnread.ts 里。
import { YT_HOME, YT_ORIGINS, YT_PERMISSIONS } from './youtubeUnread'
import { GH_NOTIFICATIONS, GH_ORIGINS } from './githubUnread'
import { GITHUB_NOTIFY_KEY, GITHUB_UNREAD_KEY, YOUTUBE_NOTIFY_KEY, YOUTUBE_UNREAD_KEY } from '../data/storageKeys'

// 新标签页打开或切回来时发给后台，催所有开着的网站查一次
export const UNREAD_REFRESH_MESSAGE = 'dotab-unread-refresh'

export type SiteId = 'youtube' | 'github'

// 后台写进 storage 的样子。dot：知道有未读、数不出几条，只显示一个点
export interface SiteUnread {
  count: number
  dot: boolean
  checkedAt: number
}

export interface SiteSpec {
  id: SiteId
  name: string
  origins: string[]
  permissions: chrome.runtime.ManifestPermission[]
  notifyKey: string
  unreadKey: string
  // 点数字去的地方
  openUrl: string
  matches(host: string): boolean
  describe(value: SiteUnread): string
}

const isHost = (host: string, domain: string) => host === domain || host.endsWith('.' + domain)

export const SITES: Record<SiteId, SiteSpec> = {
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    origins: YT_ORIGINS,
    permissions: YT_PERMISSIONS,
    notifyKey: YOUTUBE_NOTIFY_KEY,
    unreadKey: YOUTUBE_UNREAD_KEY,
    openUrl: YT_HOME,
    // YouTube Music 没有这个铃铛
    matches: (host) => isHost(host, 'youtube.com') && !isHost(host, 'music.youtube.com'),
    describe: (value) => `YouTube 有 ${value.count} 条新通知，在右上角的铃铛里。点这里打开 YouTube`,
  },
  github: {
    id: 'github',
    name: 'GitHub',
    origins: GH_ORIGINS,
    permissions: [],
    notifyKey: GITHUB_NOTIFY_KEY,
    unreadKey: GITHUB_UNREAD_KEY,
    openUrl: GH_NOTIFICATIONS,
    matches: (host) => host === 'github.com' || host === 'www.github.com' || host === 'gist.github.com',
    describe: (value) =>
      value.count > 0 ? `GitHub 有 ${value.count} 条未读通知。点这里打开通知` : 'GitHub 有未读通知。点这里打开通知',
  },
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0

export const parseStoredSite = (raw: unknown): SiteUnread | null => {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  return { count: count(value.count), dot: value.dot === true, checkedAt: count(value.checkedAt) }
}

export const hasUnread = (value: SiteUnread | null): value is SiteUnread => !!value && (value.count > 0 || value.dot)

export const sameUnread = (a: SiteUnread | null, b: SiteUnread | null): boolean =>
  !a || !b ? a === b : a.count === b.count && a.dot === b.dot

// 快捷方式是哪个网站的（只认 http/https）
export const siteOf = (url: string | undefined): SiteId | null => {
  if (!url) return null
  try {
    const { protocol, hostname } = new URL(url)
    if (protocol !== 'https:' && protocol !== 'http:') return null
    const host = hostname.toLowerCase()
    for (const spec of Object.values(SITES)) if (spec.matches(host)) return spec.id
    return null
  } catch {
    return null
  }
}
