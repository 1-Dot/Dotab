// 后台查 YouTube 铃铛上的新通知数
import { SITES, UNREAD_REFRESH_MESSAGE } from '../model/siteUnread'
import {
  YT_CLIENT_VERSION,
  YT_ORIGIN,
  YT_UNSEEN_PATH,
  YT_UNSEEN_URL,
  authorization,
  parseUnseen,
  ytRequestBody,
  type YtCookies,
} from '../model/youtubeUnread'
import { createSitePoller, type FetchResult } from './sitePoller'

export const YOUTUBE_ALARM = 'dotab-youtube-unread'
const TIMEOUT = 10_000
// 扩展发出的请求 Origin 是扩展自己的地址，YouTube 按网页版的 Origin 核对签名：
// 只对这一个地址、只对不在标签页里发的请求，把 Origin 换成 YouTube 自己的
const ORIGIN_RULE_ID = 4201

const readCookie = async (name: string): Promise<string | undefined> => {
  try {
    const cookie = await chrome.cookies.get({ url: YT_ORIGIN, name })
    return cookie?.value || undefined
  } catch {
    return undefined
  }
}

const readCookies = async (): Promise<YtCookies> => {
  const [sapisid, firstParty, thirdParty] = await Promise.all([
    readCookie('SAPISID'),
    readCookie('__Secure-1PAPISID'),
    readCookie('__Secure-3PAPISID'),
  ])
  return { sapisid, firstParty, thirdParty }
}

let ruleReady = false
const ensureOriginRule = async () => {
  if (ruleReady) return
  const dnr = chrome.declarativeNetRequest
  if (!dnr?.updateSessionRules) return
  try {
    await dnr.updateSessionRules({
      removeRuleIds: [ORIGIN_RULE_ID],
      addRules: [
        {
          id: ORIGIN_RULE_ID,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [
              { header: 'origin', operation: 'set' as chrome.declarativeNetRequest.HeaderOperation, value: YT_ORIGIN },
            ],
          },
          condition: {
            urlFilter: '|' + YT_ORIGIN + YT_UNSEEN_PATH,
            tabIds: [chrome.tabs?.TAB_ID_NONE ?? -1],
            resourceTypes: ['xmlhttprequest' as chrome.declarativeNetRequest.ResourceType],
          },
        },
      ],
    })
    ruleReady = true
  } catch {
    // 换不了 Origin 也照样试，失败了就不显示
  }
}

export const fetchYoutubeUnread = async (_previous: unknown, now: number): Promise<FetchResult> => {
  const auth = await authorization(await readCookies(), Math.floor(now / 1000))
  // 没有 SAPISID 就是没登录 YouTube
  if (!auth) return null
  await ensureOriginRule()
  const response = await fetch(YT_UNSEEN_URL, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT),
    headers: {
      'Content-Type': 'application/json',
      Authorization: auth,
      'X-Origin': YT_ORIGIN,
      'X-Goog-AuthUser': '0',
      'X-Youtube-Client-Name': '1',
      'X-Youtube-Client-Version': YT_CLIENT_VERSION,
    },
    body: JSON.stringify(ytRequestBody()),
  })
  if (response.status === 401) return null
  if (!response.ok) return 'keep'
  const result = parseUnseen(await response.json())
  if (result.kind !== 'ok') return 'keep'
  return { count: result.count, dot: false, checkedAt: now }
}

const poller = createSitePoller({
  spec: SITES.youtube,
  alarm: YOUTUBE_ALARM,
  periodMinutes: 1,
  fetchUnread: fetchYoutubeUnread,
})

export const pollYoutube = poller.poll
export const registerYoutubePolling = () => poller.register(UNREAD_REFRESH_MESSAGE)
