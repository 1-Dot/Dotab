import { beforeEach, describe, expect, it, vi } from 'vitest'

// 假的 chrome、Cache Storage 和网络
const store: Record<string, unknown> = {}
let granted = false
const checkedOrigins: string[] = []
const alarms = new Set<string>()
const cached = new Map<string, Blob>()
const fetched: string[] = []
let spotlightOk = true
let bingDay = '20261217'

const fakeChrome = {
  storage: {
    local: {
      get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
      set: async (items: Record<string, unknown>) => void Object.assign(store, JSON.parse(JSON.stringify(items))),
      remove: async (key: string) => void delete store[key],
    },
  },
  // 只给了接口权限时也算能用聚焦（以前授权时还没有新的图片地址）
  permissions: {
    contains: async ({ origins }: { origins: string[] }) => {
      checkedOrigins.push(...origins)
      return granted
    },
  },
  alarms: {
    get: async (name: string) => (alarms.has(name) ? { name } : undefined),
    create: async (name: string) => void alarms.add(name),
    clear: async (name: string) => alarms.delete(name),
  },
}

const fakeCaches = {
  open: async () => ({
    match: async (url: string) => (cached.has(url) ? new Response(await cached.get(url)!.arrayBuffer()) : undefined),
    put: async (url: string, response: Response) => void cached.set(url, await response.blob()),
    keys: async () => [...cached.keys()].map((url) => ({ url })),
    delete: async (request: { url: string }) => cached.delete(request.url),
  }),
}

const image = () => new Response(new Uint8Array(4096), { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

let spotlightN = 0
const spotlightBody = () => ({
  batchrsp: {
    items: [1, 2, 3, 4].map(() => {
      spotlightN += 1
      return {
        item: JSON.stringify({
          ad: {
            landscapeImage: { asset: `https://img-s-msn-com.akamaized.net/tenant/amp/entityid/S${spotlightN}.img` },
            title: `聚焦 ${spotlightN}`,
            copyright: '© 摄影师',
          },
        }),
      }
    }),
  },
})

const settings = (type: string) => ({ backgroundLight: { type, value: '' }, backgroundDark: { type, value: '' } })

const load = async () => {
  vi.resetModules()
  return import('../fetcher')
}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key]
  alarms.clear()
  cached.clear()
  fetched.length = 0
  granted = false
  spotlightOk = true
  bingDay = '20261217'
  spotlightN = 0
  vi.stubGlobal('chrome', fakeChrome)
  vi.stubGlobal('caches', fakeCaches)
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url)
    if (url.includes('HPImageArchive')) {
      return json({
        images: [{ startdate: bingDay, url: `/th?id=OHR.D${bingDay}_1920x1080.jpg`, urlbase: `/th?id=OHR.D${bingDay}`, title: '必应', copyright: '© 某人', copyrightlink: 'https://www.bing.com/search?q=x' }],
      })
    }
    if (url.includes('fd.api.iris')) {
      if (!spotlightOk) throw new TypeError('Failed to fetch')
      return json(spotlightBody())
    }
    if (url.startsWith('https://www.bing.com/th') || url.startsWith('https://img-s-msn-com')) return image()
    throw new TypeError('Failed to fetch')
  })
})

describe('在线壁纸后台', () => {
  it('没选在线壁纸时什么都不下，也不建定时器', async () => {
    store['dotab-settings'] = settings('default')
    const { refreshWallpaper, WALLPAPER_ALARM } = await load()
    await refreshWallpaper('refresh')
    expect(fetched).toEqual([])
    expect(alarms.has(WALLPAPER_ALARM)).toBe(false)
    expect(store['dotab-wallpaper']).toBeUndefined()
  })

  it('必应：下载 4K 原图放进缓存，一小时内不重复问接口', async () => {
    store['dotab-settings'] = settings('bing')
    const { refreshWallpaper, WALLPAPER_ALARM } = await load()
    await refreshWallpaper('refresh')
    expect(alarms.has(WALLPAPER_ALARM)).toBe(true)
    const current = store['dotab-wallpaper'] as { source: string; cached: boolean; id: string; day: string }
    expect(current).toMatchObject({ source: 'bing', cached: true, day: '20261217' })
    expect(current.id).toContain('_UHD.jpg')
    expect(cached.size).toBe(1)
    const calls = fetched.length
    await refreshWallpaper('opened')
    expect(fetched.length).toBe(calls)
  })

  it('必应换了新的一天：换图，旧图从缓存删掉', async () => {
    store['dotab-settings'] = settings('bing')
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const state = store['dotab-wallpaper-state'] as { bingCheckedAt: number }
    state.bingCheckedAt = 0
    bingDay = '20261218'
    await refreshWallpaper('refresh')
    expect((store['dotab-wallpaper'] as { day: string }).day).toBe('20261218')
    expect(cached.size).toBe(1)
  })

  it('聚焦：没有权限时先显示必应，标成替补', async () => {
    store['dotab-settings'] = settings('spotlight')
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    expect(store['dotab-wallpaper']).toMatchObject({ source: 'bing', fallback: true })
    expect(fetched.some((u) => u.includes('fd.api.iris'))).toBe(false)
  })

  it('聚焦：每打开一页换一张，后面一直排着两张', async () => {
    store['dotab-settings'] = settings('spotlight')
    granted = true
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const first = store['dotab-wallpaper'] as { source: string; id: string; title: string }
    expect(first.source).toBe('spotlight')
    const queue = () => (store['dotab-wallpaper-state'] as { queue: unknown[] }).queue
    expect(queue()).toHaveLength(2)
    await refreshWallpaper('opened')
    const second = store['dotab-wallpaper'] as { id: string }
    expect(second.id).not.toBe(first.id)
    expect(queue()).toHaveLength(2)
    // 缓存里只留现在这张和排着的
    expect(cached.size).toBe(3)
  })

  it('聚焦接口出错：用必应替补，之后好了就换回聚焦', async () => {
    store['dotab-settings'] = settings('spotlight')
    granted = true
    spotlightOk = false
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    expect(store['dotab-wallpaper']).toMatchObject({ source: 'bing', fallback: true })
    spotlightOk = true
    ;(store['dotab-wallpaper-state'] as { spotlightFailedAt: number }).spotlightFailedAt = 0
    await refreshWallpaper('refresh')
    expect(store['dotab-wallpaper']).toMatchObject({ source: 'spotlight', fallback: false })
  })

  it('换回别的背景：清掉图片和定时器', async () => {
    store['dotab-settings'] = settings('bing')
    const { refreshWallpaper, WALLPAPER_ALARM } = await load()
    await refreshWallpaper('refresh')
    store['dotab-settings'] = settings('color')
    await refreshWallpaper('refresh')
    expect(store['dotab-wallpaper']).toBeUndefined()
    expect(alarms.has(WALLPAPER_ALARM)).toBe(false)
    expect(cached.size).toBe(0)
  })

  it('看能不能用聚焦时只看接口的权限，不要求图片地址的', async () => {
    checkedOrigins.length = 0
    store['dotab-settings'] = settings('spotlight')
    granted = true
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    expect(checkedOrigins.length).toBeGreaterThan(0)
    expect(new Set(checkedOrigins)).toEqual(new Set(['https://fd.api.iris.microsoft.com/*']))
  })
})
