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

const settings = (type: string, extra: Record<string, unknown> = {}) => ({
  backgroundLight: { type, value: '' },
  backgroundDark: { type, value: '' },
  ...extra,
})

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
    if (
      url.startsWith('https://www.bing.com/th') ||
      url.startsWith('https://img-s-msn-com') ||
      url.startsWith('https://res.public.onecdn.static.microsoft/')
    )
      return image()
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

  // 像真的页面那样：打开时显示存着的那张，并告诉后台
  type Stored = { id: string; title: string }
  const openPage = async (refresh: (action: 'opened', shown: never) => Promise<void>) => {
    const shown = store['dotab-wallpaper'] as Stored
    await refresh('opened', shown as never)
    return shown.id
  }
  const recentIds = () => ((store['dotab-wallpaper-recent'] ?? []) as Stored[]).map((e) => e.id)
  const hasImage = (id: string) => [...cached.keys()].some((k) => k.endsWith(`/${encodeURIComponent(id)}`))

  it('显示过的图留着，能往回翻 10 张；再早的连图一起清掉', async () => {
    store['dotab-settings'] = settings('spotlight')
    granted = true
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const opened: string[] = []
    for (let i = 0; i < 14; i++) opened.unshift(await openPage(refreshWallpaper))
    // 现在这张加上往回 10 张
    expect(recentIds()).toEqual(opened.slice(0, 11))
    for (const id of opened.slice(0, 11)) expect(hasImage(id)).toBe(true)
    for (const id of opened.slice(11)) expect(hasImage(id)).toBe(false)
    // 另外只有下一页的和排着的两张
    expect(cached.size).toBe(11 + 3)
  })

  it('按真的显示过的算：后台换掉、没在任何一页显示过的不记；同一张只占一个位置', async () => {
    store['dotab-settings'] = settings('spotlight')
    granted = true
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const a = store['dotab-wallpaper'] as Stored
    // 两页几乎同时打开，读到的是同一张
    await Promise.all([refreshWallpaper('opened', a as never), refreshWallpaper('opened', a as never)])
    expect(recentIds()).toEqual([a.id])
    const b = store['dotab-wallpaper'] as Stored
    await refreshWallpaper('opened', b as never)
    await refreshWallpaper('shown', a as never)
    expect(recentIds()).toEqual([a.id, b.id])
  })

  it('只报告显示了哪张时不换图、不问接口', async () => {
    store['dotab-settings'] = settings('spotlight')
    granted = true
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const current = store['dotab-wallpaper'] as Stored
    const calls = fetched.length
    await refreshWallpaper('shown', current as never)
    expect(store['dotab-wallpaper']).toEqual(current)
    expect(fetched.length).toBe(calls)
    expect(recentIds()).toEqual([current.id])
  })

  it('不用在线壁纸了：最近显示过的也清掉，之后不再记', async () => {
    store['dotab-settings'] = settings('spotlight')
    granted = true
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const shown = store['dotab-wallpaper'] as Stored
    await openPage(refreshWallpaper)
    store['dotab-settings'] = settings('color')
    await refreshWallpaper('refresh')
    expect(store['dotab-wallpaper-recent']).toBeUndefined()
    expect(cached.size).toBe(0)
    await refreshWallpaper('shown', shown as never)
    expect(store['dotab-wallpaper-recent']).toBeUndefined()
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

  it('只在收藏里轮换：没存过收藏时用预置的两张，每打开一页换一张，不去问必应', async () => {
    store['dotab-settings'] = settings('bing', { wallpaperFavoritesOnly: true })
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const first = store['dotab-wallpaper'] as { id: string; favorite: boolean; location: string; cached: boolean }
    expect(first.favorite).toBe(true)
    expect(first.cached).toBe(true)
    expect(first.location).toMatch(/Wylie Bay|White Sands/)
    expect(fetched.some((u) => u.includes('HPImageArchive'))).toBe(false)
    // 定时检查不换
    await refreshWallpaper('refresh')
    expect((store['dotab-wallpaper'] as { id: string }).id).toBe(first.id)
    await refreshWallpaper('opened')
    const second = store['dotab-wallpaper'] as { id: string }
    expect(second.id).not.toBe(first.id)
    await refreshWallpaper('opened')
    expect((store['dotab-wallpaper'] as { id: string }).id).toBe(first.id)
  })

  it('只在收藏里轮换：一轮里每张都轮到，不连着重复', async () => {
    const favs = [1, 2, 3, 4].map((n) => ({
      source: 'bing',
      id: `https://www.bing.com/th?id=OHR.F${n}_UHD.jpg`,
      remote: `https://www.bing.com/th?id=OHR.F${n}_UHD.jpg`,
      title: `收藏 ${n}`,
      copyright: '某地 (© 某人)',
    }))
    store['dotab-wallpaper-favorites'] = favs
    store['dotab-settings'] = settings('spotlight', { wallpaperFavoritesOnly: true })
    granted = true
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const shown: string[] = [(store['dotab-wallpaper'] as { id: string }).id]
    for (let i = 0; i < 8; i++) {
      await refreshWallpaper('opened')
      shown.push((store['dotab-wallpaper'] as { id: string }).id)
    }
    for (let i = 1; i < shown.length; i++) expect(shown[i]).not.toBe(shown[i - 1])
    expect(new Set(shown.slice(0, 4)).size).toBeGreaterThanOrEqual(3)
    expect(new Set(shown).size).toBe(4)
    expect(fetched.some((u) => u.includes('fd.api.iris'))).toBe(false)
  })

  it('只在收藏里轮换但没有收藏：照常用必应', async () => {
    store['dotab-wallpaper-favorites'] = []
    store['dotab-settings'] = settings('bing', { wallpaperFavoritesOnly: true })
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    expect(store['dotab-wallpaper']).toMatchObject({ source: 'bing', favorite: false })
  })

  it('关掉只在收藏里轮换：马上换回聚焦；收藏的图一直留在缓存里', async () => {
    store['dotab-settings'] = settings('spotlight', { wallpaperFavoritesOnly: true })
    granted = true
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const fav = store['dotab-wallpaper'] as { id: string; favorite: boolean }
    expect(fav.favorite).toBe(true)
    store['dotab-settings'] = settings('spotlight')
    await refreshWallpaper('refresh')
    expect(store['dotab-wallpaper']).toMatchObject({ source: 'spotlight', favorite: false })
    // 两张预置的收藏随机先轮到哪张，看刚才那张还在不在
    expect([...cached.keys()].some((k) => k.endsWith(encodeURIComponent(fav.id)))).toBe(true)
    // 换成纯色背景：别的图清掉，收藏的留着
    store['dotab-settings'] = settings('color')
    await refreshWallpaper('refresh')
    expect([...cached.keys()].every((k) => k.includes('onecdn'))).toBe(true)
    expect(cached.size).toBeGreaterThan(0)
  })

  it('准备好的那张被取消收藏：换一张还在收藏里的', async () => {
    store['dotab-settings'] = settings('bing', { wallpaperFavoritesOnly: true })
    const { refreshWallpaper } = await load()
    await refreshWallpaper('refresh')
    const { PRESET_FAVORITES } = await import('../../model/wallpaper')
    const current = (store['dotab-wallpaper'] as { id: string }).id
    store['dotab-wallpaper-favorites'] = PRESET_FAVORITES.filter((f) => f.id !== current)
    await refreshWallpaper('refresh')
    expect((store['dotab-wallpaper'] as { id: string }).id).not.toBe(current)
  })
})
