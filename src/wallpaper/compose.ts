// 壁纸成品：把一张原图做成新标签页上直接能铺的样子（渐进模糊 + 保色提亮）。
//
// 这里是整条流程，只认“原图 + 做法”，不碰页面、设置和存储，所以同一份代码：
// - 后台脚本用它把下一页要用的壁纸提前做好（prepare.ts）；
// - 页面的 Worker 用它现做没准备到的（composeWorker.ts）；
// - Worker 起不来时页面自己跑，结果一样。
// 成品存在缓存里（backdropStore.ts），打开新标签页时只要拿出来铺上。
import { FIGMA_BLUR_TO_SIGMA, sigmaAt, softBlur } from './blurPath'
import { canBlur, context, makeCanvas, renderProgressiveBlur } from './progressiveBlur'
import { LIFT_EXTRA, alphaAt, planOverlay, relativeLuminance, type OverlayStop } from './adaptiveOverlay'
import { contrastBoost, liftColors, meanLuminance } from './colorLift'
import { coverRect } from './cover'
import { RING_PAD, SAMPLE_WIDTH } from './ring'
import { deriveAccent, pickSeed, type AccentPair } from '../utils/autoAccent'

// 做法：窗口多大、深色还是浅色、设置里的几个滑块。同一张图同一个做法，成品就一样
export interface BackdropRecipe {
  // 窗口大小（CSS 像素）和 devicePixelRatio（最多按 2 算）
  w: number
  h: number
  ratio: number
  dark: boolean
  // 按图片明暗自动调浓淡
  adaptive: boolean
  // 底色浓度（百分比）和最上面的模糊（Figma 的数值）
  strength: number
  blur: number
  // 头像左右边在哪（CSS 像素），用来记下头像周围有多亮；不影响画面
  avatar: [number, number] | null
}

export interface BackdropMeta {
  // 头像那一竖条每一行的平均亮度（相对亮度，0–1，从上到下均匀分）
  ring: number[] | null
  // “跟随背景”的强调色，按原图取的
  accent: AccentPair | null
}

export interface ComposeSource {
  // 认图用的，同一张图同一个 key
  key: string
  image: CanvasImageSource
  width: number
  height: number
}

export interface Composed {
  canvas: OffscreenCanvas
  meta: BackdropMeta
}

interface Sample {
  pixels: Uint8ClampedArray
  w: number
  h: number
}

// 模糊后的整页缩成小图，用来看明暗
const sampleOf = (source: OffscreenCanvas): Sample => {
  const w = SAMPLE_WIDTH
  const h = Math.max(1, Math.round((source.height / source.width) * w))
  const ctx = context(makeCanvas(w, h), true)
  ctx.drawImage(source, 0, 0, w, h)
  return { pixels: ctx.getImageData(0, 0, w, h).data, w, h }
}

// 按 cover 铺满时屏幕上露出的那一块，缩到要用的像素大小（图本来就小的不放大）。
// 大图（比如 4K 壁纸）先缩一次，后面每一层都从这张小的取，快得多
const fitImage = (source: ComposeSource, w: number, h: number, ratio: number) => {
  const { image, width: iw, height: ih } = source
  const cover = coverRect(iw, ih, w, h)
  const scale = (cover.w / iw) * ratio
  if (scale >= 0.9) return { image, width: iw, height: ih }
  const canvas = makeCanvas(Math.round(w * ratio), Math.round(h * ratio))
  context(canvas, true).drawImage(
    image,
    -cover.x / (cover.w / iw),
    -cover.y / (cover.h / ih),
    (w / cover.w) * iw,
    (h / cover.h) * ih,
    0,
    0,
    canvas.width,
    canvas.height,
  )
  return { image: canvas as CanvasImageSource, width: canvas.width, height: canvas.height }
}

// 模糊到这个程度（σ，CSS 像素）以上的地方，按 CSS 像素画再放大，和按全部像素画看不出差别
const DETAIL_SIGMA = 1.5

// 模糊好、还没提亮的图。base 是整页，按 CSS 像素算；高分屏上下半部分要清楚时，
// detail 是清楚的那几行，按屏幕的全部像素算（rows 是设备像素）
interface Blurred {
  base: OffscreenCanvas
  detail: { canvas: OffscreenCanvas; top: number } | null
  sample: Sample
}

const blurImage = (source: ComposeSource, recipe: BackdropRecipe): Blurred => {
  if (!canBlur()) throw new Error('canvas blur unavailable')
  const { w, h, ratio } = recipe
  const options = softBlur(recipe.blur * FIGMA_BLUR_TO_SIGMA)
  const draw = (r: number, rows?: [number, number]) => {
    const fitted = fitImage(source, w, h, r)
    return renderProgressiveBlur(fitted.image, fitted.width, fitted.height, w, h, r, options, { rows, software: true })
  }
  // 缩放比例小于 1（页面缩小了）时照实际像素算
  const base = draw(Math.min(ratio, 1))
  let detail: Blurred['detail'] = null
  if (ratio > 1 && options.bottom < DETAIL_SIGMA) {
    let from = 0
    while (from < h && sigmaAt(options, from / h) >= DETAIL_SIGMA) from++
    const top = Math.floor(from * ratio)
    detail = { canvas: draw(ratio, [top, Math.ceil(h * ratio)]), top }
  }
  return { base, detail, sample: sampleOf(base) }
}

const lift = (canvas: OffscreenCanvas, dark: boolean, mean: number | undefined, alphaOfRow: (y: number) => number) => {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const average = mean ?? meanLuminance(data.data)
  liftColors(data.data, canvas.width, canvas.height, { dark, mean: average, alphaOfRow })
  ctx.putImageData(data, 0, 0)
  return average
}

const copyOf = (source: OffscreenCanvas) => {
  const canvas = makeCanvas(source.width, source.height)
  context(canvas, true).drawImage(source, 0, 0)
  return canvas
}

// 头像那一竖条每一行有多亮（左右各往外多看一点）
const ringRows = (final: OffscreenCanvas, recipe: BackdropRecipe): number[] | null => {
  if (!recipe.avatar) return null
  const { pixels, w, h } = sampleOf(final)
  const scale = w / recipe.w
  const x0 = Math.max(0, Math.floor((recipe.avatar[0] - RING_PAD) * scale))
  const x1 = Math.min(w, Math.ceil((recipe.avatar[1] + RING_PAD) * scale))
  if (x1 <= x0) return null
  return Array.from({ length: h }, (_, y) => {
    let sum = 0
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4
      sum += relativeLuminance(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!)
    }
    return Math.round((sum / (x1 - x0)) * 1e4) / 1e4
  })
}

// 从原图取“跟随背景”的强调色：缩到 64×64 再挑，够用也很快
const ACCENT_SAMPLE = 64
const accentOf = (source: ComposeSource): AccentPair | null => {
  const ctx = makeCanvas(ACCENT_SAMPLE, ACCENT_SAMPLE).getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(source.image, 0, 0, ACCENT_SAMPLE, ACCENT_SAMPLE)
  const seed = pickSeed(ctx.getImageData(0, 0, ACCENT_SAMPLE, ACCENT_SAMPLE).data)
  return seed ? deriveAccent(seed) : null
}

// 记住上一次算到哪一步：拖“底色浓度”只重新提亮，换深浅色不重新模糊，只有换图、改模糊、改窗口大小才从头来
export const createComposer = () => {
  const memo = <T>() => {
    let last: { key: string; value: T } | null = null
    return (key: string, make: () => T): T => {
      if (last?.key !== key) last = { key, value: make() }
      return last.value
    }
  }
  const accents = memo<AccentPair | null>()
  const blurs = memo<Blurred>()
  const plans = memo<{ stops: OverlayStop[]; boost: number }>()

  return (source: ComposeSource, recipe: BackdropRecipe): Composed => {
    const { w, h, ratio, dark, adaptive } = recipe
    const blurKey = [source.key, w, h, ratio, recipe.blur].join('|')
    const blurred = blurs(blurKey, () => blurImage(source, recipe))

    // 提亮的浓度（某一高度，0 = 最上面）：自动浓淡算出的渐变再加一成；自动浓淡打开时，
    // 内容那几段的文字对比度不够 4.5:1 就整体加浓（contrastBoost）；最后乘上设置里的底色浓度，最多 95%。
    // 看的是模糊以后、提亮之前的图：模糊调小了图更花，自动浓淡会跟着多提一点
    const plan = plans([blurKey, dark, adaptive].join('|'), () => {
      const s = blurred.sample
      const stops = planOverlay(s.pixels, s.w, s.h, { dark, adaptive, strength: 1 })
      const boost = adaptive ? contrastBoost(s.pixels, s.w, s.h, (t) => alphaAt(stops, t) * LIFT_EXTRA, dark) : 1
      return { stops, boost }
    })
    const k = LIFT_EXTRA * plan.boost * (recipe.strength / 100)
    const alpha = (t: number) => Math.min(0.95, alphaAt(plan.stops, t) * k)

    const base = copyOf(blurred.base)
    const mean = lift(base, dark, undefined, (y) => alpha(base.height > 1 ? y / (base.height - 1) : 0))

    let canvas = base
    if (blurred.detail) {
      const { top } = blurred.detail
      const detail = copyOf(blurred.detail.canvas)
      const rows = top + detail.height
      lift(detail, dark, mean, (y) => alpha((y + top) / (rows - 1)))
      canvas = makeCanvas(w * ratio, h * ratio)
      const ctx = context(canvas, true)
      ctx.drawImage(base, 0, 0, canvas.width, canvas.height)
      ctx.drawImage(detail, 0, top)
    }
    return { canvas, meta: { ring: ringRows(canvas, recipe), accent: accents(source.key, () => accentOf(source)) } }
  }
}

// 从图片文件做成品。解码好的图留着，连着调同一张图时不用反复解码；用完调 close 放掉。
// 图片坏了、读不出来时抛错
export const createBlobComposer = () => {
  const compose = createComposer()
  let held: { key: string; bitmap: ImageBitmap } | null = null
  const close = () => {
    held?.bitmap.close()
    held = null
  }
  return {
    close,
    compose: async (key: string, blob: Blob, recipe: BackdropRecipe): Promise<Composed> => {
      if (held?.key !== key) {
        const bitmap = await createImageBitmap(blob)
        close()
        held = { key, bitmap }
      }
      const { bitmap } = held!
      return compose({ key, image: bitmap, width: bitmap.width, height: bitmap.height }, recipe)
    },
  }
}
