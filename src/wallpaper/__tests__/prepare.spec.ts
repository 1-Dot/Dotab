import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackdropRecipe } from '../compose'

// 做图本身不在这里测，只看后台替哪几张、按什么做法做，以及清掉哪些
const composed: { key: string; dark: boolean }[] = []
vi.mock('../compose', () => ({
  createBlobComposer: () => ({
    compose: async (key: string, _blob: Blob, recipe: BackdropRecipe) => {
      composed.push({ key, dark: recipe.dark })
      return { canvas: { width: 1, height: 1, convertToBlob: async () => new Blob(['x'], { type: 'image/webp' }) }, meta: { ring: null, accent: null } }
    },
    close: () => undefined,
  }),
}))

const store: Record<string, unknown> = {}
const buckets = new Map<string, Map<string, Response>>()
const recipe: BackdropRecipe = { w: 1600, h: 900, ratio: 1, dark: false, adaptive: true, strength: 100, blur: 64, avatar: [500, 562] }
const entry = (id: string, source = 'spotlight', cached = true) => ({ source, id, cached, remote: id })
const url = (n: string) => `https://example.com/${n}.jpg`

const run = async () => {
  vi.resetModules()
  const { schedulePrepare } = await import('../prepare')
  schedulePrepare()
  await new Promise((resolve) => setTimeout(resolve, 30))
}
const finished = () => [...(buckets.get('dotab-backdrop')?.keys() ?? [])].map((k) => decodeURIComponent(k))

beforeEach(async () => {
  composed.length = 0
  buckets.clear()
  for (const key of Object.keys(store)) delete store[key]
  vi.stubGlobal('OffscreenCanvas', class {})
  vi.stubGlobal('createImageBitmap', async () => ({}))
  vi.stubGlobal('chrome', {
    storage: { local: { get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])) } },
  })
  vi.stubGlobal('caches', {
    open: async (name: string) => {
      if (!buckets.has(name)) buckets.set(name, new Map())
      const map = buckets.get(name)!
      return {
        match: async (key: string) => map.get(key)?.clone(),
        put: async (key: string, response: Response) => void map.set(key, response),
        keys: async () => [...map.keys()].map((u) => ({ url: u })),
        delete: async (request: { url: string }) => map.delete(request.url),
      }
    },
  })
  const { cacheUrl } = await import('../../model/wallpaper')
  const images = await caches.open('dotab-wallpaper')
  for (const n of ['a', 'b', 'c', 'bing']) await images.put(cacheUrl(url(n)), new Response('img'))
  store['dotab-settings'] = { themeMode: 'system', backgroundOverlay: true }
  store['dotab-backdrop-recipe'] = recipe
})
afterEach(() => vi.unstubAllGlobals())

describe('后台提前做壁纸成品', () => {
  it('下一页要用的和排着队的都做好；做过的不重做', async () => {
    store['dotab-wallpaper'] = entry(url('a'))
    store['dotab-wallpaper-state'] = { queue: [entry(url('b')), entry(url('c'))] }
    await run()
    expect(composed.map((c) => c.key)).toEqual(['a', 'b', 'c'].map((n) => `wallpaper:${url(n)}`))
    await run()
    expect(composed).toHaveLength(3)
  })

  it('轮换过去的不留，收藏的留着', async () => {
    store['dotab-wallpaper'] = entry(url('a'))
    await run()
    store['dotab-wallpaper'] = entry(url('b'))
    await run()
    expect(finished().some((k) => k.includes(url('a')))).toBe(false)
    store['dotab-wallpaper-favorites'] = [{ ...entry(url('b')), title: '', copyright: '' }]
    store['dotab-wallpaper'] = entry(url('c'))
    await run()
    expect(finished().some((k) => k.includes(url('b')))).toBe(true)
  })

  it('还能往回翻的留着，挤出去以后清掉；不重新做', async () => {
    store['dotab-wallpaper'] = entry(url('a'))
    await run()
    composed.length = 0
    store['dotab-wallpaper'] = entry(url('b'))
    store['dotab-wallpaper-recent'] = [entry(url('b')), entry(url('a'))]
    await run()
    expect(finished().some((k) => k.includes(url('a')))).toBe(true)
    expect(composed.map((c) => c.key)).toEqual([`wallpaper:${url('b')}`])
    store['dotab-wallpaper-recent'] = [entry(url('b'))]
    await run()
    expect(finished().some((k) => k.includes(url('a')))).toBe(false)
  })

  it('必应一张用一天：跟着系统换深浅色时两种都备好', async () => {
    store['dotab-wallpaper'] = entry(url('bing'), 'bing')
    await run()
    expect(composed.map((c) => c.dark)).toEqual([false, true])
    composed.length = 0
    buckets.delete('dotab-backdrop')
    store['dotab-settings'] = { themeMode: 'light' }
    await run()
    expect(composed.map((c) => c.dark)).toEqual([false])
  })

  it('没开柔化、页面还没记过窗口大小、图不在缓存里时都不做', async () => {
    store['dotab-wallpaper'] = entry(url('a'))
    store['dotab-settings'] = { backgroundOverlay: false }
    await run()
    store['dotab-settings'] = {}
    delete store['dotab-backdrop-recipe']
    await run()
    store['dotab-backdrop-recipe'] = recipe
    store['dotab-wallpaper'] = entry(url('a'), 'spotlight', false)
    await run()
    expect(composed).toHaveLength(0)
  })
})
