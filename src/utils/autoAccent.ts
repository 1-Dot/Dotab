import { contrastRatio, formatHex, oklchToRgb, rgbToOklch, type Oklch } from './color'

// “跟随背景”的强调色：从背景里挑出最显眼的那种颜色，
// 再按 OKLCH 调亮度，浅色下配白字、深色下配 #202124 深字都保证 4.5:1 以上。

const WHITE = { r: 255, g: 255, b: 255 }
const DARK_TEXT = { r: 0x20, g: 0x21, b: 0x24 }
const MIN_CONTRAST = 4.5
const HUE_BINS = 24

export interface AccentPair {
  light: string
  dark: string
}

// pixels 是 canvas 的 RGBA 数据。返回背景的主色（只看有颜色的部分），整张图几乎没颜色时返回彩度很低的灰
export function pickSeed(pixels: ArrayLike<number>): Oklch | null {
  const weight = Array.from({ length: HUE_BINS }, () => 0)
  const sumA = Array.from({ length: HUE_BINS }, () => 0)
  const sumB = Array.from({ length: HUE_BINS }, () => 0)
  const sumL = Array.from({ length: HUE_BINS }, () => 0)
  let count = 0
  let grayL = 0
  let chromaTotal = 0

  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    const color = rgbToOklch({ r: pixels[i], g: pixels[i + 1], b: pixels[i + 2] })
    count++
    grayL += color.l
    chromaTotal += color.c
    if (color.c < 0.02) continue
    // 太暗太亮的像素颜色不可靠，权重降低；彩度越高越显眼
    const w = color.c * color.c * Math.max(0, 1 - Math.abs(color.l - 0.62) * 1.6)
    if (w <= 0) continue
    const bin = Math.floor((color.h / 360) * HUE_BINS) % HUE_BINS
    const rad = (color.h * Math.PI) / 180
    weight[bin] += w
    sumA[bin] += w * color.c * Math.cos(rad)
    sumB[bin] += w * color.c * Math.sin(rad)
    sumL[bin] += w * color.l
  }
  if (count === 0) return null

  // 平均彩度很低：基本是黑白灰的图
  if (chromaTotal / count < 0.012) return { l: grayL / count, c: 0, h: 0 }

  // 相邻的色相桶合起来看，避免一种颜色正好被切在两个桶之间
  let best = -1
  let bestWeight = 0
  for (let i = 0; i < HUE_BINS; i++) {
    const w = weight[i] + 0.5 * (weight[(i + 1) % HUE_BINS] + weight[(i + HUE_BINS - 1) % HUE_BINS])
    if (w > bestWeight) {
      best = i
      bestWeight = w
    }
  }
  if (best < 0 || weight[best] === 0) return { l: grayL / count, c: 0, h: 0 }

  const a = sumA[best] / weight[best]
  const b = sumB[best] / weight[best]
  let h = (Math.atan2(b, a) * 180) / Math.PI
  if (h < 0) h += 360
  return { l: sumL[best] / weight[best], c: Math.sqrt(a * a + b * b), h }
}

// 在亮度上找第一个满足对比度的值
function fit(seed: Oklch, chroma: number, from: number, to: number, against: typeof WHITE): string {
  const step = from > to ? -0.01 : 0.01
  for (let l = from; step < 0 ? l >= to : l <= to; l += step) {
    const rgb = oklchToRgb({ l, c: chroma, h: seed.h })
    if (contrastRatio(rgb, against) >= MIN_CONTRAST) return formatHex({ ...rgb, alpha: 1 })
  }
  const rgb = oklchToRgb({ l: to, c: chroma, h: seed.h })
  return formatHex({ ...rgb, alpha: 1 })
}

export function deriveAccent(seed: Oklch): AccentPair {
  // 彩度收一点，按钮和小点不会刺眼；灰色背景给一个几乎无彩的石墨色
  const lightChroma = seed.c < 0.03 ? Math.min(seed.c, 0.01) : Math.min(Math.max(seed.c, 0.08), 0.16)
  const darkChroma = seed.c < 0.03 ? Math.min(seed.c, 0.01) : Math.min(Math.max(seed.c, 0.07), 0.13)
  return {
    light: fit(seed, lightChroma, 0.58, 0.2, WHITE),
    dark: fit(seed, darkChroma, 0.72, 0.97, DARK_TEXT),
  }
}

// 用来记住算过的结果：背景没变就不用重新取色
export function sourceKey(value: string): string {
  let hash = 0x811c9dc5
  const stride = Math.max(1, Math.floor(value.length / 4096))
  for (let i = 0; i < value.length; i += stride) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${value.length.toString(36)}-${(hash >>> 0).toString(36)}`
}
