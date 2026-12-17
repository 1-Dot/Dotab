// YouTube 铃铛上的新通知数。用的是 YouTube 网页版自己调的接口（没有公开文档，改了要跟着修）：
// 带 Chrome 里已登录的 Cookie，再用 SAPISID 这个 Cookie 算一个签名放进 Authorization，和网页版一样。
// 读 SAPISID 要 cookies 权限，所以开的时候连同 youtube.com 的网站权限一起要。

export const YT_ORIGIN = 'https://www.youtube.com'
export const YT_HOME = 'https://www.youtube.com/'
export const YT_ORIGINS = ['https://www.youtube.com/*']
export const YT_PERMISSIONS: chrome.runtime.ManifestPermission[] = ['cookies']
export const YT_UNSEEN_PATH = '/youtubei/v1/notification/get_unseen_count'
export const YT_UNSEEN_URL = YT_ORIGIN + YT_UNSEEN_PATH + '?prettyPrint=false'
// 网页版的客户端版本号；太旧被拒时改这里
export const YT_CLIENT_VERSION = '2.20251208.06.00'

export const ytRequestBody = () => ({
  context: { client: { clientName: 'WEB', clientVersion: YT_CLIENT_VERSION, hl: 'zh-CN' } },
})

export interface YtCookies {
  sapisid?: string
  firstParty?: string
  thirdParty?: string
}

const sha1 = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const sapisidHash = async (secret: string, seconds: number, origin = YT_ORIGIN): Promise<string> =>
  `${seconds}_${await sha1(`${seconds} ${secret} ${origin}`)}`

// 网页版现在一次带三段：SAPISIDHASH、SAPISID1PHASH、SAPISID3PHASH。没有 Cookie 就是没登录，返回 null
export const authorization = async (cookies: YtCookies, seconds: number): Promise<string | null> => {
  const main = cookies.sapisid || cookies.thirdParty
  if (!main) return null
  const parts = [`SAPISIDHASH ${await sapisidHash(main, seconds)}`]
  if (cookies.firstParty) parts.push(`SAPISID1PHASH ${await sapisidHash(cookies.firstParty, seconds)}`)
  if (cookies.thirdParty) parts.push(`SAPISID3PHASH ${await sapisidHash(cookies.thirdParty, seconds)}`)
  return parts.join(' ')
}

export type UnseenResult = { kind: 'ok'; count: number } | { kind: 'error' }

const asCount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null

// 数字有时在最外层 unseenCount，有时在 actions 里的 updateNotificationsUnseenCountAction
export const parseUnseen = (raw: unknown): UnseenResult => {
  if (!raw || typeof raw !== 'object') return { kind: 'error' }
  const body = raw as Record<string, unknown>
  const top = asCount(body.unseenCount)
  if (top !== null) return { kind: 'ok', count: top }
  if (Array.isArray(body.actions)) {
    for (const action of body.actions) {
      const update = (action as Record<string, unknown> | null)?.updateNotificationsUnseenCountAction
      if (update && typeof update === 'object') {
        const value = asCount((update as Record<string, unknown>).unseenCount)
        if (value !== null) return { kind: 'ok', count: value }
      }
    }
  }
  return { kind: 'error' }
}
