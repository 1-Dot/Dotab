// 网站图标从哪里来：
// - Google 的图标服务：清晰（能要 128px），但要联网，访问不了 Google 时拿不到。
// - Chrome 自己缓存的图标（扩展的 _favicon 接口）：不联网，但只有去过的网站才有，
//   没有时给一个灰色地球。
// 快捷方式先用 Google 的，拿不到再用 Chrome 缓存的；缓存里也没有（是那个地球）就显示首字母。

const runtime = () =>
  (globalThis as { chrome?: { runtime?: { id?: string; getURL(path: string): string } } }).chrome?.runtime

export const googleFavicon = (url: string, size: number): string => {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=${size}`
  } catch {
    return ''
  }
}

// 不在扩展里（开发模式）时是 null
export const chromeFavicon = (url: string, size: number): string | null => {
  const rt = runtime()
  return rt?.id ? rt.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=${size}`) : null
}

// 小图标（联想列表、稍后读）：优先用不联网的 Chrome 缓存
export const localFirstFavicon = (url: string, size: number): string => chromeFavicon(url, size) ?? googleFavicon(url, size)

// --- 认出 Chrome 的默认地球 ---
const SAMPLE = 16

const pixelsOf = (img: HTMLImageElement): Uint8ClampedArray | null => {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = SAMPLE
    canvas.height = SAMPLE
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE)
    return ctx.getImageData(0, 0, SAMPLE, SAMPLE).data
  } catch {
    return null
  }
}

const defaults = new Map<number, Promise<Uint8ClampedArray | null>>()

const defaultPixels = (size: number) => {
  let promise = defaults.get(size)
  if (!promise) {
    promise = new Promise((resolve) => {
      const src = chromeFavicon('https://dotab.invalid/', size)
      if (!src) return resolve(null)
      const img = new Image()
      img.onload = () => resolve(pixelsOf(img))
      img.onerror = () => resolve(null)
      img.src = src
    })
    defaults.set(size, promise)
  }
  return promise
}

// 这张 Chrome 缓存图标是不是“没有图标”时给的那个默认地球
export async function isDefaultChromeFavicon(img: HTMLImageElement, size: number): Promise<boolean> {
  const reference = await defaultPixels(size)
  const pixels = pixelsOf(img)
  if (!reference || !pixels || reference.length !== pixels.length) return false
  for (let i = 0; i < pixels.length; i++) if (Math.abs(pixels[i] - reference[i]) > 8) return false
  return true
}
