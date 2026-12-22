// 后台脚本里的在线壁纸：必应每天一张，Windows 聚焦每打开一个新标签页换一张。
// 背景选了在线壁纸才工作。图片下载后缩到屏幕大小放进 Cache Storage，
// 新标签页打开时直接从缓存拿，不用等网络。换好图以后再把柔化过的成品也提前做好（prepare.ts）。
import {
  WALLPAPER_CACHE,
  WALLPAPER_MESSAGE,
  SPOTLIGHT_API_ORIGIN,
  addRecent,
  bingApiUrl,
  cacheUrl,
  favoriteEntry,
  isWallpaperSource,
  marketOf,
  parseBing,
  parseEntry,
  parseFavorites,
  parseRecent,
  parseSpotlight,
  spotlightApiUrl,
  type FavoriteWallpaper,
  type WallpaperAction,
  type WallpaperEntry,
  type WallpaperSource,
} from '../model/wallpaper'
import {
  SCREEN_KEY,
  SETTINGS_KEY,
  WALLPAPER_FAVORITES_KEY,
  WALLPAPER_KEY,
  WALLPAPER_RECENT_KEY,
  WALLPAPER_STATE_KEY,
  BACKDROP_RECIPE_KEY,
} from '../data/storageKeys'
import { schedulePrepare } from './prepare'

export const WALLPAPER_ALARM = 'dotab-wallpaper'
const PERIOD_MINUTES = 60
// 必应的接口多久问一次（图片没变就不重新下载）
const BING_CHECK_GAP = 45 * 60_000
// 聚焦出错后隔多久再试
const SPOTLIGHT_RETRY_GAP = 10 * 60_000
// 聚焦预先准备好几张
const QUEUE_SIZE = 2
const SEEN_MAX = 60
const TIMEOUT = 20_000

interface State {
  lastSource: WallpaperSource | null
  bing: WallpaperEntry | null
  bingCheckedAt: number
  queue: WallpaperEntry[]
  seen: string[]
  spotlightFailedAt: number
  // 只在收藏里轮换：这一轮还没轮到的收藏（洗过牌的），轮完再洗一次，每张都轮得到
  favoriteBag: string[]
}

const emptyState = (): State => ({
  lastSource: null,
  bing: null,
  bingCheckedAt: 0,
  queue: [],
  seen: [],
  spotlightFailedAt: 0,
  favoriteBag: [],
})

const parseState = (raw: unknown): State => {
  const v = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
  return {
    lastSource: isWallpaperSource(v.lastSource) ? v.lastSource : null,
    bing: parseEntry(v.bing),
    bingCheckedAt: num(v.bingCheckedAt),
    queue: Array.isArray(v.queue) ? v.queue.map(parseEntry).filter((e): e is WallpaperEntry => !!e) : [],
    seen: Array.isArray(v.seen) ? v.seen.filter((x): x is string => typeof x === 'string').slice(-SEEN_MAX) : [],
    spotlightFailedAt: num(v.spotlightFailedAt),
    favoriteBag: Array.isArray(v.favoriteBag) ? v.favoriteBag.filter((x): x is string => typeof x === 'string') : [],
  }
}

interface StoredSettings {
  backgroundLight?: { type?: unknown }
  backgroundDark?: { type?: unknown }
  wallpaperFavoritesOnly?: unknown
}

// 背景选的是哪个在线来源（浅色深色用的是同一个）；没选在线壁纸时是 null
// favoritesOnly：设置里打开了“只在收藏里轮换”
const readConfig = async (): Promise<{ source: WallpaperSource | null; favoritesOnly: boolean }> => {
  const stored = await chrome.storage.local.get([SETTINGS_KEY])
  const settings = stored[SETTINGS_KEY] as StoredSettings | undefined
  const light = settings?.backgroundLight?.type
  const dark = settings?.backgroundDark?.type
  const source = isWallpaperSource(light) ? light : isWallpaperSource(dark) ? dark : null
  return { source, favoritesOnly: settings?.wallpaperFavoritesOnly === true }
}

const readFavorites = async (): Promise<FavoriteWallpaper[]> =>
  parseFavorites((await chrome.storage.local.get([WALLPAPER_FAVORITES_KEY]))[WALLPAPER_FAVORITES_KEY])

// 只看接口的权限：以前授权时还没有新的图片地址，那时给过权限的照样能用聚焦（图片拿不到就直接用网址显示）
const hasSpotlightPermission = () =>
  chrome.permissions.contains({ origins: [SPOTLIGHT_API_ORIGIN] }).catch(() => false)

const getJson = async (url: string): Promise<unknown> => {
  const response = await fetch(url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT) })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

// --- 图片：缩到屏幕大小（铺满屏幕要的大小，不放大），存进 Cache Storage ---
const readScreen = async (): Promise<{ w: number; h: number }> => {
  try {
    const raw = (await chrome.storage.local.get([SCREEN_KEY]))[SCREEN_KEY] as { w?: unknown; h?: unknown } | undefined
    const w = Number(raw?.w)
    const h = Number(raw?.h)
    if (w > 0 && h > 0) return { w: Math.min(w, 7680), h: Math.min(h, 4320) }
  } catch {
    // 用默认值
  }
  return { w: 2560, h: 1440 }
}

const shrink = async (blob: Blob): Promise<Blob> => {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') return blob
  const screen = await readScreen()
  let probe: ImageBitmap
  try {
    probe = await createImageBitmap(blob)
  } catch {
    return blob
  }
  const { width, height } = probe
  probe.close()
  const scale = Math.max(screen.w / width, screen.h / height)
  // 原图不比屏幕大多少：原样存，不重新压缩
  if (scale >= 0.85) return blob
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  try {
    const bitmap = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' })
    const canvas = new OffscreenCanvas(w, h)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    bitmap.close()
    const out = await canvas.convertToBlob({ type: 'image/webp', quality: 0.92 })
    return out.type === 'image/webp' ? out : await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
  } catch {
    return blob
  }
}

// 下载并缓存。拿不到图片内容（比如没有那个网站的权限）时返回 false，页面直接用网址显示
const download = async (id: string, urls: string[]): Promise<{ ok: boolean; url: string }> => {
  const cache = await caches.open(WALLPAPER_CACHE)
  if (await cache.match(cacheUrl(id))) return { ok: true, url: urls[0] }
  for (const url of urls) {
    try {
      const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT) })
      if (!response.ok) continue
      const blob = await response.blob()
      // 有的图片地址不带类型；明说不是图片（比如出错页）的不要
      if (blob.size < 1024 || (blob.type && !blob.type.startsWith('image/'))) continue
      const small = await shrink(blob)
      await cache.put(cacheUrl(id), new Response(small, { headers: { 'Content-Type': small.type || 'image/jpeg' } }))
      return { ok: true, url }
    } catch {
      // 试下一个地址
    }
  }
  return { ok: false, url: urls[0] }
}

// 只留还用得上的图片；收藏的图一直留着（不管现在是不是在轮换收藏）
const pruneCache = async (keep: (WallpaperEntry | null)[], favorites: FavoriteWallpaper[]) => {
  try {
    const wanted = new Set([
      ...keep.filter((e): e is WallpaperEntry => !!e?.cached).map((e) => cacheUrl(e.id)),
      ...favorites.map((f) => cacheUrl(f.id)),
    ])
    const cache = await caches.open(WALLPAPER_CACHE)
    for (const request of await cache.keys()) {
      if (!wanted.has(request.url)) await cache.delete(request)
    }
  } catch {
    // 下次再清
  }
}

// --- 必应 ---
const fetchBing = async (state: State, force: boolean): Promise<WallpaperEntry | null> => {
  if (!force && state.bing && Date.now() - state.bingCheckedAt < BING_CHECK_GAP) return state.bing
  try {
    const image = parseBing(await getJson(bingApiUrl(marketOf(navigator.language))))
    state.bingCheckedAt = Date.now()
    if (!image) return state.bing
    const id = image.urls[0]
    if (state.bing?.id === id && state.bing.cached) return state.bing
    const result = await download(id, image.urls)
    state.bing = {
      source: 'bing',
      id,
      cached: result.ok,
      remote: result.url,
      title: image.title,
      copyright: image.copyright,
      location: '',
      link: image.link,
      day: image.day,
      fallback: false,
      favorite: false,
    }
    return state.bing
  } catch {
    // 断网之类：先用上次那张
    return state.bing
  }
}

// --- Windows 聚焦：排好下几张，打开新标签页时拿走一张 ---
const fillQueue = async (state: State): Promise<void> => {
  if (state.queue.length >= QUEUE_SIZE) return
  if (Date.now() - state.spotlightFailedAt < SPOTLIGHT_RETRY_GAP) return
  if (!(await hasSpotlightPermission())) return
  try {
    const images = parseSpotlight(await getJson(spotlightApiUrl(marketOf(navigator.language))))
    if (!images.length) throw new Error('empty')
    // 先挑没看过的；全看过了也照样用，总比没有好
    const fresh = images.filter((img) => !state.seen.includes(img.url) && !state.queue.some((e) => e.id === img.url))
    const picks = (fresh.length ? fresh : images).slice(0, QUEUE_SIZE - state.queue.length)
    for (const img of picks) {
      const result = await download(img.url, [img.url])
      state.queue.push({
        source: 'spotlight',
        id: img.url,
        cached: result.ok,
        remote: img.url,
        title: img.title,
        copyright: img.copyright,
        location: img.location,
        link: img.link,
        day: '',
        fallback: false,
        favorite: false,
      })
      state.seen = [...state.seen.filter((u) => u !== img.url), img.url].slice(-SEEN_MAX)
    }
    state.spotlightFailedAt = 0
  } catch {
    state.spotlightFailedAt = Date.now()
  }
}

// --- 只在收藏里轮换：每次从洗过牌的一轮里拿一张，轮完再洗；尽量不和现在这张重复 ---
const shuffle = <T>(list: T[]): T[] => {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const pickFavorite = async (
  state: State,
  favorites: FavoriteWallpaper[],
  current: WallpaperEntry | null,
): Promise<WallpaperEntry> => {
  const ids = new Set(favorites.map((f) => f.id))
  state.favoriteBag = state.favoriteBag.filter((id) => ids.has(id) && id !== current?.id)
  if (!state.favoriteBag.length) {
    const others = favorites.filter((f) => f.id !== current?.id)
    state.favoriteBag = shuffle(others.length ? others : favorites).map((f) => f.id)
  }
  const id = state.favoriteBag.shift()!
  const fav = favorites.find((f) => f.id === id)!
  const result = await download(fav.id, [fav.remote])
  return favoriteEntry(fav, result.ok)
}

const readCurrent = async (): Promise<WallpaperEntry | null> =>
  parseEntry((await chrome.storage.local.get([WALLPAPER_KEY]))[WALLPAPER_KEY])

const writeCurrent = async (entry: WallpaperEntry | null, previous: WallpaperEntry | null) => {
  if (JSON.stringify(entry) === JSON.stringify(previous)) return
  if (entry) await chrome.storage.local.set({ [WALLPAPER_KEY]: entry })
  else await chrome.storage.local.remove(WALLPAPER_KEY)
}

// 把某一页显示过的记到最前面。只在后台写，几个标签页一起打开时也不会互相盖掉
const noteShown = async (shown: WallpaperEntry | null): Promise<WallpaperEntry[]> => {
  const recent = parseRecent((await chrome.storage.local.get([WALLPAPER_RECENT_KEY]))[WALLPAPER_RECENT_KEY])
  if (!shown) return recent
  const next = addRecent(recent, shown)
  if (JSON.stringify(next) !== JSON.stringify(recent)) await chrome.storage.local.set({ [WALLPAPER_RECENT_KEY]: next })
  return next
}

// shown：发消息的那一页正在显示的
const run = async (action: WallpaperAction, shown: WallpaperEntry | null) => {
  const { source, favoritesOnly } = await readConfig()
  if (action === 'shown') {
    if (source) await noteShown(shown)
    return
  }
  const state = parseState((await chrome.storage.local.get([WALLPAPER_STATE_KEY]))[WALLPAPER_STATE_KEY])
  const current = await readCurrent()
  const favorites = await readFavorites()

  if (!source) {
    // 没用在线壁纸：停掉定时器，清掉图片和最近显示过的（收藏的留着）
    await chrome.alarms.clear(WALLPAPER_ALARM)
    await writeCurrent(null, current)
    if (state.bing || state.queue.length || state.lastSource) {
      await chrome.storage.local.set({ [WALLPAPER_STATE_KEY]: { ...emptyState(), seen: state.seen } })
      await chrome.storage.local.remove(WALLPAPER_RECENT_KEY)
      await pruneCache([], favorites)
      schedulePrepare()
    }
    return
  }

  if (!(await chrome.alarms.get(WALLPAPER_ALARM))) {
    await chrome.alarms.create(WALLPAPER_ALARM, { periodInMinutes: PERIOD_MINUTES })
  }
  const recent = await noteShown(shown)
  const switched = state.lastSource !== source
  state.lastSource = source

  let next: WallpaperEntry | null = current
  if (favoritesOnly && favorites.length) {
    // 只在收藏里轮换：和聚焦一样，每打开一页换一张（存着的“现在这张”是给下一页准备的）。
    // 必应和聚焦这时都不去问，省流量
    const stillThere = !!current?.favorite && favorites.some((f) => f.id === current.id)
    if (action === 'opened' || action === 'next' || !stillThere) next = await pickFavorite(state, favorites, current)
  } else if (source === 'bing') {
    next = await fetchBing(state, action === 'refresh' && switched)
    state.queue = []
  } else {
    const allowed = await hasSpotlightPermission()
    if (!allowed) {
      // 权限被收回了：不再用聚焦的图
      state.queue = []
      next = null
    }
    // 换一张，或者现在显示的不是聚焦的图（包括刚关掉“只在收藏里轮换”）：从队里拿下一张
    const needNew =
      action === 'opened' || action === 'next' || !current || current.source !== 'spotlight' || current.favorite
    if (allowed && needNew) {
      if (!state.queue.length) await fillQueue(state)
      const head = state.queue.shift()
      if (head) next = head
    }
    if (!next || next.source !== 'spotlight') {
      // 聚焦拿不到图：先显示必应的
      const bing = await fetchBing(state, false)
      next = bing ? { ...bing, fallback: true } : null
    }
    if (allowed) await fillQueue(state)
  }

  await chrome.storage.local.set({ [WALLPAPER_STATE_KEY]: state })
  // 先写好缓存再换图，页面读到时图片已经在了
  await writeCurrent(next, current)
  await pruneCache([next, state.bing, ...state.queue, ...recent], favorites)
  // 刚打开一页时等它的入场动画播完再做成品
  schedulePrepare(action === 'opened' ? 1200 : 0)
}

let chain: Promise<void> = Promise.resolve()
export const refreshWallpaper = (action: WallpaperAction, shown: WallpaperEntry | null = null): Promise<void> => {
  chain = chain.then(() => run(action, shown)).catch(() => undefined)
  return chain
}

export const registerWallpaper = () => {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === WALLPAPER_ALARM) void refreshWallpaper('refresh')
  })
  // 背景设置变了：换来源时马上准备
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if (WALLPAPER_FAVORITES_KEY in changes) {
      // 收藏变了：在轮换收藏时，准备好的那张被取消收藏了就换掉
      void refreshWallpaper('refresh')
      return
    }
    // 窗口大小、深浅色或滑块变了：排着的几张按新的做法重做
    if (BACKDROP_RECIPE_KEY in changes) schedulePrepare(1200)
    if (!(SETTINGS_KEY in changes)) return
    const type = (value: unknown) => {
      const v = value as StoredSettings | undefined
      return `${String(v?.backgroundLight?.type)}|${String(v?.backgroundDark?.type)}|${v?.wallpaperFavoritesOnly === true}`
    }
    if (type(changes[SETTINGS_KEY].oldValue) !== type(changes[SETTINGS_KEY].newValue)) void refreshWallpaper('refresh')
  })
  chrome.permissions.onAdded.addListener(() => void refreshWallpaper('refresh'))
  chrome.permissions.onRemoved.addListener(() => void refreshWallpaper('refresh'))
  chrome.runtime.onMessage.addListener((message: unknown) => {
    const m = message as { type?: string; action?: unknown; shown?: unknown } | null
    if (m?.type !== WALLPAPER_MESSAGE) return
    const action: WallpaperAction =
      m.action === 'next' || m.action === 'opened' || m.action === 'shown' ? m.action : 'refresh'
    void refreshWallpaper(action, parseEntry(m.shown))
  })
  chrome.runtime.onStartup.addListener(() => void refreshWallpaper('refresh'))
  chrome.runtime.onInstalled.addListener(() => void refreshWallpaper('refresh'))
}
