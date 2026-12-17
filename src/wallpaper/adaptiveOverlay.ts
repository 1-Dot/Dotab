// 背景图叠加层的浓淡：按图片明暗自动调整。
//
// 原设计稿的渐变（上 85% → 下 50%）是“最浓”的样子。自动模式下把画面从上到下分成几段，每段看叠加以后
// 文字背后的底色够不够亮（深色模式是够不够暗）、图案还花不花：
// - 亮度：这一段里九成的地方和正文文字的对比度都要到 4.5:1（WCAG AA），按这个求最少要盖多少；
// - 花：这一段小范围里明暗起伏（花纹、斑点）的程度，盖上以后要压到一定程度以内；
// - 再保底留原稿浓度的一半，免得亮图上几乎什么都不盖，失去原稿那层柔和的底。
// 三者取最大，不超过原稿的浓度；相邻几段再稍微抹平（只往浓里抹），渐变不会一段一段的。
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

// 原设计稿：从上到下不透明度 85% → 50%，颜色 #F7F7F7 → #FFFFFF；深色模式同样的浓淡，颜色用深色页面底色
export const designAlpha = (t: number) => 0.85 + (0.5 - 0.85) * t
const LIGHT_TOP = [247, 247, 247] as const
const LIGHT_BOTTOM = [255, 255, 255] as const
const DARK = [32, 33, 36] as const
const mix = (i: number, t: number) => Math.round(LIGHT_TOP[i]! + (LIGHT_BOTTOM[i]! - LIGHT_TOP[i]!) * t)
const overlayColor = (t: number, dark: boolean): readonly [number, number, number] =>
  dark ? DARK : [mix(0, t), mix(1, t), mix(2, t)]

// 正文文字颜色的相对亮度：浅色 #333333，深色 #E8EAED
const TEXT_LUMINANCE = { light: 0.0331, dark: 0.8166 }
const TARGET_CONTRAST = 4.5
const PERCENTILE = 0.1 // 一段里最差的那一成不算（零星的小点影响不大）
const MAX_BUSY = 0.025 // 盖上以后，这一段小范围的明暗起伏（均方根，0–1）最多剩这么多
const FLOOR = 0.5 // 至少保留原稿浓度的这么多

const linear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const LINEAR = Array.from({ length: 256 }, (_, i) => linear(i))
const luminanceOf = (r: number, g: number, b: number) =>
  0.2126 * LINEAR[Math.round(r)]! + 0.7152 * LINEAR[Math.round(g)]! + 0.0722 * LINEAR[Math.round(b)]!

// 和正文文字对比度达标的底色亮度：浅色模式要不低于它，深色模式要不高于它
const targetLuminance = (dark: boolean) =>
  dark
    ? (TEXT_LUMINANCE.dark + 0.05) / TARGET_CONTRAST - 0.05
    : TARGET_CONTRAST * (TEXT_LUMINANCE.light + 0.05) - 0.05

// 一段像素（RGBA）在盖上 alpha 的颜色后，亮度第 p 百分位（深色模式取 1-p，即偏亮的那头）
const bandPercentile = (px: number[], color: readonly number[], alpha: number, dark: boolean) => {
  const values: number[] = []
  for (let i = 0; i < px.length; i += 3) {
    values.push(
      luminanceOf(
        alpha * color[0]! + (1 - alpha) * px[i]!,
        alpha * color[1]! + (1 - alpha) * px[i + 1]!,
        alpha * color[2]! + (1 - alpha) * px[i + 2]!,
      ),
    )
  }
  values.sort((a, b) => a - b)
  const p = dark ? 1 - PERCENTILE : PERCENTILE
  return values[Math.min(values.length - 1, Math.floor(p * values.length))] ?? 0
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

// 让这一段达标最少要盖多少（不超过 cap）
const neededAlpha = (px: number[], busy: number, color: readonly number[], cap: number, dark: boolean) => {
  if (!px.length) return 0
  const target = targetLuminance(dark)
  const ok = (a: number) => {
    const l = bandPercentile(px, color, a, dark)
    return dark ? l <= target : l >= target
  }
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
  return Math.min(cap, Math.max(lumAlpha, busyAlpha))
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
    const raw = offsets.map((t) => {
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
      return Math.max(neededAlpha(px, busy, overlayColor(t, options.dark), cap, options.dark), cap * FLOOR)
    })
    // 和相邻两段 1:2:1 抹平（只往浓里抹，不会把需要盖的地方抹淡）
    alphas = raw.map((a, i) => {
      const prev = raw[i - 1] ?? a
      const next = raw[i + 1] ?? a
      return Math.min(designAlpha(offsets[i]!), Math.max(a, (prev + a * 2 + next) / 4))
    })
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
