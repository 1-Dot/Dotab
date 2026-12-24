// 背景图的渐进模糊：上面最糊，往下逐渐变清楚，还原原设计稿里 Figma 的 Background blur（Progressive，Start 64，End 0）。
//
// 做法：从清楚到最糊预先算一串模糊程度逐级加大的图层（相邻两层的 σ 相差不到 1.3 倍），
// 每一行按 σ 在相邻两层之间线性混合，σ 随高度连续变化，没有分段的痕迹。
// 糊得越厉害的层在越小的尺寸上算（细节本来就没了），只算它在画面里实际用到的那一条，所以整张图很快。
// 图片边缘向外延伸后再模糊，四周不会发灰发暗（和 Figma 一样）。
//
// 只用 OffscreenCanvas，不碰 document：后台脚本、Worker 和页面里都能跑。

import { DESIGN_BLUR, shapeOf, type ProgressiveBlurOptions } from './blurPath'
import { coverRect } from './cover'

// 相邻两层的 σ，越往糊的一端间隔越大，比值都不超过 1.3
export const blurLevels = (from: number, to: number): number[] => {
  const levels = [from]
  let s = from
  while (s < to) {
    s = Math.min(to, Math.max(s + 0.75, s * 1.25))
    levels.push(s)
  }
  return levels
}

export const makeCanvas = (w: number, h: number) =>
  new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)))

// software：整条流程最后要把像素读回来（取样、存成图片）时，从头就在内存里画。
// 画在显卡上再整张读回来，光等显卡就要几百毫秒，还会和页面的动画抢显卡
export const context = (canvas: OffscreenCanvas, software = false) => {
  const ctx = canvas.getContext('2d', software ? { willReadFrequently: true } : undefined)
  if (!ctx) throw new Error('canvas 2d unavailable')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

// 画布的模糊滤镜真的管用吗：在一小块上试一次。不管用时画出来是没模糊的图，
// 存成成品就一直错下去，所以宁可报错，让页面换别的办法
let blurWorks: boolean | null = null
export const canBlur = () => {
  if (blurWorks === null) {
    const dot = makeCanvas(9, 9)
    const dotCtx = context(dot, true)
    dotCtx.fillRect(4, 4, 1, 1)
    const out = context(makeCanvas(9, 9), true)
    out.filter = 'blur(2px)'
    out.drawImage(dot, 0, 0)
    blurWorks = out.getImageData(2, 4, 1, 1).data[3]! > 0
  }
  return blurWorks
}

// 把画布四边的一行像素往外拉到 pad 宽，模糊时边缘取到的是图片自己的颜色而不是透明
const extendEdges = (ctx: OffscreenCanvasRenderingContext2D, canvas: OffscreenCanvas, pad: number, w: number, h: number) => {
  if (pad <= 0) return
  ctx.drawImage(canvas, pad, pad, w, 1, pad, 0, w, pad)
  ctx.drawImage(canvas, pad, pad + h - 1, w, 1, pad, pad + h, w, pad)
  const fullH = h + pad * 2
  ctx.drawImage(canvas, pad, 0, 1, fullH, 0, 0, pad, fullH)
  ctx.drawImage(canvas, pad + w - 1, 0, 1, fullH, pad + w, 0, pad, fullH)
}

export interface RenderExtent {
  // 只画这几行（设备像素，相对整页）。高分屏上只有清楚的下半部分需要按全部像素画
  rows?: [number, number]
  software?: boolean
}

// 画出整页大小（w×h CSS 像素，ratio 是 devicePixelRatio）的渐进模糊背景
export const renderProgressiveBlur = (
  image: CanvasImageSource,
  iw: number,
  ih: number,
  w: number,
  h: number,
  ratio: number,
  options: ProgressiveBlurOptions = DESIGN_BLUR,
  extent: RenderExtent = {},
): OffscreenCanvas => {
  const fullH = Math.max(1, Math.ceil(h * ratio))
  const [r0, r1] = extent.rows ?? [0, fullH]
  const software = extent.software ?? false
  const out = makeCanvas(w * ratio, r1 - r0)
  const outCtx = context(out, software)
  const cover = coverRect(iw, ih, w, h)

  const sigmaMin = Math.min(options.top, options.bottom)
  const sigmaMax = Math.max(options.top, options.bottom)
  // σ 在哪一行（CSS 像素）：from 到 to 之间按 curve 走
  const y0 = (options.from ?? 0) * h
  const y1 = (options.to ?? 1) * h
  const shape = shapeOf(options)
  const rowOf = (sigma: number) =>
    sigmaMax === sigmaMin
      ? 0
      : y0 + ((shape(sigma) - shape(options.top)) / (shape(options.bottom) - shape(options.top))) * (y1 - y0)
  const topBlurrier = options.top >= options.bottom

  const levels = blurLevels(sigmaMin, sigmaMax)
  const scratch = makeCanvas(out.width, out.height)
  const scratchCtx = context(scratch, software)
  // 要画的那几行，换成 CSS 像素
  const viewTop = Math.floor(r0 / ratio)
  const viewBottom = Math.ceil(r1 / ratio)

  levels.forEach((sigma, k) => {
    // 这一层露出来的那一条：从下一层（更糊）完全盖住的地方，到上一层（更清楚）完全露出来的地方
    const yThis = rowOf(sigma)
    const yLess = k > 0 ? rowOf(levels[k - 1]!) : yThis
    const yMore = k < levels.length - 1 ? rowOf(levels[k + 1]!) : topBlurrier ? 0 : h
    // 最清楚的一层铺满整页打底，保证每个像素都不透明
    const lo = k === 0 ? 0 : Math.min(yLess, yMore)
    const hi = k === 0 ? h : Math.max(yLess, yMore)
    const bandTop = Math.max(0, viewTop, Math.floor(Math.min(lo, hi)))
    const bandBottom = Math.min(h, viewBottom, Math.ceil(Math.max(lo, hi)))
    if (bandBottom <= bandTop) return

    // 在多大的尺寸上算：模糊后不超过 4 个像素的细节就够了。
    // 工作画布的宽高取整，横竖各自按取整后的尺寸换算，图片正好铺满、边上没有半透明的像素
    const scale = sigma > 0 ? Math.min(ratio, Math.max(4 / sigma, 0.04)) : ratio
    const margin = sigma * 3 + 2 / scale
    const srcTop = Math.max(0, Math.floor(bandTop - margin))
    const srcBottom = Math.min(h, Math.ceil(bandBottom + margin))
    const ww = Math.max(1, Math.round(w * scale))
    const wh = Math.max(1, Math.round((srcBottom - srcTop) * scale))
    const sx = ww / w
    const sy = wh / (srcBottom - srcTop)
    const pad = sigma > 0 ? Math.ceil(sigma * Math.max(sx, sy) * 3) + 2 : 0

    let layer: OffscreenCanvas | null = null
    if (sigma > 0) {
      const src = makeCanvas(ww + pad * 2, wh + pad * 2)
      const srcCtx = context(src, software)
      srcCtx.setTransform(sx, 0, 0, sy, pad, pad - srcTop * sy)
      srcCtx.drawImage(image, cover.x, cover.y, cover.w, cover.h)
      srcCtx.setTransform(1, 0, 0, 1, 0, 0)
      extendEdges(srcCtx, src, pad, ww, wh)
      layer = makeCanvas(src.width, src.height)
      const layerCtx = context(layer, software)
      // 横竖缩放比例几乎一样（只差取整），按平均值算
      const boost = options.saturate && sigmaMax > 0 ? 1 + options.saturate * (sigma / sigmaMax) : 1
      layerCtx.filter = `blur(${(sigma * (sx + sy)) / 2}px)` + (boost !== 1 ? ` saturate(${boost.toFixed(3)})` : '')
      layerCtx.drawImage(src, 0, 0)
    }

    // 放大回整页尺寸，只取这一条
    const oy = bandTop * ratio - r0
    const oh = (bandBottom - bandTop) * ratio
    scratchCtx.globalCompositeOperation = 'source-over'
    scratchCtx.clearRect(0, oy - 2, out.width, oh + 4)
    if (layer) {
      scratchCtx.drawImage(
        layer,
        pad,
        pad + (bandTop - srcTop) * sy,
        ww,
        (bandBottom - bandTop) * sy,
        0,
        oy,
        out.width,
        oh,
      )
    } else {
      scratchCtx.save()
      scratchCtx.beginPath()
      scratchCtx.rect(0, oy, out.width, oh)
      scratchCtx.clip()
      scratchCtx.drawImage(image, cover.x * ratio, cover.y * ratio - r0, cover.w * ratio, cover.h * ratio)
      scratchCtx.restore()
    }

    // 从上一层（更清楚）完全露出的地方渐变到这一层完全盖住的地方；更糊的那一侧全盖
    if (k > 0) {
      const g = scratchCtx.createLinearGradient(0, yLess * ratio - r0, 0, yThis * ratio - r0)
      g.addColorStop(0, 'rgba(0,0,0,0)')
      g.addColorStop(1, 'rgba(0,0,0,1)')
      scratchCtx.globalCompositeOperation = 'destination-in'
      scratchCtx.fillStyle = g
      scratchCtx.fillRect(0, oy, out.width, oh)
      scratchCtx.globalCompositeOperation = 'source-over'
    }
    outCtx.drawImage(scratch, 0, oy, out.width, oh, 0, oy, out.width, oh)
  })

  return out
}
