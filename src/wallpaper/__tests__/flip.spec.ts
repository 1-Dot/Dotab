import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// 假的 chrome：页面这边只读写 storage、发消息；onChanged 由测试自己触发
type Change = Record<string, { newValue: unknown }>
const store: Record<string, unknown> = {}
let changed: ((changes: Change, area: string) => void)[] = []
const sent: { action: string; shown: { id: string } | null }[] = []
const WALLPAPER = 'dotab-wallpaper'
const RECENT = 'dotab-wallpaper-recent'

const url = (n: string) => `https://example.com/${n}.jpg`
const entry = (n: string, extra: Record<string, unknown> = {}) => ({
  source: 'spotlight',
  id: url(n),
  cached: false,
  remote: url(n),
  title: '',
  copyright: '© 某人',
  location: n,
  link: '',
  day: '',
  fallback: false,
  favorite: false,
  ...extra,
})
const write = (key: string, value: unknown) => {
  store[key] = value
  for (const listener of changed) listener({ [key]: { newValue: value } }, 'local')
}
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
  await nextTick()
}

const open = async () => {
  vi.resetModules()
  changed = []
  const { initStorage } = await import('../../utils/storage')
  await initStorage([WALLPAPER, RECENT, 'dotab-wallpaper-favorites', 'dotab-settings'])
  const page = await import('../page')
  await page.loadWallpaper(true)
  page.watchWallpaper(() => true)
  page.askWallpaper('opened')
  return { ...page, shown: () => page.shownWallpaper.value?.entry.location ?? null }
}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key]
  sent.length = 0
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
        set: async (items: Record<string, unknown>) => void Object.assign(store, items),
        remove: async () => undefined,
      },
      onChanged: { addListener: (fn: (typeof changed)[number]) => void changed.push(fn) },
    },
    runtime: { sendMessage: async (m: (typeof sent)[number]) => void sent.push(m) },
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('往回翻壁纸', () => {
  it('打开时告诉后台这一页显示的是哪张；没有以前的时两边都翻不了', async () => {
    store[WALLPAPER] = entry('a')
    const page = await open()
    expect(sent).toMatchObject([{ action: 'opened', shown: { id: url('a') } }])
    expect(page.flipTargets.value).toEqual({ older: null, newer: null })
    await page.flipWallpaper('older')
    expect(page.shown()).toBe('a')
  })

  it('一张张往回翻到头，再翻回来；不发消息，不改顺序', async () => {
    store[WALLPAPER] = entry('c')
    store[RECENT] = [entry('b'), entry('a')]
    const page = await open()
    sent.length = 0
    await page.flipWallpaper('older')
    expect(page.shown()).toBe('b')
    await page.flipWallpaper('older')
    expect(page.shown()).toBe('a')
    expect(page.flipTargets.value.older).toBeNull()
    await page.flipWallpaper('older')
    expect(page.shown()).toBe('a')
    await page.flipWallpaper('newer')
    await page.flipWallpaper('newer')
    expect(page.shown()).toBe('c')
    expect(page.flipTargets.value.newer).toBeNull()
    expect(page.recentWallpapers.value.map((e) => e.location)).toEqual(['c', 'b', 'a'])
    expect(sent).toEqual([])
  })

  it('连着点不丢：图还没读出来时按已经点到的那张接着翻', async () => {
    store[WALLPAPER] = entry('d')
    store[RECENT] = [entry('c'), entry('b'), entry('a')]
    const page = await open()
    void page.flipWallpaper('older')
    void page.flipWallpaper('older')
    void page.flipWallpaper('older')
    await settle()
    expect(page.shown()).toBe('a')
  })

  it('翻着的时候，后台给下一页换图、必应换到新的一天，都不打断', async () => {
    store[WALLPAPER] = entry('今天', { source: 'bing' })
    store[RECENT] = [entry('昨天', { source: 'bing' })]
    const page = await open()
    await page.flipWallpaper('older')
    write(WALLPAPER, entry('明天', { source: 'bing' }))
    await settle()
    expect(page.shown()).toBe('昨天')
    // 没翻时照旧跟着换，并记进最近显示过的
    await page.flipWallpaper('newer')
    expect(page.shown()).toBe('今天')
    sent.length = 0
    write(WALLPAPER, entry('后天', { source: 'bing' }))
    await settle()
    expect(page.shown()).toBe('后天')
    expect(sent).toMatchObject([{ action: 'shown', shown: { id: url('后天') } }])
    expect(page.flipTargets.value.older?.location).toBe('今天')
  })

  it('翻着的时候在设置里换了来源：换成新来源的', async () => {
    store[WALLPAPER] = entry('b')
    store[RECENT] = [entry('a')]
    const page = await open()
    await page.flipWallpaper('older')
    write(WALLPAPER, entry('必应', { source: 'bing' }))
    await settle()
    expect(page.shown()).toBe('必应')
  })

  it('显示着替补的必应时翻回去：聚焦好了也不打断；改选必应时换', async () => {
    store[WALLPAPER] = entry('必应', { source: 'bing', fallback: true })
    store[RECENT] = [entry('a')]
    const page = await open()
    await page.flipWallpaper('older')
    write(WALLPAPER, entry('b'))
    await settle()
    expect(page.shown()).toBe('a')
    write(WALLPAPER, entry('必应', { source: 'bing' }))
    await settle()
    expect(page.shown()).toBe('必应')
  })

  it('点“换一张”后往回翻一张就是刚才换掉的，中间开过别的标签页也一样', async () => {
    store[WALLPAPER] = entry('a')
    const page = await open()
    // 别的标签页显示过 b，后台又备好了 c
    write(RECENT, [entry('b'), entry('a')])
    write(WALLPAPER, entry('c'))
    await settle()
    expect(page.shown()).toBe('a')
    page.askWallpaper('next')
    await settle()
    expect(page.shown()).toBe('c')
    expect(sent.slice(1)).toMatchObject([
      { action: 'shown', shown: { id: url('a') } },
      { action: 'opened', shown: { id: url('c') } },
    ])
    await page.flipWallpaper('older')
    expect(page.shown()).toBe('a')
  })

  it('备好的那张正好就是翻到的这张：让后台另拿一张', async () => {
    const fav = { favorite: true }
    store[WALLPAPER] = entry('a', fav)
    store[RECENT] = [entry('b', fav)]
    const page = await open()
    write(WALLPAPER, entry('b', fav))
    await page.flipWallpaper('older')
    expect(page.shown()).toBe('b')
    sent.length = 0
    page.askWallpaper('next')
    expect(sent).toMatchObject([{ action: 'next', shown: { id: url('b') } }])
    write(WALLPAPER, entry('a', fav))
    await settle()
    expect(page.shown()).toBe('a')
  })

  it('这一页的图已经被后来的挤出去：只能往新的方向翻', async () => {
    store[WALLPAPER] = entry('旧')
    const page = await open()
    write(RECENT, ['c', 'b', 'a'].map((n) => entry(n)))
    expect(page.flipTargets.value.older).toBeNull()
    await page.flipWallpaper('newer')
    expect(page.shown()).toBe('a')
  })
})

describe('右下角的翻页按钮', () => {
  const mount = async () => {
    const page = await open()
    const { createApp } = await import('vue')
    const { createPinia, setActivePinia } = await import('pinia')
    const { default: WallpaperCredit } = await import('../../components/WallpaperCredit.vue')
    const pinia = createPinia()
    setActivePinia(pinia)
    const host = document.createElement('div')
    const app = createApp(WallpaperCredit).use(pinia)
    app.mount(host)
    await nextTick()
    const flips = () => [...host.querySelectorAll<HTMLButtonElement>('[aria-disabled]')]
    const place = () => host.querySelector('.wp-credit-info:not(.wp-credit-swap-leave-active) .wp-credit-place-text')?.textContent
    return { page, host, app, flips, place }
  }

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
    store['dotab-settings'] = { backgroundLight: { type: 'spotlight', value: '' }, backgroundDark: { type: 'spotlight', value: '' } }
  })

  it('还没有以前的图时不出现，和原来一样', async () => {
    store[WALLPAPER] = entry('a')
    const { host, app, flips } = await mount()
    expect(host.querySelector('.wp-credit')).toBeTruthy()
    expect(flips()).toHaveLength(0)
    expect(host.querySelector('.wp-credit-room')).toBeNull()
    app.unmount()
  })

  it('点了就翻，按钮和底板一直是同一个；到头的那边标成不可用', async () => {
    store[WALLPAPER] = entry('b')
    store[RECENT] = [entry('a', { link: 'https://example.com/a' })]
    const { host, app, flips, page } = await mount()
    const pill = host.querySelector('.wp-credit')
    const [older, newer] = flips()
    expect([older!.ariaDisabled ?? older!.getAttribute('aria-disabled'), newer!.getAttribute('aria-disabled')]).toEqual(['false', 'true'])
    // 这张没有网页、另一张有：先空着位置
    expect(host.querySelector('.wp-credit-gap')).toBeTruthy()
    older!.click()
    await settle()
    expect(page.shownWallpaper.value?.entry.location).toBe('a')
    expect(host.querySelector('.wp-credit')).toBe(pill)
    expect(flips()[0]).toBe(older)
    expect([older!.getAttribute('aria-disabled'), newer!.getAttribute('aria-disabled')]).toEqual(['true', 'false'])
    expect(host.querySelector('.wp-credit-gap')).toBeNull()
    app.unmount()
  })

  it('翻到什么都没写的图时这一块还在，能翻回来', async () => {
    store[WALLPAPER] = entry('b')
    store[RECENT] = [entry('', { copyright: '' })]
    const { host, app, flips, page } = await mount()
    flips()[0]!.click()
    await settle()
    expect(host.querySelector('.wp-credit')).toBeTruthy()
    flips()[1]!.click()
    await settle()
    expect(page.shownWallpaper.value?.entry.location).toBe('b')
    app.unmount()
  })

  it('翻到的能收藏', async () => {
    store[WALLPAPER] = entry('b')
    store[RECENT] = [entry('a')]
    store['dotab-wallpaper-favorites'] = []
    const { host, app, flips } = await mount()
    flips()[0]!.click()
    await settle()
    host.querySelector<HTMLButtonElement>('[aria-pressed]')!.click()
    await settle()
    expect(store['dotab-wallpaper-favorites']).toMatchObject([{ id: url('a') }])
    app.unmount()
  })
})
