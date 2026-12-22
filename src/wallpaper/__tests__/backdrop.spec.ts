import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountApp, type Mounted } from './mountBackdrop'
import { backdropUrl, findBackdrop, findSimilarBackdrop, parseRecipe, pruneBackdrops, recipeKey, saveBackdrop } from '../backdropStore'
import type { BackdropRecipe } from '../compose'

const recipe = (patch: Partial<BackdropRecipe> = {}): BackdropRecipe => ({
  w: 1024, h: 768, ratio: 1, dark: false, adaptive: true, strength: 100, blur: 64, avatar: null, ...patch,
})
const meta = { ring: [0.5, 0.6], accent: { light: '#112233', dark: '#aabbcc' } }

// 假的 Cache Storage：按名字分开，记得存的先后
const stores = new Map<string, Map<string, { body: string; headers: Record<string, string> }>>()
const fakeCaches = {
  open: async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const map = stores.get(name)!
    return {
      match: async (url: string) => {
        const hit = map.get(url)
        return hit && { blob: async () => ({ body: hit.body }), headers: { get: (k: string) => hit.headers[k] ?? null } }
      },
      put: async (url: string, response: { body: string; headers: Record<string, string> }) => {
        map.delete(url)
        map.set(url, response)
      },
      keys: async () => [...map.keys()].map((url) => ({ url })),
      delete: async (request: { url: string }) => map.delete(request.url),
    }
  },
}
class FakeResponse {
  headers: Record<string, string>
  constructor(public body: unknown, init: { headers: Record<string, string> }) {
    this.headers = init.headers
  }
}
const blob = (body = 'x') => ({ type: 'image/webp', body }) as unknown as Blob
const keys = () => [...(stores.get('dotab-backdrop')?.keys() ?? [])]

beforeEach(() => {
  stores.clear()
  vi.stubGlobal('caches', fakeCaches)
  vi.stubGlobal('Response', FakeResponse)
})
afterEach(() => vi.unstubAllGlobals())

describe('壁纸成品的存取', () => {
  it('同一张图、同一个做法才算现成的，明暗数据一起拿回来', async () => {
    await saveBackdrop('wallpaper:a', recipe(), blob(), meta)
    expect((await findBackdrop('wallpaper:a', recipe()))?.meta).toEqual(meta)
    expect(await findBackdrop('wallpaper:b', recipe())).toBeNull()
    for (const other of [{ dark: true }, { strength: 90 }, { blur: 0 }, { adaptive: false }, { w: 1000 }, { ratio: 2 }]) {
      expect(await findBackdrop('wallpaper:a', recipe(other))).toBeNull()
    }
    // 头像的位置不影响画面
    expect(recipeKey(recipe({ avatar: [1, 2] }))).toBe(recipeKey(recipe()))
  })

  it('窗口大小不一样时，挑宽高比最接近、样子一样的顶一下', async () => {
    await saveBackdrop('image:a', recipe({ w: 500, h: 900 }), blob('tall'), meta)
    await saveBackdrop('image:a', recipe({ w: 1600, h: 1190 }), blob('near'), meta)
    await saveBackdrop('image:a', recipe({ w: 1020, h: 768, dark: true }), blob('dark'), meta)
    const similar = await findSimilarBackdrop('image:a', recipe())
    expect((similar?.blob as unknown as { body: { body: string } }).body.body).toBe('near')
    expect(await findSimilarBackdrop('image:b', recipe())).toBeNull()
  })

  it('清理：在用的留着，不会再出现的整张去掉，每张最多留四份', async () => {
    for (const w of [1, 2, 3, 4, 5, 6]) await saveBackdrop('image:mine', recipe({ w }), blob(), meta)
    await saveBackdrop('wallpaper:old', recipe(), blob(), meta)
    await saveBackdrop('wallpaper:next', recipe(), blob(), meta)
    await pruneBackdrops(['wallpaper:next'], (key) => key === 'wallpaper:old')
    expect(keys().filter((k) => k.includes('old'))).toHaveLength(0)
    expect(keys().filter((k) => k.includes('next'))).toHaveLength(1)
    // 留最近存的四份
    expect(keys().filter((k) => k.includes('mine'))).toEqual([3, 4, 5, 6].map((w) => backdropUrl('image:mine', recipe({ w }))))
  })

  it('记下的做法坏了就当没有', () => {
    expect(parseRecipe(recipe({ avatar: [600, 662] }))).toEqual(recipe({ avatar: [600, 662] }))
    expect(parseRecipe({ ...recipe(), w: 0 })).toBeNull()
    expect(parseRecipe({ ...recipe(), blur: '64' })).toBeNull()
    expect(parseRecipe(null)).toBeNull()
  })
})

describe('打开新标签页', () => {
  let page: Mounted | null = null
  afterEach(() => {
    page?.unmount()
    page = null
  })
  const imageKey = 'wallpaper:https://example.com/a.jpg'

  it('有现成的：直接铺上，不起 Worker，不读原图，主线程一个像素也不算', async () => {
    await saveBackdrop(imageKey, recipe(), blob(), meta)
    page = await mountApp({ id: 'https://example.com/a.jpg' })
    await vi.waitFor(() => expect(page!.ready()).toBe(true))
    expect(page.jobs).toHaveLength(0)
    expect(page.fetched).toHaveLength(0)
    expect(page.draws).toBe(1)
    expect(page.reads).toBe(0)
    // 原图被柔化层整个盖住，不让浏览器再画一遍
    expect(document.body.style.backgroundImage).toBe('')
  })

  it('没有现成的：交给 Worker 做，做好铺上', async () => {
    page = await mountApp({ id: 'https://example.com/a.jpg' })
    await vi.waitFor(() => expect(page!.jobs).toHaveLength(1))
    expect(page.jobs[0]).toMatchObject({ key: imageKey, recipe: { w: 1024, h: 768, dark: false, strength: 100 } })
    expect(page.ready()).toBe(false)
    page.answer(meta)
    await vi.waitFor(() => expect(page!.ready()).toBe(true))
    expect(page.reads).toBe(0)
  })

  it('Worker 解不了这张图：页面里再试一次，还不行就只做模糊、盖原稿的渐变，都不行才露出原图', async () => {
    page = await mountApp({ id: 'https://example.com/a.jpg' })
    await vi.waitFor(() => expect(page!.jobs).toHaveLength(1))
    page.fail()
    await vi.waitFor(() => expect(document.querySelector('.page-backdrop')).toBeNull())
    expect(document.body.style.backgroundImage).toContain('blob:wallpaper')
  })

  it('窗口大小变了：先拉伸着用旧的，不空着，再换成正好的', async () => {
    await saveBackdrop(imageKey, recipe({ w: 1000, h: 768 }), blob(), meta)
    page = await mountApp({ id: 'https://example.com/a.jpg' })
    await vi.waitFor(() => expect(page!.ready()).toBe(true))
    expect(page.draws).toBe(1)
    await vi.waitFor(() => expect(page!.jobs).toHaveLength(1))
    page.answer(meta)
    await vi.waitFor(() => expect(page!.draws).toBe(2))
    expect(page.ready()).toBe(true)
  })

  it('连着往回翻：旧的淡完才换上，中间那张不闪一下', async () => {
    const urlOf = (n: string) => `https://example.com/${n}.jpg`
    for (const n of ['a', 'b', 'c']) await saveBackdrop(`wallpaper:${urlOf(n)}`, recipe(), blob(), meta)
    page = await mountApp({ id: urlOf('a') })
    await vi.waitFor(() => expect(page!.ready()).toBe(true))
    const { shownWallpaper } = await import('../page')
    const turnTo = (n: string) => {
      const { entry } = shownWallpaper.value!
      shownWallpaper.value = { entry: { ...entry, id: urlOf(n) }, src: `blob:${n}` }
    }
    turnTo('b')
    await new Promise((resolve) => setTimeout(resolve, 60))
    turnTo('c')
    await new Promise((resolve) => setTimeout(resolve, 60))
    // 第一次点还不到 200 毫秒，旧的还在淡出
    expect(page.draws).toBe(1)
    expect(page.ready()).toBe(false)
    await vi.waitFor(() => expect(page!.ready()).toBe(true))
    expect(page.draws).toBe(2)
    expect(page.jobs).toHaveLength(0)
  })

  it('连着拖滑块：做完手上的只再做最后一个', async () => {
    await saveBackdrop(imageKey, recipe(), blob(), meta)
    page = await mountApp({ id: 'https://example.com/a.jpg' })
    await vi.waitFor(() => expect(page!.ready()).toBe(true))
    for (const strength of [95, 90, 85, 80]) {
      page.settings.overlayStrength = strength
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    await vi.waitFor(() => expect(page!.jobs).toHaveLength(1))
    page.answer(meta)
    await vi.waitFor(() => expect(page!.jobs).toHaveLength(2))
    expect(page.jobs[1]!.recipe.strength).toBe(80)
    // 拖的时候一直有画面
    expect(page.ready()).toBe(true)
    page.answer(meta)
    await vi.waitFor(() => expect(page!.draws).toBe(2))
    expect(page.jobs).toHaveLength(2)
  })

  it('关掉柔化：柔化层撤掉，露出原图', async () => {
    await saveBackdrop(imageKey, recipe(), blob(), meta)
    page = await mountApp({ id: 'https://example.com/a.jpg' })
    await vi.waitFor(() => expect(page!.ready()).toBe(true))
    page.settings.backgroundOverlay = false
    await vi.waitFor(() => expect(document.querySelector('.page-backdrop')).toBeNull())
    expect(document.body.style.backgroundImage).toContain('blob:wallpaper')
  })
})
