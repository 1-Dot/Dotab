import { beforeEach, describe, expect, it, vi } from 'vitest'

// 假的 chrome：storage、permissions、alarms、cookies、declarativeNetRequest
const store: Record<string, unknown> = {}
let granted = true
const alarms = new Set<string>()
let cookies: Record<string, string> = {}
const sessionRules: unknown[] = []

const fakeChrome = {
  storage: {
    local: {
      get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
      set: async (items: Record<string, unknown>) => void Object.assign(store, items),
      remove: async (key: string) => void delete store[key],
    },
    onChanged: { addListener: () => {} },
  },
  permissions: { contains: vi.fn(async () => granted), onRemoved: { addListener: () => {} } },
  alarms: {
    get: async (name: string) => (alarms.has(name) ? { name } : undefined),
    create: async (name: string) => void alarms.add(name),
    clear: async (name: string) => alarms.delete(name),
    onAlarm: { addListener: () => {} },
  },
  cookies: { get: async ({ name }: { name: string }) => (name in cookies ? { name, value: cookies[name] } : null) },
  declarativeNetRequest: {
    updateSessionRules: async (update: { addRules: unknown[] }) => void sessionRules.push(...update.addRules),
  },
  tabs: { TAB_ID_NONE: -1 },
  runtime: { onMessage: { addListener: () => {} }, onStartup: { addListener: () => {} }, onInstalled: { addListener: () => {} } },
}

type Handler = (init: RequestInit) => Response
let routes: Record<string, Handler> = {}
const fetchSpy = vi.fn((url: string, init: RequestInit) => {
  expect(init.credentials).toBe('include')
  const handler = routes[url]
  return handler ? Promise.resolve(handler(init)) : Promise.reject(new TypeError('Failed to fetch'))
})

const redirected = (url: string, body = '<html></html>') => {
  const response = new Response(body, { status: 200 })
  Object.defineProperty(response, 'redirected', { value: true })
  Object.defineProperty(response, 'url', { value: url })
  return response
}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key]
  alarms.clear()
  granted = true
  cookies = {}
  sessionRules.length = 0
  routes = {}
  fetchSpy.mockClear()
  vi.resetModules()
  vi.stubGlobal('chrome', fakeChrome)
  vi.stubGlobal('fetch', fetchSpy)
})

const YT_URL = 'https://www.youtube.com/youtubei/v1/notification/get_unseen_count?prettyPrint=false'
const GH_INDICATOR = 'https://github.com/notifications/indicator'
const GH_PAGE = 'https://github.com/notifications?query=is%3Aunread'

describe('YouTube 后台查询', () => {
  it('带签名发请求，写入数字，换 Origin 的规则只管这一个地址', async () => {
    store['dotab-youtube-notify'] = true
    cookies = { SAPISID: 's', '__Secure-3PAPISID': 't' }
    let sent: RequestInit | undefined
    routes[YT_URL] = (init) => {
      sent = init
      return new Response(JSON.stringify({ actions: [{ updateNotificationsUnseenCountAction: { unseenCount: 5 } }] }))
    }
    const { pollYoutube } = await import('../youtube')
    await pollYoutube(true)
    expect(store['dotab-youtube-unread']).toMatchObject({ count: 5, dot: false })
    const headers = sent!.headers as Record<string, string>
    expect(sent!.method).toBe('POST')
    expect(headers.Authorization).toMatch(/^SAPISIDHASH \d+_[0-9a-f]{40} SAPISID3PHASH /)
    expect(headers['X-Origin']).toBe('https://www.youtube.com')
    expect(JSON.parse(String(sent!.body)).context.client.clientName).toBe('WEB')
    expect(sessionRules).toHaveLength(1)
    expect(sessionRules[0]).toMatchObject({
      condition: { urlFilter: '|https://www.youtube.com/youtubei/v1/notification/get_unseen_count', tabIds: [-1] },
    })
    // 权限里要带 cookies
    expect(fakeChrome.permissions.contains).toHaveBeenCalledWith({
      origins: ['https://www.youtube.com/*'],
      permissions: ['cookies'],
    })
  })

  it('没有 SAPISID（没登录）时不发请求，清掉旧数字', async () => {
    store['dotab-youtube-notify'] = true
    store['dotab-youtube-unread'] = { count: 2, dot: false, checkedAt: 1 }
    const { pollYoutube } = await import('../youtube')
    await pollYoutube(true)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(store['dotab-youtube-unread']).toBeUndefined()
  })

  it('认不出的返回不出数字', async () => {
    store['dotab-youtube-notify'] = true
    cookies = { SAPISID: 's' }
    routes[YT_URL] = () => new Response(JSON.stringify({ responseContext: {} }))
    const { pollYoutube } = await import('../youtube')
    await pollYoutube(true)
    expect(store['dotab-youtube-unread']).toBeUndefined()
  })
})

describe('GitHub 后台查询', () => {
  it('铃铛说有未读时读一次未读页数条数', async () => {
    store['dotab-github-notify'] = true
    routes[GH_INDICATOR] = () => new Response('{"has_unread":true}')
    routes[GH_PAGE] = () => new Response('<div>1-25 of 31</div>')
    const { pollGithub } = await import('../github')
    await pollGithub(true)
    expect(store['dotab-github-unread']).toMatchObject({ count: 31, dot: false })
  })

  it('一分半内不再重新数通知页，过了再数', async () => {
    store['dotab-github-notify'] = true
    routes[GH_INDICATOR] = () => new Response('{"has_unread":true}')
    routes[GH_PAGE] = () => new Response('<div>1-25 of 31</div>')
    const { fetchGithubUnread } = await import('../github')
    const first = await fetchGithubUnread(null, 1_000_000)
    const second = await fetchGithubUnread(first as never, 1_000_000 + 60_000)
    expect(second).toMatchObject({ count: 31 })
    expect(fetchSpy.mock.calls.filter(([url]) => url === GH_PAGE)).toHaveLength(1)
    await fetchGithubUnread(second as never, 1_000_000 + 100_000)
    expect(fetchSpy.mock.calls.filter(([url]) => url === GH_PAGE)).toHaveLength(2)
  })

  it('数不出条数时只显示一个点', async () => {
    store['dotab-github-notify'] = true
    routes[GH_INDICATOR] = () => new Response('<span data-has-unread="true"></span>')
    routes[GH_PAGE] = () => new Response('<p>new layout</p>')
    const { pollGithub } = await import('../github')
    await pollGithub(true)
    expect(store['dotab-github-unread']).toMatchObject({ count: 0, dot: true })
  })

  it('没有未读时不读通知页', async () => {
    store['dotab-github-notify'] = true
    routes[GH_INDICATOR] = () => new Response('{"has_unread":false}')
    const { pollGithub } = await import('../github')
    await pollGithub(true)
    expect(store['dotab-github-unread']).toMatchObject({ count: 0, dot: false })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('被送去登录页时清掉', async () => {
    store['dotab-github-notify'] = true
    store['dotab-github-unread'] = { count: 3, dot: false, checkedAt: 1 }
    routes[GH_INDICATOR] = () => redirected('https://github.com/login?return_to=%2Fnotifications%2Findicator')
    const { pollGithub } = await import('../github')
    await pollGithub(true)
    expect(store['dotab-github-unread']).toBeUndefined()
  })

  it('没开时不发请求，建过的定时器也删掉', async () => {
    alarms.add('dotab-github-unread')
    store['dotab-github-unread'] = { count: 3, dot: false, checkedAt: 1 }
    const { GITHUB_ALARM } = await import('../github')
    const { createSitePoller } = await import('../sitePoller')
    const { SITES } = await import('@/model/siteUnread')
    const poller = createSitePoller({ spec: SITES.github, alarm: GITHUB_ALARM, periodMinutes: 2, fetchUnread: async () => null })
    await poller.sync(true)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(alarms.size).toBe(0)
    expect(store['dotab-github-unread']).toBeUndefined()
  })

  it('网络断一下时先留着上一次的数字', async () => {
    store['dotab-github-notify'] = true
    routes[GH_INDICATOR] = () => new Response('{"unread_count":4}')
    const { pollGithub } = await import('../github')
    await pollGithub(true)
    expect(store['dotab-github-unread']).toMatchObject({ count: 4 })
    routes = {}
    await pollGithub(true)
    expect(store['dotab-github-unread']).toMatchObject({ count: 4 })
  })
})
