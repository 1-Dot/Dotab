// 274 空白处右键的换一张、收藏；以及稍后读挤掉旧的以后那条提示
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref, type App } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type { WallpaperEntry } from '../../model/wallpaper'
import { READ_LATER_DROPPED_KEY, WALLPAPER_FAVORITES_KEY } from '../../data/storageKeys'
import { resetStorageForTests } from '../../utils/storage'
import { useSettingsStore, type BackgroundSetting } from '../../stores/settings'
import { useToastStore } from '../../stores/toast'

const page = vi.hoisted(() => ({ ask: vi.fn(), refs: {} as Record<string, { value: unknown }> }))
vi.mock('../../wallpaper/page', async (original) => {
  page.refs.shown = ref(null)
  page.refs.live = ref(null)
  return {
    ...(await original<object>()),
    askWallpaper: page.ask,
    shownWallpaper: page.refs.shown,
    liveWallpaper: page.refs.live,
  }
})
import ContextMenu from '../../components/ContextMenu.vue'
import { useReadLaterDropped } from '../useReadLaterDropped'

const entry = (n: string, extra: Partial<WallpaperEntry> = {}): WallpaperEntry => ({
  source: 'spotlight', id: `https://e.com/${n}.jpg`, cached: true, remote: `https://e.com/${n}.jpg`, title: '', copyright: '',
  location: n, link: '', day: '', fallback: false, favorite: false, ...extra,
})
const show = (live: WallpaperEntry | null, shown = live) => {
  page.refs.live.value = live
  page.refs.shown.value = shown && { entry: shown, src: shown.remote }
}

let app: App | null = null
const closed = vi.fn()
const settle = async () => {
  for (let i = 0; i < 8; i++) await nextTick()
}
const open = async (background: BackgroundSetting['type'], shortcut: object | null = null) => {
  app?.unmount()
  document.body.innerHTML = '<div id="app"></div>'
  const settings = useSettingsStore()
  settings.$patch({ themeMode: 'light', backgroundLight: { type: background, value: '' } })
  app = createApp(defineComponent(() => () => h(ContextMenu, { visible: true, x: 0, y: 0, shortcut: shortcut as never, onClose: closed })))
  app.use(pinia)
  app.mount('#app')
  await settle()
}
const items = () => Array.from(document.querySelectorAll('.context-menu li')).map((li) => li.textContent!.trim())
const clickItem = async (text: string) => {
  Array.from(document.querySelectorAll<HTMLElement>('.context-menu li')).find((li) => li.textContent!.trim() === text)!.click()
  await settle()
}
const saved = () => (JSON.parse(localStorage.getItem(WALLPAPER_FAVORITES_KEY)!) as { location: string }[]).map((f) => f.location)

let pinia: ReturnType<typeof createPinia>
beforeEach(async () => {
  vi.useFakeTimers()
  localStorage.clear()
  resetStorageForTests()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  pinia = createPinia()
  setActivePinia(pinia)
  page.ask.mockClear()
  closed.mockClear()
  const { setFavorites } = await import('../../wallpaper/favorites')
  await setFavorites([])
})
afterEach(() => {
  app?.unmount()
  app = null
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('空白处右键', () => {
  it('没用在线壁纸时还是原来的两项，右键图标的菜单里也没有', async () => {
    show(entry('a'))
    for (const type of ['default', 'color', 'image'] as const) {
      await open(type)
      expect(items()).toEqual(['添加快捷方式', '设置'])
      expect(document.querySelectorAll('.context-menu hr')).toHaveLength(1)
    }
    await open('spotlight', { id: 'x', name: 'X', url: 'https://x.test' })
    expect(items()).not.toContain('换一张壁纸')
  })

  it('聚焦：两项都有。必应一天一张，和聚焦的必应替补一样，只能收藏', async () => {
    show(entry('a'))
    await open('spotlight')
    expect(items()).toEqual(['添加快捷方式', '换一张壁纸', '收藏这张壁纸', '设置'])
    show(entry('b', { source: 'bing' }))
    await open('bing')
    expect(items()).toEqual(['添加快捷方式', '收藏这张壁纸', '设置'])
    show(entry('b', { source: 'bing', fallback: true }))
    await open('spotlight')
    expect(items()).toEqual(['添加快捷方式', '收藏这张壁纸', '设置'])
    show(null)
    await open('spotlight')
    expect(items()).toEqual(['添加快捷方式', '设置'])
  })

  it('只在收藏里轮换：只有这一张收藏时没得换', async () => {
    show(entry('a', { favorite: true }))
    await open('spotlight')
    await clickItem('收藏这张壁纸')
    await open('spotlight')
    expect(items()).toEqual(['添加快捷方式', '取消收藏', '设置'])
    show(entry('b'))
    await open('spotlight')
    await clickItem('收藏这张壁纸')
    show(entry('a', { favorite: true }))
    await open('spotlight')
    expect(items()).toContain('换一张壁纸')
  })

  it('换一张：先收起菜单；换上了不出声，一直没换上才说', async () => {
    show(entry('a'))
    await open('spotlight')
    await clickItem('换一张壁纸')
    expect(closed).toHaveBeenCalledTimes(1)
    expect(page.ask).toHaveBeenCalledWith('next')
    show(entry('b'))
    await vi.advanceTimersByTimeAsync(10000)
    expect(useToastStore().current).toBeNull()

    await open('spotlight')
    await clickItem('换一张壁纸')
    await vi.advanceTimersByTimeAsync(7000)
    expect(useToastStore().current).toBeNull()
    await vi.advanceTimersByTimeAsync(2000)
    expect(useToastStore().current?.message).toBe('没拿到新的壁纸，先用着这张')
  })

  it('收藏和取消收藏都能撤销；翻回以前的图时收藏的是眼前那张', async () => {
    show(entry('新的'), entry('白沙'))
    await open('spotlight')
    await clickItem('收藏这张壁纸')
    expect(saved()).toEqual(['白沙'])
    expect(useToastStore().current?.message).toBe('已收藏“白沙”')
    expect(items()).toContain('取消收藏')
    await clickItem('取消收藏')
    expect(saved()).toEqual([])
    expect(useToastStore().current?.message).toBe('已取消收藏')
    useToastStore().current!.action!()
    await settle()
    expect(saved()).toEqual(['白沙'])
  })
})

describe('稍后读挤掉旧的', () => {
  const visit = async () => {
    app?.unmount()
    app = createApp(defineComponent(() => (useReadLaterDropped(), () => h('div'))))
    app.use(pinia)
    app.mount(document.createElement('div'))
    await settle()
  }

  it('看到新标签页时说一次，能把它们在后台打开', async () => {
    const create = vi.fn(async () => ({}))
    vi.stubGlobal('chrome', { tabs: { create } })
    await visit()
    expect(useToastStore().current).toBeNull()
    const items = ['a', 'b'].map((n) => ({ id: n, url: `https://${n}.com/`, title: n, addedAt: 1 }))
    localStorage.setItem(READ_LATER_DROPPED_KEY, JSON.stringify(items))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await visit()
    expect(useToastStore().current).toBeNull()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    const toast = useToastStore().current!
    expect([toast.message, toast.actionLabel]).toEqual(['稍后读放满了，最早的 2 个被挤出去了', '打开这 2 个'])
    toast.action!()
    expect(create.mock.calls).toEqual([[{ url: 'https://a.com/', active: false }], [{ url: 'https://b.com/', active: false }]])
    useToastStore().dismiss()
    await visit()
    expect(useToastStore().current).toBeNull()
    vi.restoreAllMocks()
  })
})
