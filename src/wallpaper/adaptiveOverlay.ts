// 背景图叠加层的浓淡：按图片明暗自动调整。
//
// 原设计稿的渐变（上 85% → 下 50%）是“最浓”的样子，也是花哨、颜色很艳的图上的默认效果
// （你给的 Figma 改前改后：一张很花的 3D 插画，盖上的正好就是原稿的 85% → 50%）。
// 自动模式下把画面从上到下分成几段，每段看盖多少才够：
// - 亮度：这一段里九成的地方和正文文字的对比度都要到 4.5:1（WCAG AA）；
// - 花：这一段小范围里明暗起伏（花纹、斑点）的程度，盖上以后要压到一定程度以内；
// - 艳：这一段里颜色最艳的那一成，盖上以后要褪到接近淡彩，不抢文字和图标。
// 最需要盖的那一段决定整体浓度：整条渐变按同一个比例变淡（不低于原稿的一半），
// 保持原稿上浓下淡的形状，整页是一层均匀的底，不会这里浓那里淡。
// 最后整体乘上设置里的“底色浓度”（100% 是上面算出的结果）。

export interface OverlayOptions {
  dark: boolean
  // 按图片明暗自动调整；关掉就直接用原稿的浓淡
  adaptive: boolean
  // 底色浓度，1 = 100%
  strength: number
}

export interface OverlayStop {
  offset: number // 0 = 最上面，1 = 最下面
  color: readonly [number, number, number]
  alpha: number
}

export const OVERLAY_STOP_COUNT = 5
const MAX_ALPHA = 0.95

// 原设计稿：从上到下不透明度 85% → 50%，颜色 #F7F7F7 → #FFFFFF；深色模式同样的浓淡，
// 颜色和浅色对称：上端稍微不那么极端 #25262A，下端是深色页面底色 #202124
export const designAlpha = (t: number) => 0.85 + (0.5 - 0.85) * t
const LIGHT_TOP = [247, 247, 247] as const
const LIGHT_BOTTOM = [255, 255, 255] as const
const DARK_TOP = [37, 38, 42] as const
const DARK_BOTTOM = [32, 33, 36] as const
const lerp = (from: readonly number[], to: readonly number[], t: number) =>
  [0, 1, 2].map((i) => Math.round(from[i]! + (to[i]! - from[i]!) * t)) as unknown as readonly [number, number, number]
const overlayColor = (t: number, dark: boolean): readonly [number, number, number] =>
  dark ? lerp(DARK_TOP, DARK_BOTTOM, t) : lerp(LIGHT_TOP, LIGHT_BOTTOM, t)

// 正文文字颜色的相对亮度：浅色 #333333，深色 #E8EAED
const TEXT_LUMINANCE = { light: 0.0331, dark: 0.8166 }
const TARGET_CONTRAST = 4.5
const PERCENTILE = 0.1 // 一段里最差的那一成不算（零星的小点影响不大）
const MAX_BUSY = 0.025 // 盖上以后，这一段小范围的明暗起伏（均方根，0–1）最多剩这么多
const CHROMA_PERCENTILE = 0.9 // 看颜色最艳的那一成
const MAX_CHROMA = 0.18 // 盖上以后，这些地方的彩度（最大和最小通道之差，0–1）最多剩这么多
const FLOOR = 0.5 // 至少保留原稿浓度的这么多

const linear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const LINEAR = Array.from({ length: 256 }, (_, i) => linear(i))
export const relativeLuminance = (r: number, g: number, b: number) =>
  0.2126 * LINEAR[Math.round(r)]! + 0.7152 * LINEAR[Math.round(g)]! + 0.0722 * LINEAR[Math.round(b)]!

// 和正文文字对比度达标的底色亮度：浅色模式要不低于它，深色模式要不高于它
const targetLuminance = (dark: boolean) =>
  dark
    ? (TEXT_LUMINANCE.dark + 0.05) / TARGET_CONTRAST - 0.05
    : TARGET_CONTRAST * (TEXT_LUMINANCE.light + 0.05) - 0.05

// 一段像素（RGB）在盖上 alpha 的颜色后，亮度的第 p 百分位达不达标（深色模式看 1-p，即偏亮的那头）。
// 数一数有多少格不达标就知道，不用算出每一格再排序
const bandPasses = (px: number[], color: readonly number[], alpha: number, target: number, dark: boolean) => {
  const n = px.length / 3
  const rank = Math.min(n - 1, Math.floor((dark ? 1 - PERCENTILE : PERCENTILE) * n))
  const rest = 1 - alpha
  const r = alpha * color[0]!
  const g = alpha * color[1]!
  const b = alpha * color[2]!
  let count = 0
  for (let i = 0; i < px.length; i += 3) {
    const l = relativeLuminance(r + rest * px[i]!, g + rest * px[i + 1]!, b + rest * px[i + 2]!)
    if (dark ? l <= target : l < target) count++
  }
  return dark ? count > rank : count <= rank
}

// 明暗起伏：每一格的灰度（sRGB，0–1）减去周围 5×5 格的平均，只看小范围里的花纹和斑点，
// 大片的明暗过渡（天和地、阴影和亮面）不算花，不妨碍看字
const residualMap = (pixels: Uint8ClampedArray, w: number, h: number) => {
  const gray = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    gray[i] = (0.2126 * pixels[i * 4]! + 0.7152 * pixels[i * 4 + 1]! + 0.0722 * pixels[i * 4 + 2]!) / 255
  }
  const out = new Float32Array(w * h)
  const r = 2
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0
      for (let dy = -r; dy <= r; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy))
        for (let dx = -r; dx <= r; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x + dx))
          sum += gray[yy * w + xx]!
        }
      }
      const d = gray[y * w + x]! - sum / ((2 * r + 1) * (2 * r + 1))
      out[y * w + x] = d * d
    }
  }
  return out
}

// 一段像素里颜色偏艳的那头的彩度（最大和最小通道之差，0–1）
const bandChroma = (px: number[]) => {
  const values: number[] = []
  for (let i = 0; i < px.length; i += 3) {
    values.push((Math.max(px[i]!, px[i + 1]!, px[i + 2]!) - Math.min(px[i]!, px[i + 1]!, px[i + 2]!)) / 255)
  }
  values.sort((a, b) => a - b)
  return values[Math.min(values.length - 1, Math.floor(CHROMA_PERCENTILE * values.length))] ?? 0
}

// 让这一段达标最少要盖多少（不超过 cap）
const neededAlpha = (px: number[], busy: number, color: readonly number[], cap: number, dark: boolean) => {
  if (!px.length) return 0
  const target = targetLuminance(dark)
  const ok = (a: number) => bandPasses(px, color, a, target, dark)
  let lumAlpha = cap
  if (ok(0)) lumAlpha = 0
  else if (ok(cap)) {
    let lo = 0
    let hi = cap
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2
      if (ok(mid)) hi = mid
      else lo = mid
    }
    lumAlpha = hi
  }
  const busyAlpha = busy > MAX_BUSY ? 1 - MAX_BUSY / busy : 0
  // 叠加层是灰白（深色模式是深灰），盖上 a 以后彩度剩 (1 - a)
  const chroma = bandChroma(px)
  const chromaAlpha = chroma > MAX_CHROMA ? 1 - MAX_CHROMA / chroma : 0
  return Math.min(cap, Math.max(lumAlpha, busyAlpha, chromaAlpha))
}

// 算渐变的几个色标。pixels 是整页模糊后缩小的图（RGBA），w×h
export const planOverlay = (
  pixels: Uint8ClampedArray | null,
  w: number,
  h: number,
  options: OverlayOptions,
): OverlayStop[] => {
  const strength = Math.max(0, options.strength)
  const offsets = Array.from({ length: OVERLAY_STOP_COUNT }, (_, i) => i / (OVERLAY_STOP_COUNT - 1))
  let alphas = offsets.map(designAlpha)

  if (options.adaptive && pixels && w > 0 && h > 0) {
    // 内容大都在中间，两边各去掉八分之一
    const x0 = Math.floor(w / 8)
    const x1 = Math.ceil((w * 7) / 8)
    const half = 1 / (2 * (OVERLAY_STOP_COUNT - 1))
    const residual = residualMap(pixels, w, h)
    // 每一段要的浓度占原稿的几成，取最大的那段
    const level = offsets.reduce((most, t) => {
      const y0 = Math.max(0, Math.floor((t - half) * h))
      const y1 = Math.min(h, Math.ceil((t + half) * h))
      const px: number[] = []
      let sq = 0
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4
          px.push(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!)
          sq += residual[y * w + x]!
        }
      }
      const busy = px.length ? Math.sqrt(sq / (px.length / 3)) : 0
      const cap = designAlpha(t)
      return Math.max(most, neededAlpha(px, busy, overlayColor(t, options.dark), cap, options.dark) / cap)
    }, FLOOR)
    alphas = offsets.map((t) => designAlpha(t) * Math.min(1, level))
  }

  return offsets.map((t, i) => ({
    offset: t,
    color: overlayColor(t, options.dark),
    alpha: Math.min(MAX_ALPHA, Math.round(alphas[i]! * strength * 1000) / 1000),
  }))
}

export const overlayGradient = (stops: OverlayStop[]) =>
  `linear-gradient(to bottom, ${stops
    .map((s) => `rgb(${s.color.join(' ')} / ${s.alpha}) ${Math.round(s.offset * 100)}%`)
    .join(', ')})`

// 叠加以后某一块地方（缩小图上的格子范围）的平均亮度（相对亮度，0–1），给头像的描边用
export const backdropLuminance = (
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  stops: OverlayStop[],
  box: { x0: number; y0: number; x1: number; y1: number },
) => {
  const x0 = Math.max(0, Math.floor(box.x0))
  const x1 = Math.min(w, Math.ceil(box.x1))
  const y0 = Math.max(0, Math.floor(box.y0))
  const y1 = Math.min(h, Math.ceil(box.y1))
  let sum = 0
  let n = 0
  for (let y = y0; y < y1; y++) {
    const t = h > 1 ? y / (h - 1) : 0
    // 这一行的叠加颜色和浓度：在相邻两个色标之间线性插值
    const k = Math.min(stops.length - 2, Math.max(0, Math.floor(t * (stops.length - 1))))
    const a = stops[k]!
    const b = stops[k + 1]!
    const f = b.offset === a.offset ? 0 : Math.min(1, Math.max(0, (t - a.offset) / (b.offset - a.offset)))
    const alpha = a.alpha + (b.alpha - a.alpha) * f
    const c = [0, 1, 2].map((j) => a.color[j]! + (b.color[j]! - a.color[j]!) * f)
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4
      sum += relativeLuminance(
        alpha * c[0]! + (1 - alpha) * pixels[i]!,
        alpha * c[1]! + (1 - alpha) * pixels[i + 1]!,
        alpha * c[2]! + (1 - alpha) * pixels[i + 2]!,
      )
      n++
    }
  }
  return n ? sum / n : null
}



// 渐变在某一高度（0 = 最上面，1 = 最下面）的颜色和浓度：在相邻两个色标之间线性插值
export const overlayAt = (stops: OverlayStop[], t: number): { color: [number, number, number]; alpha: number } => {
  if (!stops.length) return { color: [0, 0, 0], alpha: 0 }
  const k = Math.min(stops.length - 2, Math.max(0, Math.floor(t * (stops.length - 1))))
  const a = stops[Math.max(0, k)]!
  const b = stops[Math.min(stops.length - 1, k + 1)]!
  const f = b.offset === a.offset ? 0 : Math.min(1, Math.max(0, (t - a.offset) / (b.offset - a.offset)))
  const mix = (i: number) => Math.round(a.color[i]! + (b.color[i]! - a.color[i]!) * f)
  return { color: [mix(0), mix(1), mix(2)], alpha: Math.round((a.alpha + (b.alpha - a.alpha) * f) * 1000) / 1000 }
}
