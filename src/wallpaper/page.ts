// 新标签页这边的在线壁纸：启动时从缓存拿图（不等网络），然后告诉后台“开了一页”，
// 必应看看要不要换今天的，聚焦准备好下一页用的那张。
import { computed, ref, shallowRef } from 'vue'
import {
  WALLPAPER_CACHE,
  WALLPAPER_MESSAGE,
  addRecent,
  cacheUrl,
  parseEntry,
  parseRecent,
  type WallpaperAction,
  type WallpaperEntry,
} from '../model/wallpaper'
import { BACKDROP_RECIPE_KEY, SCREEN_KEY, WALLPAPER_KEY, WALLPAPER_RECENT_KEY } from '../data/storageKeys'
import { onExternalChange, readJson, readStored, writeStored } from '../utils/storage'
import { isOnlineBackground, type BackgroundSetting, type SettingsState } from '../model/settings'
import { isImageRef } from '../model/imageRef'
import { loadImageUrl } from '../utils/imageStore'
import { sourceKey } from '../utils/autoAccent'
import { wallpaperImageKey } from './backdropStore'
import { primeBackdrop } from './backdrop'
import type { BackdropRecipe } from './compose'

export interface ShownWallpaper {
  entry: WallpaperEntry
  // 页面上用的图片地址：缓存里的图是 blob: 地址，没缓存时是原图网址
  src: string
}

// 这一页正在显示的在线壁纸
export const shownWallpaper = ref<ShownWallpaper | null>(null)
// 轮换给这一页的那张。平时就是正在显示的；往回翻的时候它不变，翻回来就是它
export const liveWallpaper = shallowRef<WallpaperEntry | null>(null)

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

// 正要显示的那张。图要从缓存里读一下才换上，连着点“上一张”时按它算翻到哪了
const target = shallowRef<WallpaperEntry | null>(null)

const show = async (entry: WallpaperEntry | null) => {
  target.value = entry
  const src = entry ? await srcFor(entry) : ''
  if (target.value !== entry) {
    // 读图的时候又点了别的
    if (src.startsWith('blob:')) URL.revokeObjectURL(src)
    return
  }
  const previous = shownWallpaper.value
  shownWallpaper.value = entry && src ? { entry, src } : null
  if (previous?.src.startsWith('blob:') && previous.src !== src) {
    // 等新图画上去再释放旧的
    setTimeout(() => URL.revokeObjectURL(previous.src), 2000)
  }
}

// 换成轮换来的一张（不是翻回去的）
const showLive = (entry: WallpaperEntry | null) => {
  liveWallpaper.value = entry
  return show(entry)
}

// 页面挂载前调用：有缓存的图就先准备好，第一帧就能画上
export const loadWallpaper = async (online: boolean): Promise<void> => {
  if (!online) return
  const entry = parseEntry(readJson(WALLPAPER_KEY))
  if (entry) await showLive(entry)
}

// --- 往回翻 ---
// 最近显示过的，新的在前（别的标签页显示过的也在里面）
const recent = shallowRef<WallpaperEntry[]>([])
export const recentWallpapers = computed(() => recent.value)

// 往两边翻各是哪张，没有时是 null
export const flipTargets = computed((): { older: WallpaperEntry | null; newer: WallpaperEntry | null } => {
  const list = recent.value
  const id = target.value?.id
  if (!id) return { older: null, newer: null }
  const at = list.findIndex((e) => e.id === id)
  // 这一页开着没动，它显示的那张已经被后来的挤掉了：比留着的都早
  if (at < 0) return { older: null, newer: list[list.length - 1] ?? null }
  return { older: list[at + 1] ?? null, newer: list[at - 1] ?? null }
})

// 只换这一页的，不影响下一个新标签页，也不改最近显示过的顺序
export const flipWallpaper = async (to: 'older' | 'newer') => {
  const entry = flipTargets.value[to]
  if (entry) await show(entry)
}

let wantNext = false
let watching = false

// 后台换了图时要不要在这一页换：
// 必应一天一张，换了就跟着换；聚焦和收藏轮换是给下一页准备的，这一页不跟着变，
// 除非这一页还没图、来源换了、开关了“只在收藏里轮换”、现在显示的是聚焦拿不到时的替补，或者点了“换一张”。
// 正翻着以前的图时，后台自己换的（必应新的一天、替补换成聚焦）不打断
const shouldTake = (entry: WallpaperEntry, online: boolean) => {
  const live = liveWallpaper.value
  if (!online) return false
  if (!live) return true
  if (wantNext) return entry.id !== target.value?.id
  if (live.id === entry.id && live.fallback === entry.fallback && live.favorite === entry.favorite) return false
  if (live.favorite !== entry.favorite) return true
  if (entry.favorite) return false
  const flipped = target.value?.id !== live.id
  // 替补换成不是替补的必应：是在设置里改选了必应，照常换
  if (live.fallback) return !flipped || (entry.source === 'bing' && !entry.fallback)
  return live.source !== entry.source || (entry.source === 'bing' && !flipped)
}

// 能“换一张”的：聚焦（不是替补的必应）和收藏轮换
export const canRotate = (entry: WallpaperEntry) => entry.favorite || (entry.source === 'spotlight' && !entry.fallback)

export const watchWallpaper = (isOnline: () => boolean) => {
  if (watching) return
  watching = true
  recent.value = parseRecent(readJson(WALLPAPER_RECENT_KEY))
  onExternalChange((key, value) => {
    if (key === WALLPAPER_RECENT_KEY) recent.value = parseRecent(value)
    if (key !== WALLPAPER_KEY) return
    const entry = parseEntry(value)
    if (!entry) {
      if (!isOnline()) void showLive(null)
      return
    }
    if (!shouldTake(entry, isOnline())) return
    wantNext = false
    void showLive(entry)
    send('shown', entry)
  })
}

// shown 记进最近显示过的，排到最前；这一页自己先记上，不等后台写回来
const send = (action: WallpaperAction, shown: WallpaperEntry | null) => {
  if (shown) recent.value = addRecent(recent.value, shown)
  extensionApi()
    ?.runtime?.sendMessage?.({ type: WALLPAPER_MESSAGE, action, shown })
    ?.catch?.(() => undefined)
}

export const askWallpaper = (action: 'opened' | 'next') => {
  if (action !== 'next') {
    send(action, liveWallpaper.value)
    return
  }
  // 换一张：后台存着的“现在这张”其实是给下一页准备好的，已经在缓存里，直接拿来用，
  // 再让后台往后挪一张；还没准备好时等后台拿到再换
  const ready = parseEntry(readJson(WALLPAPER_KEY))
  // 换掉的这张也重新记到最前，往回翻一张就是它（中间开过别的标签页也一样）
  const replaced = target.value
  if (ready && canRotate(ready) && ready.id !== liveWallpaper.value?.id && ready.id !== replaced?.id) {
    send('shown', replaced)
    void showLive(ready)
    send('opened', ready)
    return
  }
  wantNext = true
  send('next', replaced)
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

// 页面实际画的背景：在线壁纸换成缓存里的那张图；还没拿到图时先用默认背景。
// key 认的是图本身（在线壁纸每次打开都是新的 blob: 地址，key 不变）；
// value 可能是单独存的图的记号，真要用地址时过一遍 loadImageUrl
export type EffectiveBackground = BackgroundSetting & { key?: string }

const imageKeyOf = (value: string) => `image:${isImageRef(value) ? value : sourceKey(value)}`

export const effectiveBackground = (bg: BackgroundSetting): EffectiveBackground => {
  if (!isOnlineBackground(bg)) return bg.type === 'image' && bg.value ? { ...bg, key: imageKeyOf(bg.value) } : bg
  const shown = shownWallpaper.value
  if (!shown) return { type: 'default', value: '' }
  return { type: 'image', value: shown.src, key: wallpaperImageKey(shown.entry.id) }
}


// --- 壁纸成品的做法 ---
type LookSettings = Pick<SettingsState, 'overlayAdaptive' | 'overlayStrength' | 'overlayBlur'>

// 头像的左右边（按排版位置算，不受入场动画影响），页面排好后才量得到。左右位置只和窗口宽度有关
export const avatarEdges = (): [number, number] | null => {
  const el = document.querySelector<HTMLElement>('.user-greeting .avatar-img')
  if (!el || !el.offsetWidth) return null
  let left = 0
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) left += node.offsetLeft
  return [left, left + el.offsetWidth]
}

// 按现在的窗口。标签页在后台打开、还没有大小时返回 null。头像的位置要现做成品时才用得上，那时再量
export const pageRecipe = (settings: LookSettings, dark: boolean): BackdropRecipe | null => {
  const w = window.innerWidth
  const h = window.innerHeight
  if (!w || !h) return null
  return {
    w,
    h,
    ratio: Math.min(window.devicePixelRatio || 1, 2),
    dark,
    adaptive: settings.overlayAdaptive,
    strength: settings.overlayStrength,
    blur: settings.overlayBlur,
    avatar: null,
  }
}

// 记下来给后台，下一页的壁纸照着提前做好
export const rememberRecipe = async (recipe: BackdropRecipe): Promise<void> => {
  if (!extensionApi()?.storage?.local) return
  try {
    if (JSON.stringify(await readStored(BACKDROP_RECIPE_KEY)) === JSON.stringify(recipe)) return
    await writeStored({ [BACKDROP_RECIPE_KEY]: recipe })
  } catch {
    // 没记上就是后台照旧的做，页面对不上时自己现做
  }
}

export const isDarkNow = (mode: SettingsState['themeMode']) =>
  mode === 'system' ? !!window.matchMedia?.('(prefers-color-scheme: dark)').matches : mode === 'dark'

// 页面挂载前调用：先去拿壁纸成品，组件挂上时往往已经解码好了；
// 头像、没开柔化时的背景图是第一帧就要的，这里等它们的地址读出来
export const loadFirstFrame = async (settings: SettingsState): Promise<void> => {
  const dark = isDarkNow(settings.themeMode)
  const bg = dark ? settings.backgroundDark : settings.backgroundLight
  const needed = [settings.avatarUrl]
  if (settings.backgroundOverlay) {
    const entry = isOnlineBackground(bg) ? parseEntry(readJson(WALLPAPER_KEY)) : null
    const key = entry ? wallpaperImageKey(entry.id) : bg.type === 'image' && bg.value ? imageKeyOf(bg.value) : ''
    const recipe = pageRecipe(settings, dark)
    if (key && recipe) primeBackdrop(key, recipe)
  } else if (bg.type === 'image') needed.push(bg.value)
  await Promise.all(needed.filter(isImageRef).map(loadImageUrl))
}
