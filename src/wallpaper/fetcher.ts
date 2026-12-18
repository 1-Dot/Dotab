// 后台脚本里的在线壁纸：必应每天一张，Windows 聚焦每打开一个新标签页换一张。
// 背景选了在线壁纸才工作。图片下载后缩到屏幕大小放进 Cache Storage，
// 新标签页打开时直接从缓存拿，不用等网络。
import {
  WALLPAPER_CACHE,
  WALLPAPER_MESSAGE,
  SPOTLIGHT_API_ORIGIN,
  bingApiUrl,
  cacheUrl,
  isWallpaperSource,
  marketOf,
  parseBing,
  parseEntry,
  parseSpotlight,
  spotlightApiUrl,
  type WallpaperAction,
  type WallpaperEntry,
  type WallpaperSource,
} from '../model/wallpaper'
import { SCREEN_KEY, SETTINGS_KEY, WALLPAPER_KEY, WALLPAPER_STATE_KEY } from '../data/storageKeys'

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
}

const emptyState = (): State => ({
  lastSource: null,
  bing: null,
  bingCheckedAt: 0,
  queue: [],
  seen: [],
  spotlightFailedAt: 0,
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
  }
}

// 背景选的是哪个在线来源（浅色深色用的是同一个）；没选在线壁纸时是 null
const readSource = async (): Promise<WallpaperSource | null> => {
  const stored = await chrome.storage.local.get([SETTINGS_KEY])
  const settings = stored[SETTINGS_KEY] as { backgroundLight?: { type?: unknown }; backgroundDark?: { type?: unknown } } | undefined
  const light = settings?.backgroundLight?.type
  const dark = settings?.backgroundDark?.type
  if (isWallpaperSource(light)) return light
  if (isWallpaperSource(dark)) return dark
  return null
}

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

// 只留还用得上的图片
const pruneCache = async (keep: (WallpaperEntry | null)[]) => {
  try {
    const wanted = new Set(keep.filter((e): e is WallpaperEntry => !!e?.cached).map((e) => cacheUrl(e.id)))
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
      link: image.link,
      day: image.day,
      fallback: false,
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
        link: img.link,
        day: '',
        fallback: false,
      })
      state.seen = [...state.seen.filter((u) => u !== img.url), img.url].slice(-SEEN_MAX)
    }
    state.spotlightFailedAt = 0
  } catch {
    state.spotlightFailedAt = Date.now()
  }
}

const readCurrent = async (): Promise<WallpaperEntry | null> =>
  parseEntry((await chrome.storage.local.get([WALLPAPER_KEY]))[WALLPAPER_KEY])

const writeCurrent = async (entry: WallpaperEntry | null, previous: WallpaperEntry | null) => {
  if (JSON.stringify(entry) === JSON.stringify(previous)) return
  if (entry) await chrome.storage.local.set({ [WALLPAPER_KEY]: entry })
  else await chrome.storage.local.remove(WALLPAPER_KEY)
}

const run = async (action: WallpaperAction) => {
  const source = await readSource()
  const state = parseState((await chrome.storage.local.get([WALLPAPER_STATE_KEY]))[WALLPAPER_STATE_KEY])
  const current = await readCurrent()

  if (!source) {
    // 没用在线壁纸：停掉定时器，清掉图片
    await chrome.alarms.clear(WALLPAPER_ALARM)
    await writeCurrent(null, current)
    if (state.bing || state.queue.length || state.lastSource) {
      await chrome.storage.local.set({ [WALLPAPER_STATE_KEY]: { ...emptyState(), seen: state.seen } })
      await pruneCache([])
    }
    return
  }

  if (!(await chrome.alarms.get(WALLPAPER_ALARM))) {
    await chrome.alarms.create(WALLPAPER_ALARM, { periodInMinutes: PERIOD_MINUTES })
  }
  const switched = state.lastSource !== source
  state.lastSource = source

  let next: WallpaperEntry | null = current
  if (source === 'bing') {
    next = await fetchBing(state, action === 'refresh' && switched)
    state.queue = []
  } else {
    const allowed = await hasSpotlightPermission()
    if (!allowed) {
      // 权限被收回了：不再用聚焦的图
      state.queue = []
      next = null
    }
    // 换一张，或者现在显示的不是聚焦的图：从队里拿下一张
    const needNew = action === 'opened' || action === 'next' || !current || current.source !== 'spotlight'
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
  await pruneCache([next, state.bing, ...state.queue])
}

let chain: Promise<void> = Promise.resolve()
export const refreshWallpaper = (action: WallpaperAction): Promise<void> => {
  chain = chain.then(() => run(action)).catch(() => undefined)
  return chain
}

export const registerWallpaper = () => {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === WALLPAPER_ALARM) void refreshWallpaper('refresh')
  })
  // 背景设置变了：换来源时马上准备
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(SETTINGS_KEY in changes)) return
    const type = (value: unknown) => {
      const v = value as { backgroundLight?: { type?: unknown }; backgroundDark?: { type?: unknown } } | undefined
      return `${String(v?.backgroundLight?.type)}|${String(v?.backgroundDark?.type)}`
    }
    if (type(changes[SETTINGS_KEY].oldValue) !== type(changes[SETTINGS_KEY].newValue)) void refreshWallpaper('refresh')
  })
  chrome.permissions.onAdded.addListener(() => void refreshWallpaper('refresh'))
  chrome.permissions.onRemoved.addListener(() => void refreshWallpaper('refresh'))
  chrome.runtime.onMessage.addListener((message: unknown) => {
    const m = message as { type?: string; action?: unknown } | null
    if (m?.type !== WALLPAPER_MESSAGE) return
    const action: WallpaperAction = m.action === 'next' || m.action === 'opened' ? m.action : 'refresh'
    void refreshWallpaper(action)
  })
  chrome.runtime.onStartup.addListener(() => void refreshWallpaper('refresh'))
  chrome.runtime.onInstalled.addListener(() => void refreshWallpaper('refresh'))
}
