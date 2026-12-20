// 新标签页这边的在线壁纸：启动时从缓存拿图（不等网络），然后告诉后台“开了一页”，
// 必应看看要不要换今天的，聚焦准备好下一页用的那张。
import { ref } from 'vue'
import { WALLPAPER_CACHE, WALLPAPER_MESSAGE, cacheUrl, parseEntry, type WallpaperAction, type WallpaperEntry } from '../model/wallpaper'
import { SCREEN_KEY, WALLPAPER_KEY } from '../data/storageKeys'
import { onExternalChange, readJson } from '../utils/storage'
import { isOnlineBackground, type BackgroundSetting } from '../model/settings'

export interface ShownWallpaper {
  entry: WallpaperEntry
  // 页面上用的图片地址：缓存里的图是 blob: 地址，没缓存时是原图网址
  src: string
}

// 这一页正在显示的在线壁纸
export const shownWallpaper = ref<ShownWallpaper | null>(null)

const extensionApi = () => (globalThis as { chrome?: typeof chrome }).chrome

const srcFor = async (entry: WallpaperEntry): Promise<string> => {
  if (entry.cached && typeof caches !== 'undefined') {
    try {
      const response = await (await caches.open(WALLPAPER_CACHE)).match(cacheUrl(entry.id))
      if (response) return URL.createObjectURL(await response.blob())
    } catch {
      // 退回原图网址
    }
  }
  return entry.remote
}

const show = async (entry: WallpaperEntry | null) => {
  const src = entry ? await srcFor(entry) : ''
  const previous = shownWallpaper.value
  shownWallpaper.value = entry && src ? { entry, src } : null
  if (previous?.src.startsWith('blob:') && previous.src !== src) {
    // 等新图画上去再释放旧的
    setTimeout(() => URL.revokeObjectURL(previous.src), 2000)
  }
}

// 页面挂载前调用：有缓存的图就先准备好，第一帧就能画上
export const loadWallpaper = async (online: boolean): Promise<void> => {
  if (!online) return
  const entry = parseEntry(readJson(WALLPAPER_KEY))
  if (entry) await show(entry)
}

let wantNext = false
let watching = false

// 后台换了图时要不要在这一页换：
// 必应一天一张，换了就跟着换；聚焦和收藏轮换是给下一页准备的，这一页不跟着变，
// 除非这一页还没图、来源换了、开关了“只在收藏里轮换”、现在显示的是聚焦拿不到时的替补，或者点了“换一张”
const shouldTake = (entry: WallpaperEntry, online: boolean) => {
  const current = shownWallpaper.value
  if (!online) return false
  if (!current) return true
  const same = current.entry
  if (same.id === entry.id && same.fallback === entry.fallback && same.favorite === entry.favorite) return false
  if (wantNext) return true
  if (same.favorite !== entry.favorite) return true
  if (entry.favorite) return false
  return same.source !== entry.source || same.fallback || entry.source === 'bing'
}

// 能“换一张”的：聚焦（不是替补的必应）和收藏轮换
export const canRotate = (entry: WallpaperEntry) => entry.favorite || (entry.source === 'spotlight' && !entry.fallback)

export const watchWallpaper = (isOnline: () => boolean) => {
  if (watching) return
  watching = true
  onExternalChange((key, value) => {
    if (key !== WALLPAPER_KEY) return
    const entry = parseEntry(value)
    if (!entry) {
      if (!isOnline()) void show(null)
      return
    }
    if (!shouldTake(entry, isOnline())) return
    wantNext = false
    void show(entry)
  })
}

const send = (action: WallpaperAction) =>
  extensionApi()
    ?.runtime?.sendMessage?.({ type: WALLPAPER_MESSAGE, action })
    ?.catch?.(() => undefined)

export const askWallpaper = (action: WallpaperAction) => {
  if (action !== 'next') {
    send(action)
    return
  }
  // 换一张：后台存着的“现在这张”其实是给下一页准备好的，已经在缓存里，直接拿来用，
  // 再让后台往后挪一张；还没准备好时等后台拿到再换
  const ready = parseEntry(readJson(WALLPAPER_KEY))
  const current = shownWallpaper.value
  if (ready && canRotate(ready) && ready.id !== current?.entry.id) {
    void show(ready)
    send('opened')
    return
  }
  wantNext = true
  send('next')
}

// 告诉后台这台电脑屏幕的实际像素，图片按它缩
export const rememberScreen = () => {
  const local = extensionApi()?.storage?.local
  if (!local) return
  const ratio = Math.min(globalThis.devicePixelRatio || 1, 3)
  const w = Math.round(Math.max(screen.width, screen.height) * ratio)
  const h = Math.round(Math.min(screen.width, screen.height) * ratio)
  void local
    .get([SCREEN_KEY])
    .then((stored) => {
      const old = stored[SCREEN_KEY] as { w?: number; h?: number } | undefined
      if (old?.w === w && old?.h === h) return
      return local.set({ [SCREEN_KEY]: { w, h } })
    })
    .catch(() => undefined)
}

// 页面实际画的背景：在线壁纸换成缓存里的那张图；还没拿到图时先用默认背景
export type EffectiveBackground = BackgroundSetting & { key?: string }

export const effectiveBackground = (bg: BackgroundSetting): EffectiveBackground => {
  if (!isOnlineBackground(bg)) return bg
  const shown = shownWallpaper.value
  if (!shown) return { type: 'default', value: '' }
  return { type: 'image', value: shown.src, key: `wallpaper:${shown.entry.id}` }
}

