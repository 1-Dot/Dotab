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
  // 了解这张图的网页（只留 https 链接）
  link: string
  // 必应：这张图是哪天的（YYYYMMDD）
  day: string
  // 选的是聚焦但拿不到图，暂时用必应的
  fallback: boolean
}

export const WALLPAPER_CACHE = 'dotab-wallpaper'
// Cache Storage 的键要是网址，用一个不会真的去请求的地址
export const cacheUrl = (id: string) => `https://dotab.invalid/wallpaper/${encodeURIComponent(id)}`

export const WALLPAPER_MESSAGE = 'dotab-wallpaper'
export type WallpaperAction = 'opened' | 'next' | 'refresh'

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
    link: cleanLink(v.link),
    day: str(v.day),
    fallback: v.fallback === true,
  }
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
    out.push({
      url,
      title: str(ad.title) || str(ad.iconHoverText).split('\r\n')[0],
      copyright: str(ad.copyright),
      link: cleanLink(ad.ctaUri),
    })
  }
  return out
}
