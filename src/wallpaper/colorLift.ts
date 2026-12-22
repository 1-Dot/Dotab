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
  // 整张图的平均亮度（0–255）。只提亮其中一条时要给整张的；不给就按这份像素算
  mean?: number
}

// 提亮后的目标亮度，原来的明暗只留这么多
export const LIFT_TARGET = { light: 0.92, dark: 0.16 }
export const LIFT_KEEP = 0.28
// 压暗时颜色会显得比原来艳得多（同样的色相，亮度低了饱和度看着就高），深色模式把彩度收到六成
export const LIFT_CHROMA = { light: 1, dark: 0.6 }

// 平均亮度（0–255）
export const meanLuminance = (data: Uint8ClampedArray, n = data.length / 4) => {
  let r = 0
  let g = 0
  let b = 0
  for (let i = 0, end = n * 4; i < end; i += 4) {
    r += data[i]!
    g += data[i + 1]!
    b += data[i + 2]!
  }
  return n ? (0.3 * r + 0.59 * g + 0.11 * b) / n : 0
}

// 直接改 RGBA 像素（0–255），w×h。
//
// 按定义是三步：把亮度从 l 换成 nl（三个通道一起加 nl - l），超出范围的往 nl 收（ClipColor），深色模式再收一次彩度，
// 最后按 alpha 和原来的颜色混合。三步都是“以亮度为中心缩放”，合起来就是一个倍数 s：
// 新颜色 = nl + (原颜色 - l) × s，每个像素只要算一次倍数，三个通道各一次乘加。
export const liftColors = (data: Uint8ClampedArray, w: number, h: number, options: LiftOptions) => {
  const n = w * h
  if (!n) return
  const mean = options.mean ?? meanLuminance(data, n)
  const target = (options.dark ? LIFT_TARGET.dark : LIFT_TARGET.light) * 255
  const chroma = options.dark ? LIFT_CHROMA.dark : LIFT_CHROMA.light
  const base = target - mean * LIFT_KEEP
  for (let y = 0; y < h; y++) {
    const alpha = Math.min(1, Math.max(0, options.alphaOfRow(y)))
    if (alpha <= 0) continue
    const rest = 1 - alpha
    for (let i = y * w * 4, end = i + w * 4; i < end; i += 4) {
      const r = data[i]!
      const g = data[i + 1]!
      const b = data[i + 2]!
      const l = 0.3 * r + 0.59 * g + 0.11 * b
      let nl = base + l * LIFT_KEEP
      if (nl < 0) nl = 0
      else if (nl > 255) nl = 255
      let min = r < g ? r : g
      if (b < min) min = b
      let max = r > g ? r : g
      if (b > max) max = b
      let s = chroma
      // 最暗的通道会低于 0，或最亮的会高于 255：按亮度往回收，色相不变
      if (nl + min - l < 0) s *= nl / Math.max(l - min, 0.000255)
      if (nl + max - l > 255) s *= (255 - nl) / Math.max(max - l, 0.000255)
      const k = rest + alpha * s
      const add = alpha * (nl - s * l) + 0.5
      data[i] = Math.floor(r * k + add)
      data[i + 1] = Math.floor(g * k + add)
      data[i + 2] = Math.floor(b * k + add)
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
const LINEAR = Float64Array.from({ length: 256 }, (_, i) => toLinear(i / 255))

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
  const x0 = Math.floor(w / 8)
  const x1 = Math.ceil((w * 7) / 8)
  const mean = meanLuminance(pixels, w * h)
  const ok = (m: number) => {
    const copy = new Uint8ClampedArray(pixels)
    liftColors(copy, w, h, { dark, mean, alphaOfRow: (y) => Math.min(maxAlpha, alphaOfT(h > 1 ? y / (h - 1) : 0) * m) })
    return BANDS.every(([a, b]) => {
      const top = Math.floor(a * h)
      const bottom = Math.min(h, Math.ceil(b * h))
      const n = Math.max(0, bottom - top) * (x1 - x0)
      if (!n) return true
      // 第 p 百分位达不达标，数一数有多少格不达标就知道，不用排序
      const rank = Math.min(n - 1, Math.floor((dark ? 1 - PERCENTILE : PERCENTILE) * n))
      let count = 0
      for (let y = top; y < bottom; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4
          const v = 0.2126 * LINEAR[copy[i]!]! + 0.7152 * LINEAR[copy[i + 1]!]! + 0.0722 * LINEAR[copy[i + 2]!]!
          if (dark ? v <= target : v < target) count++
        }
      }
      return dark ? count > rank : count <= rank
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
