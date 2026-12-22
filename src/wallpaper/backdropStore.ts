// 壁纸成品的存取：放在单独的 Cache Storage 里，键是“哪张图 + 什么做法”。
// 后台脚本、页面和 Worker 都用，不依赖 Vue。
import { SOFT_BOTTOM_SHARE, SOFT_PATH } from './blurPath'
import type { BackdropMeta, BackdropRecipe } from './compose'

export const BACKDROP_CACHE = 'dotab-backdrop'
const ORIGIN = 'https://dotab.invalid/backdrop/'
const META_HEADER = 'x-dotab-backdrop'

// 改了算法（同样的做法画出来不一样了）就加一，旧的成品自动不用
const VERSION = 1
// 渐进模糊的路径：改了 SOFT_PATH 或 SOFT_BOTTOM_SHARE，旧的成品也自动不用
const PATH_KEY = [SOFT_PATH.from, SOFT_PATH.to, SOFT_PATH.curve, SOFT_PATH.saturate, SOFT_BOTTOM_SHARE].join(',')

// 同一张图最多留几种做法（深浅色、两个不同大小的窗口）；不在用的图最多一共留多少份
const PER_IMAGE = 4
const MAX_TOTAL = 24

// 除了窗口大小以外的做法：大小不一样、这些一样时，可以先拉伸着顶一下
const lookKey = (r: BackdropRecipe) =>
  [VERSION, PATH_KEY, r.dark ? 'd' : 'l', r.adaptive ? 'a' : 'f', r.strength, r.blur].join('_')
const sizeKey = (r: BackdropRecipe) => [r.w, r.h, Math.round(r.ratio * 1000)].join('x')

export const recipeKey = (r: BackdropRecipe) => `${lookKey(r)}/${sizeKey(r)}`
const imagePrefix = (imageKey: string) => `${ORIGIN}${encodeURIComponent(imageKey)}/`
export const backdropUrl = (imageKey: string, r: BackdropRecipe) =>
  imagePrefix(imageKey) + recipeKey(r).split('/').map(encodeURIComponent).join('/')

export interface StoredBackdrop {
  blob: Blob
  meta: BackdropMeta
}

const open = async () => (typeof caches === 'undefined' ? null : caches.open(BACKDROP_CACHE))

const parseMeta = (raw: string | null): BackdropMeta => {
  try {
    const v = JSON.parse(raw ?? '') as Partial<BackdropMeta> | null
    const ring = Array.isArray(v?.ring) && v.ring.every((n) => typeof n === 'number') ? v.ring : null
    const a = v?.accent
    const accent = a && typeof a.light === 'string' && typeof a.dark === 'string' ? { light: a.light, dark: a.dark } : null
    return { ring, accent }
  } catch {
    return { ring: null, accent: null }
  }
}

const read = async (response: Response | undefined): Promise<StoredBackdrop | null> =>
  response ? { blob: await response.blob(), meta: parseMeta(response.headers.get(META_HEADER)) } : null

// 正好是这张图、这个做法的成品
export const findBackdrop = async (imageKey: string, recipe: BackdropRecipe): Promise<StoredBackdrop | null> => {
  try {
    return await read(await (await open())?.match(backdropUrl(imageKey, recipe)))
  } catch {
    return null
  }
}

export const hasBackdrop = async (imageKey: string, recipe: BackdropRecipe): Promise<boolean> => {
  try {
    return !!(await (await open())?.match(backdropUrl(imageKey, recipe)))
  } catch {
    return false
  }
}

// 同一张图、同样的做法，只是窗口大小不一样的成品，挑宽高比最接近的
export const findSimilarBackdrop = async (imageKey: string, recipe: BackdropRecipe): Promise<StoredBackdrop | null> => {
  try {
    const cache = await open()
    if (!cache) return null
    const prefix = `${imagePrefix(imageKey)}${encodeURIComponent(lookKey(recipe))}/`
    const aspect = recipe.w / recipe.h
    let best: { url: string; off: number } | null = null
    for (const { url } of await cache.keys()) {
      if (!url.startsWith(prefix)) continue
      const [w, h] = decodeURIComponent(url.slice(prefix.length)).split('x').map(Number)
      if (!w || !h) continue
      // 先看宽高比，再看大小
      const off = Math.abs(Math.log(w / h / aspect)) * 4 + Math.abs(Math.log(w / recipe.w))
      if (!best || off < best.off) best = { url, off }
    }
    return best ? await read(await cache.match(best.url)) : null
  } catch {
    return null
  }
}

// 存之前编码。质量 1 的 WebP 是无损的，拿出来和做好时逐个像素一样；模糊过的图很平滑，1080p 只有几百 KB。
// 很大的图（4K 以上）无损编码要好几秒，用质量 1 的 JPEG，最多差几级，眼睛看不出
const LOSSLESS_PIXELS = 5_000_000
export const encodeBackdrop = (canvas: OffscreenCanvas) =>
  canvas.convertToBlob({ type: canvas.width * canvas.height > LOSSLESS_PIXELS ? 'image/jpeg' : 'image/webp', quality: 1 })

export const saveBackdrop = async (imageKey: string, recipe: BackdropRecipe, blob: Blob, meta: BackdropMeta) => {
  try {
    const cache = await open()
    await cache?.put(
      backdropUrl(imageKey, recipe),
      new Response(blob, { headers: { 'Content-Type': blob.type, [META_HEADER]: JSON.stringify(meta) } }),
    )
  } catch {
    // 存不下就下次再现做
  }
}

// 清掉用不上的。pinned 里的图（正在用的、排着队的）只按每张图的份数清；别的留最近的一些。
// drop 为真的图整张不要
export const pruneBackdrops = async (pinned: string[], drop: (imageKey: string) => boolean = () => false) => {
  try {
    const cache = await open()
    if (!cache) return
    const keep = new Set(pinned)
    const perImage = new Map<string, number>()
    let others = 0
    // 新存的排在后面，从新往旧看
    for (const request of [...(await cache.keys())].reverse()) {
      if (!request.url.startsWith(ORIGIN)) continue
      const imageKey = decodeURIComponent(request.url.slice(ORIGIN.length).split('/')[0]!)
      const n = (perImage.get(imageKey) ?? 0) + 1
      perImage.set(imageKey, n)
      const pin = keep.has(imageKey)
      if (!pin && !drop(imageKey)) others++
      if (n > PER_IMAGE || (!pin && (drop(imageKey) || others > MAX_TOTAL))) await cache.delete(request)
    }
  } catch {
    // 下次再清
  }
}

// 在线壁纸的图用这个 key
export const wallpaperImageKey = (id: string) => `wallpaper:${id}`
export const isWallpaperImageKey = (key: string) => key.startsWith('wallpaper:')

// --- 页面告诉后台：现在的窗口、深浅色和滑块是什么样，后台照着提前做 ---
export const parseRecipe = (raw: unknown): BackdropRecipe | null => {
  if (!raw || typeof raw !== 'object') return null
  const v = raw as Record<string, unknown>
  const num = (x: unknown, min: number, max: number) =>
    typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max ? x : null
  const w = num(v.w, 1, 16384)
  const h = num(v.h, 1, 16384)
  const ratio = num(v.ratio, 0.1, 2)
  const strength = num(v.strength, 0, 150)
  const blur = num(v.blur, 0, 128)
  if (w === null || h === null || ratio === null || strength === null || blur === null) return null
  const a = v.avatar
  const avatar: [number, number] | null =
    Array.isArray(a) && num(a[0], -16384, 16384) !== null && num(a[1], -16384, 16384) !== null
      ? [a[0] as number, a[1] as number]
      : null
  return { w, h, ratio, dark: v.dark === true, adaptive: v.adaptive === true, strength, blur, avatar }
}
