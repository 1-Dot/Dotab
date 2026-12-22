// 在线壁纸（必应每日壁纸、Windows 聚焦）的数据格式和解析。不依赖 Vue，后台脚本和新标签页都用。
//
// 图片本身存在 Cache Storage 里（后台下载、缩到屏幕大小），不放进 chrome.storage：
// chrome.storage 每次写入都会把整个值广播给所有开着的新标签页，几 MB 的图片会拖慢它们。
// chrome.storage 里只放一条很小的“现在显示哪张”，新标签页启动时和设置一起读出来。

export type WallpaperSource = 'bing' | 'spotlight'

export const isWallpaperSource = (value: unknown): value is WallpaperSource =>
  value === 'bing' || value === 'spotlight'

export interface WallpaperEntry {
  source: WallpaperSource
  // 图片的唯一标识（必应是图片地址，聚焦是图片地址）
  id: string
  // 缓存里有这张图时为真；没有时 remote 是原图地址，直接用网址显示
  cached: boolean
  remote: string
  title: string
  copyright: string
  // 拍的是哪里。聚焦的接口单独给；必应的写在 copyright 里，显示时再拆（见 creditOf）
  location: string
  // 了解这张图的网页（只留 https 链接）
  link: string
  // 必应：这张图是哪天的（YYYYMMDD）
  day: string
  // 选的是聚焦但拿不到图，暂时用必应的
  fallback: boolean
  // 打开了“只在收藏里轮换”，这张是从收藏里挑的
  favorite: boolean
}

export const WALLPAPER_CACHE = 'dotab-wallpaper'
// Cache Storage 的键要是网址，用一个不会真的去请求的地址
export const cacheUrl = (id: string) => `https://dotab.invalid/wallpaper/${encodeURIComponent(id)}`

export const WALLPAPER_MESSAGE = 'dotab-wallpaper'
// opened：开了一页，给下一页准备新的；next：换一张；refresh：看看要不要换；
// shown：没有要换的，只告诉后台这一页显示了哪张
export type WallpaperAction = 'opened' | 'next' | 'refresh' | 'shown'

// 聚焦要的网站权限：接口和图片所在的地址。打开聚焦时才要
export const SPOTLIGHT_API = 'https://fd.api.iris.microsoft.com/v4/api/selection'
// 接口本身：有它才能用聚焦
export const SPOTLIGHT_API_ORIGIN = 'https://fd.api.iris.microsoft.com/*'
// 图片所在的地址。现在的图大多在 res.public.onecdn.static.microsoft 上。
// 没有图片地址的权限时后台下载不了，页面只能直接用网址显示（不进缓存）
export const SPOTLIGHT_IMAGE_ORIGINS = [
  'https://res.public.onecdn.static.microsoft/*',
  'https://img-s-msn-com.akamaized.net/*',
  'https://img-s.msn.cn/*',
]
export const SPOTLIGHT_ORIGINS = [SPOTLIGHT_API_ORIGIN, ...SPOTLIGHT_IMAGE_ORIGINS]

const str = (value: unknown) => (typeof value === 'string' ? value : '')

// 只留 https 链接；聚焦的链接常带 microsoft-edge: 前缀，去掉
export const cleanLink = (value: unknown): string => {
  let raw = str(value).trim()
  if (/^microsoft-edge:/i.test(raw)) raw = raw.replace(/^microsoft-edge:/i, '')
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' ? url.href : ''
  } catch {
    return ''
  }
}

export const parseEntry = (raw: unknown): WallpaperEntry | null => {
  if (!raw || typeof raw !== 'object') return null
  const v = raw as Record<string, unknown>
  if (!isWallpaperSource(v.source) || !str(v.id)) return null
  const remote = str(v.remote)
  if (!v.cached && !/^https:\/\//.test(remote)) return null
  return {
    source: v.source,
    id: str(v.id),
    cached: v.cached === true,
    remote,
    title: str(v.title),
    copyright: str(v.copyright),
    location: str(v.location),
    link: cleanLink(v.link),
    day: str(v.day),
    fallback: v.fallback === true,
    favorite: v.favorite === true,
  }
}

// --- 最近显示过的 ---
// 真的在某一页上显示过的才算（后台给下一页准备的不算），新的在前。第一张是现在这张，后面是能往回翻的。
// 这里只有地址和出处，图片在 Cache Storage 里，掉出这个列表的由后台清掉
export const RECENT_BACK = 10
const RECENT_MAX = RECENT_BACK + 1

export const parseRecent = (raw: unknown): WallpaperEntry[] => {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  return raw
    .map(parseEntry)
    .filter((e): e is WallpaperEntry => !!e && !seen.has(e.id) && !!seen.add(e.id))
    .slice(0, RECENT_MAX)
}

// 又显示了一次的挪到最前面，不重复占位置
export const addRecent = (list: WallpaperEntry[], entry: WallpaperEntry): WallpaperEntry[] =>
  [entry, ...list.filter((e) => e.id !== entry.id)].slice(0, RECENT_MAX)

// --- 角落里显示的地点和出处 ---
// 必应的 copyright 是“地点 (© 摄影师/图库)”，括号可能是全角的；聚焦的是“© 摄影师 / 图库”，地点单独给
export interface WallpaperCredit {
  // 地点；拿不到时用标题
  place: string
  // 标题（和地点一样时不重复）
  title: string
  // “© 摄影师/图库”
  credit: string
}

const BING_CREDIT = /^(.*?)\s*[（(]\s*(©[^）)]*)[）)]\s*$/

export const creditOf = (entry: Pick<WallpaperEntry, 'title' | 'copyright' | 'location'>): WallpaperCredit => {
  let place = entry.location.trim()
  let credit = entry.copyright.trim()
  const split = BING_CREDIT.exec(credit)
  if (split) {
    if (!place) place = split[1].trim()
    credit = split[2].trim()
  } else if (credit && !credit.startsWith('©')) {
    // 整句都不像出处（没有 ©）：当地点用
    if (!place) place = credit
    credit = ''
  }
  const title = entry.title.trim()
  if (!place) return { place: title, title: '', credit }
  return { place, title: title === place ? '' : title, credit }
}

// --- 地区 ---
// 浏览器语言没写地区时补一个常见的，必应和聚焦都按地区给图
const REGION_FOR: Record<string, string> = {
  zh: 'CN',
  en: 'US',
  ja: 'JP',
  ko: 'KR',
  de: 'DE',
  fr: 'FR',
  es: 'ES',
  it: 'IT',
  pt: 'BR',
  ru: 'RU',
}

export const marketOf = (language: string | undefined): string => {
  const parts = (language || 'en-US').replace('_', '-').split('-')
  const lang = parts[0].toLowerCase()
  if (lang === 'zh' && parts.some((p) => /^hant$/i.test(p))) return 'zh-TW'
  const region = parts.slice(1).find((p) => /^[a-z]{2}$/i.test(p))?.toUpperCase() ?? REGION_FOR[lang] ?? 'US'
  return `${lang}-${region}`
}

// --- 必应 ---
export const BING_ORIGIN = 'https://www.bing.com'
export const bingApiUrl = (market: string) =>
  `${BING_ORIGIN}/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=${encodeURIComponent(market)}`

export interface BingImage {
  day: string
  // 先试 4K，没有再用 1080p
  urls: string[]
  title: string
  copyright: string
  link: string
}

const absoluteBing = (path: string) => (path.startsWith('http') ? path : BING_ORIGIN + path)

export const parseBing = (raw: unknown): BingImage | null => {
  const image = (raw as { images?: unknown[] } | null)?.images?.[0] as Record<string, unknown> | undefined
  if (!image) return null
  const base = str(image.urlbase)
  const url = str(image.url)
  const urls: string[] = []
  if (base) urls.push(absoluteBing(`${base}_UHD.jpg`))
  if (url) urls.push(absoluteBing(url))
  if (!urls.length || !urls.every((u) => u.startsWith(BING_ORIGIN + '/'))) return null
  return {
    day: str(image.startdate) || str(image.fullstartdate).slice(0, 8),
    urls,
    title: str(image.title),
    copyright: str(image.copyright),
    link: cleanLink(image.copyrightlink),
  }
}

// --- Windows 聚焦（没有公开文档的接口，格式可能会变，解析尽量宽松）---
export const spotlightApiUrl = (market: string) => {
  const country = market.split('-')[1] ?? 'US'
  return `${SPOTLIGHT_API}?placement=88000820&bcnt=4&country=${encodeURIComponent(country)}&locale=${encodeURIComponent(market)}&fmt=json`
}

export interface SpotlightImage {
  url: string
  title: string
  copyright: string
  location: string
  link: string
}

const asObject = (value: unknown): Record<string, unknown> | null => {
  if (typeof value === 'string') {
    try {
      return asObject(JSON.parse(value))
    } catch {
      return null
    }
  }
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

const isImageUrl = (value: string) => /^https:\/\/[^\s]+$/.test(value)

export const parseSpotlight = (raw: unknown): SpotlightImage[] => {
  const items = (asObject(raw)?.batchrsp as { items?: unknown[] } | undefined)?.items
  if (!Array.isArray(items)) return []
  const out: SpotlightImage[] = []
  for (const wrapper of items) {
    const item = asObject((wrapper as { item?: unknown } | null)?.item)
    const ad = asObject(item?.ad)
    if (!ad) continue
    const landscape = asObject(ad.landscapeImage)
    const url = str(landscape?.asset)
    if (!isImageUrl(url)) continue
    // 悬停文字是“地点\r\n© 摄影师\r\n右键了解更多”这样几行，第一行是地点
    const hover = str(ad.iconHoverText)
      .split(/\r?\n/)
      .map((line) => line.trim())
    const location = hover[0] && !hover[0].startsWith('©') ? hover[0] : ''
    out.push({
      url,
      title: str(ad.title) || location,
      copyright: str(ad.copyright),
      location,
      link: cleanLink(ad.ctaUri),
    })
  }
  return out
}

// --- 收藏 ---
// 只存地址和出处（很小），放 chrome.storage.local，只在这台电脑上；图片还在 Cache Storage 里，后台清缓存时不删收藏的
export interface FavoriteWallpaper {
  source: WallpaperSource
  id: string
  // 原图地址（https），缓存没了时用它重新下载或直接显示
  remote: string
  title: string
  copyright: string
  location: string
  link: string
  addedAt: number
}

export const FAVORITES_MAX = 60

// 预置的两张聚焦壁纸（Wylie Bay、White Sands）。
// 没有接口给的出处，地点按图片文件名写，出处只知道是 Shutterstock
const SPOTLIGHT_CDN = 'https://res.public.onecdn.static.microsoft/creativeservice/'
export const PRESET_FAVORITES: FavoriteWallpaper[] = (
  [
    {
      source: 'spotlight',
      id: `${SPOTLIGHT_CDN}f0e2db22-54a7-9d08-7296-c8932524b9f3_desktop-b022_ds_wyliebayaustralia_shutterstock_offset_2330508429_3840x2160.jpg`,
      title: '',
      copyright: '© Offset / Shutterstock',
      location: 'Wylie Bay, Australia',
      link: '',
      addedAt: 0,
      remote: '',
    },
    {
      source: 'spotlight',
      id: `${SPOTLIGHT_CDN}0cd8a59f-b820-c8cc-28a6-36c19db199bb_desktop-b023_ds_whitesandsnm_shutterstock_529281184_3840x2160.jpg`,
      title: '',
      copyright: '© Shutterstock',
      location: 'White Sands, New Mexico',
      link: '',
      addedAt: 0,
      remote: '',
    },
  ] satisfies FavoriteWallpaper[]
).map((f) => ({ ...f, remote: f.id }))

const parseFavorite = (raw: unknown): FavoriteWallpaper | null => {
  if (!raw || typeof raw !== 'object') return null
  const v = raw as Record<string, unknown>
  const remote = str(v.remote)
  if (!isWallpaperSource(v.source) || !str(v.id) || !/^https:\/\/\S+$/.test(remote)) return null
  return {
    source: v.source,
    id: str(v.id),
    remote,
    title: str(v.title),
    copyright: str(v.copyright),
    location: str(v.location),
    link: cleanLink(v.link),
    addedAt: typeof v.addedAt === 'number' && Number.isFinite(v.addedAt) ? v.addedAt : 0,
  }
}

// 还没存过收藏（键不存在）时是预置的两张；存过空列表就是真的没有
export const parseFavorites = (raw: unknown): FavoriteWallpaper[] => {
  if (raw === undefined || raw === null) return PRESET_FAVORITES.map((f) => ({ ...f }))
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: FavoriteWallpaper[] = []
  for (const item of raw) {
    const fav = parseFavorite(item)
    if (!fav || seen.has(fav.id)) continue
    seen.add(fav.id)
    out.push(fav)
  }
  return out.slice(0, FAVORITES_MAX)
}

export const toFavorite = (entry: WallpaperEntry, now = Date.now()): FavoriteWallpaper | null => {
  // 缓存里的图也要有原图地址：没有就没法在别的时候重新拿
  const remote = /^https:\/\/\S+$/.test(entry.remote)
    ? entry.remote
    : /^https:\/\/\S+$/.test(entry.id)
      ? entry.id
      : ''
  if (!remote) return null
  return {
    source: entry.source,
    id: entry.id,
    remote,
    title: entry.title,
    copyright: entry.copyright,
    location: entry.location,
    link: entry.link,
    addedAt: now,
  }
}

export const favoriteEntry = (fav: FavoriteWallpaper, cached: boolean): WallpaperEntry => ({
  source: fav.source,
  id: fav.id,
  cached,
  remote: fav.remote,
  title: fav.title,
  copyright: fav.copyright,
  location: fav.location,
  link: fav.link,
  day: '',
  fallback: false,
  favorite: true,
})
