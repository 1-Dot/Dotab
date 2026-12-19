import { beforeEach, describe, expect, it, vi } from 'vitest'

// 假的 chrome：storage、permissions、alarms，加上假的 B站接口
const store: Record<string, unknown> = {}
let granted = true
const alarms = new Set<string>()
let responses: Record<string, () => Promise<Response>> = {}

const json = (body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))

const fakeChrome = {
  storage: {
    local: {
      get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
      set: async (items: Record<string, unknown>) => void Object.assign(store, items),
      remove: async (key: string) => void delete store[key],
    },
    onChanged: { addListener: () => {} },
  },
  permissions: { contains: async () => granted, onRemoved: { addListener: () => {} } },
  alarms: {
    get: async (name: string) => (alarms.has(name) ? { name } : undefined),
    create: async (name: string) => void alarms.add(name),
    clear: async (name: string) => alarms.delete(name),
    onAlarm: { addListener: () => {} },
  },
  runtime: { onMessage: { addListener: () => {} }, onStartup: { addListener: () => {} }, onInstalled: { addListener: () => {} } },
}

const FEED = { code: 0, data: { at: 0, reply: 3, like: 0, sys_msg: 0, up: 0 } }
const DM = { code: 0, data: { follow_unread: 2, unfollow_unread: 9 } }

const load = async () => {
  vi.resetModules()
  return import('../poll')
}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key]
  alarms.clear()
  granted = true
  vi.stubGlobal('chrome', fakeChrome)
  responses = {}
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    expect(init.credentials).toBe('include')
    const host = new URL(url).hostname
    const handler = responses[host]
    return handler ? handler() : Promise.reject(new TypeError('Failed to fetch'))
  })
})

describe('B站未读后台查询', () => {
  it('开着且有权限时写入数字并建定时器', async () => {
    store['dotab-bili-notify'] = true
    responses = { 'api.bilibili.com': json(FEED), 'api.vc.bilibili.com': json(DM) }
    const { syncBiliAlarm, BILI_ALARM } = await load()
    await syncBiliAlarm(true)
    expect(alarms.has(BILI_ALARM)).toBe(true)
    expect(store['dotab-bili-unread']).toMatchObject({ total: 5, counts: { reply: 3, dm: 2 } })
  })

  it('没开时不发请求，并清掉旧数字和定时器', async () => {
    store['dotab-bili-unread'] = { counts: { reply: 1 }, total: 1, checkedAt: 1 }
    alarms.add('dotab-bili-unread')
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    const { syncBiliAlarm } = await load()
    await syncBiliAlarm(true)
    expect(spy).not.toHaveBeenCalled()
    expect(store['dotab-bili-unread']).toBeUndefined()
    expect(alarms.size).toBe(0)
  })

  it('权限被收回时当作没开', async () => {
    store['dotab-bili-notify'] = true
    granted = false
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    const { pollBili } = await load()
    await pollBili(true)
    expect(spy).not.toHaveBeenCalled()
  })

  it('退出登录后数字消失', async () => {
    store['dotab-bili-notify'] = true
    store['dotab-bili-unread'] = { counts: { reply: 1 }, total: 1, checkedAt: 1 }
    responses = { 'api.bilibili.com': json({ code: -101 }), 'api.vc.bilibili.com': json({ code: -101 }) }
    const { pollBili } = await load()
    await pollBili(true)
    expect(store['dotab-bili-unread']).toBeUndefined()
  })

  it('断网时安静地不显示，也不往控制台打', async () => {
    store['dotab-bili-notify'] = true
    store['dotab-bili-unread'] = { counts: { reply: 1 }, total: 1, checkedAt: 1 }
    const error = vi.spyOn(console, 'error')
    const warn = vi.spyOn(console, 'warn')
    const { pollBili } = await load()
    await pollBili(true)
    // 后台刚启动，手里没有新近查到的数字：清掉
    expect(store['dotab-bili-unread']).toBeUndefined()
    expect(error).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  })

  it('查到过之后短暂断网，先留着上一次的数字', async () => {
    store['dotab-bili-notify'] = true
    responses = { 'api.bilibili.com': json(FEED), 'api.vc.bilibili.com': json(DM) }
    const { pollBili } = await load()
    await pollBili(true)
    responses = {}
    await pollBili(true)
    expect(store['dotab-bili-unread']).toMatchObject({ total: 5 })
  })

  it('接口返回 HTML 或怪格式时不显示', async () => {
    store['dotab-bili-notify'] = true
    responses = {
      'api.bilibili.com': () => Promise.resolve(new Response('<html>blocked</html>', { status: 200 })),
      'api.vc.bilibili.com': json(DM),
    }
    const { pollBili } = await load()
    await pollBili(true)
    expect(store['dotab-bili-unread']).toBeUndefined()
  })

  it('新标签页连着开时 15 秒内只查一次', async () => {
    store['dotab-bili-notify'] = true
    let calls = 0
    responses = {
      'api.bilibili.com': () => {
        calls++
        return json(FEED)()
      },
      'api.vc.bilibili.com': json(DM),
    }
    const { pollBili } = await load()
    await pollBili()
    await pollBili()
    await pollBili()
    expect(calls).toBe(1)
  })
})

describe('B站稍后再看总数', () => {
  const route = (toview: unknown, feedCalls: { n: number }) =>
    vi.stubGlobal('fetch', (url: string) => {
      const { hostname, pathname } = new URL(url)
      if (pathname === '/x/v2/history/toview') return json(toview)()
      feedCalls.n++
      return hostname === 'api.vc.bilibili.com' ? json(DM)() : json(FEED)()
    })

  it('只开稍后再看时只查它，写入总数', async () => {
    store['dotab-bili-toview'] = true
    const feed = { n: 0 }
    route({ code: 0, data: { count: 42, list: [] } }, feed)
    const { syncBiliAlarm, BILI_ALARM } = await load()
    await syncBiliAlarm(true)
    expect(alarms.has(BILI_ALARM)).toBe(true)
    expect(store['dotab-bili-toview-count']).toMatchObject({ count: 42 })
    expect(feed.n).toBe(0)
    expect(store['dotab-bili-unread']).toBeUndefined()
  })

  it('三分钟内定时查询不再拉稍后再看', async () => {
    store['dotab-bili-toview'] = true
    store['dotab-bili-notify'] = true
    let toviewCalls = 0
    vi.stubGlobal('fetch', (url: string) => {
      const { hostname, pathname } = new URL(url)
      if (pathname === '/x/v2/history/toview') {
        toviewCalls++
        return json({ code: 0, data: { count: 3 } })()
      }
      return hostname === 'api.vc.bilibili.com' ? json(DM)() : json(FEED)()
    })
    const { pollBili } = await load()
    await pollBili(true, true)
    await pollBili(true)
    await pollBili(true)
    expect(toviewCalls).toBe(1)
    expect(store['dotab-bili-unread']).toMatchObject({ total: 5 })
  })

  it('退出登录时清掉，关掉开关也清掉', async () => {
    store['dotab-bili-toview'] = true
    store['dotab-bili-toview-count'] = { count: 9, checkedAt: 1 }
    route({ code: -101 }, { n: 0 })
    const { pollBili, syncBiliAlarm } = await load()
    await pollBili(true, true)
    expect(store['dotab-bili-toview-count']).toBeUndefined()
    store['dotab-bili-toview-count'] = { count: 9, checkedAt: 1 }
    store['dotab-bili-toview'] = false
    await syncBiliAlarm(true)
    expect(store['dotab-bili-toview-count']).toBeUndefined()
  })
})
