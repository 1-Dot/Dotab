// 背景图的“保色提亮”：代替原来盖一层白（深色模式盖一层深灰）的做法。
//
// 盖白会把颜色和明暗一起冲淡，壁纸大多会变成一层发灰的奶雾，深色的地方变成灰泥。
// 这里换成 Fluent 亚克力里“亮度层”的思路：保留每个像素的色相和饱和度，只把亮度
// 拉到一个统一的亮（深色模式是暗）的水平，原来的明暗起伏只留一小部分，再按渐变的浓度
// 和原图混合。这样文字背后够亮（够暗），颜色还是壁纸自己的颜色。
//
// 亮度用的是 CSS 混合模式 luminosity 的定义（0.3 R + 0.59 G + 0.11 B，sRGB），
// 色相和饱和度的保留方式也和它一样（SetLum / ClipColor）。

export interface LiftOptions {
  dark: boolean
  // 每一行的混合浓度（0–1），按行号取，长度等于图的高度
  alphaOfRow: (y: number) => number
}

// 提亮后的目标亮度，原来的明暗只留这么多
export const LIFT_TARGET = { light: 0.92, dark: 0.16 }
export const LIFT_KEEP = 0.28
// 压暗时颜色会显得比原来艳得多（同样的色相，亮度低了饱和度看着就高），深色模式把彩度收到六成
export const LIFT_CHROMA = { light: 1, dark: 0.6 }

const lumOf = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b

// 直接改 RGBA 像素（0–255），w×h
export const liftColors = (data: Uint8ClampedArray, w: number, h: number, options: LiftOptions) => {
  const n = w * h
  if (!n) return
  let sum = 0
  for (let i = 0; i < n; i++) sum += lumOf(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!)
  const mean = sum / n / 255
  const target = options.dark ? LIFT_TARGET.dark : LIFT_TARGET.light
  const chroma = options.dark ? LIFT_CHROMA.dark : LIFT_CHROMA.light
  for (let y = 0; y < h; y++) {
    const alpha = Math.min(1, Math.max(0, options.alphaOfRow(y)))
    if (alpha <= 0) continue
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
      const r0 = data[i]! / 255
      const g0 = data[i + 1]! / 255
      const b0 = data[i + 2]! / 255
      const l = lumOf(r0, g0, b0)
      const nl = Math.min(1, Math.max(0, target + (l - mean) * LIFT_KEEP))
      const d = nl - l
      let r = r0 + d
      let g = g0 + d
      let b = b0 + d
      // ClipColor：超出 0–1 的按亮度往回收，色相不变
      const mn = Math.min(r, g, b)
      const mx = Math.max(r, g, b)
      if (mn < 0) {
        const k = nl / Math.max(nl - mn, 1e-6)
        r = nl + (r - nl) * k
        g = nl + (g - nl) * k
        b = nl + (b - nl) * k
      }
      if (mx > 1) {
        const k = (1 - nl) / Math.max(mx - nl, 1e-6)
        r = nl + (r - nl) * k
        g = nl + (g - nl) * k
        b = nl + (b - nl) * k
      }
      if (chroma !== 1) {
        r = nl + (r - nl) * chroma
        g = nl + (g - nl) * chroma
        b = nl + (b - nl) * chroma
      }
      data[i] = Math.round((r0 + (r - r0) * alpha) * 255)
      data[i + 1] = Math.round((g0 + (g - g0) * alpha) * 255)
      data[i + 2] = Math.round((b0 + (b - b0) * alpha) * 255)
    }
  }
}

// 文字对比度的保底：提亮以后，内容所在的那几段（画面 30%–72% 高，两边各去掉八分之一）里九成的地方
// 和正文文字的对比度都要到 4.5:1（浅色 #333333，深色 #E8EAED）。不够就把整条渐变的浓度按同一比例加上去，
// 最多加到每一行 95%。pixels 是模糊后、提亮前缩小的图（RGBA），w×h；alphaOfT 是不加保底时某一高度的浓度
const TEXT_LUMINANCE = { light: 0.0331, dark: 0.8166 }
const CONTRAST = 4.5
const PERCENTILE = 0.1
const BANDS: Array<[number, number]> = [
  [0.3, 0.41],
  [0.41, 0.52],
  [0.52, 0.62],
  [0.62, 0.72],
]
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

export const contrastBoost = (
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  alphaOfT: (t: number) => number,
  dark: boolean,
  maxAlpha = 0.95,
) => {
  if (!w || !h) return 1
  const target = dark
    ? (TEXT_LUMINANCE.dark + 0.05) / CONTRAST - 0.05
    : CONTRAST * (TEXT_LUMINANCE.light + 0.05) - 0.05
  const ok = (m: number) => {
    const copy = new Uint8ClampedArray(pixels)
    liftColors(copy, w, h, { dark, alphaOfRow: (y) => Math.min(maxAlpha, alphaOfT(h > 1 ? y / (h - 1) : 0) * m) })
    const x0 = Math.floor(w / 8)
    const x1 = Math.ceil((w * 7) / 8)
    return BANDS.every(([a, b]) => {
      const values: number[] = []
      for (let y = Math.floor(a * h); y < Math.min(h, Math.ceil(b * h)); y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4
          values.push(
            0.2126 * toLinear(copy[i]! / 255) + 0.7152 * toLinear(copy[i + 1]! / 255) + 0.0722 * toLinear(copy[i + 2]! / 255),
          )
        }
      }
      if (!values.length) return true
      values.sort((p, q) => p - q)
      const p = dark ? 1 - PERCENTILE : PERCENTILE
      const v = values[Math.min(values.length - 1, Math.floor(p * values.length))]!
      return dark ? v <= target : v >= target
    })
  }
  if (ok(1)) return 1
  // 加到最浓还不够，就用最浓
  const most = 1 / Math.max(0.01, Math.min(...[0, 0.25, 0.5, 0.75, 1].map(alphaOfT)) / maxAlpha)
  if (!ok(most)) return most
  let lo = 1
  let hi = most
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2
    if (ok(mid)) hi = mid
    else lo = mid
  }
  return hi
}
