// 背景图的渐进模糊：上面最糊，往下逐渐变清楚，还原原设计稿里 Figma 的 Background blur（Progressive，Start 64，End 0）。
//
// Figma 的模糊值换成 CSS/Canvas 的 blur()（高斯标准差 σ）：按 Bjango 的实测对比，Figma 的模糊和 CSS box-shadow
// 的 blur 半径之比是 1.136，而 box-shadow 的 blur 半径是 2σ，所以 σ = Figma 值 × 0.568，64 对应 σ ≈ 36.4px。
// （Figma 官方论坛的说法是“除以 2”，即 32px，是取整后的近似。）
//
// 做法：从清楚到最糊预先算一串模糊程度逐级加大的图层（相邻两层的 σ 相差不到 1.3 倍），
// 每一行按 σ 在相邻两层之间线性混合，σ 随高度连续变化，没有分段的痕迹。
// 糊得越厉害的层在越小的尺寸上算（细节本来就没了），只算它在画面里实际用到的那一条，所以整张图很快。
// 图片边缘向外延伸后再模糊，四周不会发灰发暗（和 Figma 一样）。

export const FIGMA_BLUR_TO_SIGMA = 0.568

export interface ProgressiveBlurOptions {
  // 上端和下端的模糊程度（σ，CSS 像素）
  top: number
  bottom: number
  // 过渡从画面多高开始、到多高结束（0 = 最上面，1 = 最下面），不填就是整页。
  // 这一段以上都是 top，以下都是 bottom
  from?: number
  to?: number
  // 过渡怎么走：linear 是 σ 线性变化（Figma 的做法）；even 是看起来均匀，
  // 让 log(σ + 1) 线性变化。模糊看起来的变化大致和 log(σ + 1) 成正比，σ 线性时
  // 大半段看着都差不多糊，到最后一小段才突然变清，像移轴照片
  curve?: 'linear' | 'even'
  // 模糊的地方补回多少饱和度：最糊处 saturate(1 + saturate)，越清楚补得越少，清楚的地方不动
  saturate?: number
}

// 原设计稿的路径：Figma 里两个手柄水平居中，Start（64）在画面 37.9% 高，End（0）在 66.4%。
// 1080 高时约 409px 和 717px，也就是问候语那一行到快捷方式名字下面一点。
// Figma 的手柄按图层的比例定位，这里也按窗口高度的比例算；内容在页面上竖直居中，窗口高矮变了位置也对得上
export const DESIGN_PATH = { from: 0.379, to: 0.664 }

// 原设计稿：Start 64，End 0
export const DESIGN_BLUR: ProgressiveBlurOptions = { top: 64 * FIGMA_BLUR_TO_SIGMA, bottom: 0, ...DESIGN_PATH }

// 现在用的路径（v0.6.56 起，你在多张壁纸的对比里选的“微调二”）：起点和最糊的程度不变，
// 过渡拉长到画面 85% 高、按看起来均匀的方式走，最下面留 Figma 8 的轻微模糊（最糊的八分之一），
// 不再有“上半糊、下半一条线以下突然清楚”的移轴感；模糊的地方补一点饱和度，颜色不发灰
export const SOFT_PATH = { from: 0.379, to: 0.85, curve: 'even' as const, saturate: 0.3 }
export const SOFT_BOTTOM_SHARE = 8 / 64
export const softBlur = (top: number): ProgressiveBlurOptions => ({ top, bottom: top * SOFT_BOTTOM_SHARE, ...SOFT_PATH })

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

// 背景图铺满的位置（和 background-size: cover; background-position: center 一样）
export const coverRect = (iw: number, ih: number, w: number, h: number) => {
  const scale = Math.max(w / iw, h / ih)
  const dw = iw * scale
  const dh = ih * scale
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh }
}

const makeCanvas = (w: number, h: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(w))
  canvas.height = Math.max(1, Math.ceil(h))
  return canvas
}

const context = (canvas: HTMLCanvasElement) => {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d unavailable')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

// 把画布四边的一行像素往外拉到 pad 宽，模糊时边缘取到的是图片自己的颜色而不是透明
const extendEdges = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, pad: number, w: number, h: number) => {
  if (pad <= 0) return
  ctx.drawImage(canvas, pad, pad, w, 1, pad, 0, w, pad)
  ctx.drawImage(canvas, pad, pad + h - 1, w, 1, pad, pad + h, w, pad)
  const fullH = h + pad * 2
  ctx.drawImage(canvas, pad, 0, 1, fullH, 0, 0, pad, fullH)
  ctx.drawImage(canvas, pad + w - 1, 0, 1, fullH, pad + w, 0, pad, fullH)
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
): HTMLCanvasElement => {
  const out = makeCanvas(w * ratio, h * ratio)
  const outCtx = context(out)
  const cover = coverRect(iw, ih, w, h)

  const sigmaMin = Math.min(options.top, options.bottom)
  const sigmaMax = Math.max(options.top, options.bottom)
  // σ 在哪一行（CSS 像素）：from 到 to 之间按 curve 走
  const y0 = (options.from ?? 0) * h
  const y1 = (options.to ?? 1) * h
  const shape = options.curve === 'even' ? (s: number) => Math.log(s + 1) : (s: number) => s
  const rowOf = (sigma: number) =>
    sigmaMax === sigmaMin
      ? 0
      : y0 + ((shape(sigma) - shape(options.top)) / (shape(options.bottom) - shape(options.top))) * (y1 - y0)
  const topBlurrier = options.top >= options.bottom

  const levels = blurLevels(sigmaMin, sigmaMax)
  const scratch = makeCanvas(out.width, out.height)
  const scratchCtx = context(scratch)

  levels.forEach((sigma, k) => {
    // 这一层露出来的那一条：从下一层（更糊）完全盖住的地方，到上一层（更清楚）完全露出来的地方
    const yThis = rowOf(sigma)
    const yLess = k > 0 ? rowOf(levels[k - 1]!) : yThis
    const yMore = k < levels.length - 1 ? rowOf(levels[k + 1]!) : topBlurrier ? 0 : h
    // 最清楚的一层铺满整页打底，保证每个像素都不透明
    const lo = k === 0 ? 0 : Math.min(yLess, yMore)
    const hi = k === 0 ? h : Math.max(yLess, yMore)
    const bandTop = Math.max(0, Math.floor(Math.min(lo, hi)))
    const bandBottom = Math.min(h, Math.ceil(Math.max(lo, hi)))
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

    let layer: HTMLCanvasElement | null = null
    if (sigma > 0) {
      const src = makeCanvas(ww + pad * 2, wh + pad * 2)
      const srcCtx = context(src)
      srcCtx.setTransform(sx, 0, 0, sy, pad, pad - srcTop * sy)
      srcCtx.drawImage(image, cover.x, cover.y, cover.w, cover.h)
      srcCtx.setTransform(1, 0, 0, 1, 0, 0)
      extendEdges(srcCtx, src, pad, ww, wh)
      layer = makeCanvas(src.width, src.height)
      const layerCtx = context(layer)
      // 横竖缩放比例几乎一样（只差取整），按平均值算
      const boost = options.saturate && sigmaMax > 0 ? 1 + options.saturate * (sigma / sigmaMax) : 1
      layerCtx.filter = `blur(${(sigma * (sx + sy)) / 2}px)` + (boost !== 1 ? ` saturate(${boost.toFixed(3)})` : '')
      layerCtx.drawImage(src, 0, 0)
    }

    // 放大回整页尺寸，只取这一条
    const oy = bandTop * ratio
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
      scratchCtx.drawImage(image, cover.x * ratio, cover.y * ratio, cover.w * ratio, cover.h * ratio)
      scratchCtx.restore()
    }

    // 从上一层（更清楚）完全露出的地方渐变到这一层完全盖住的地方；更糊的那一侧全盖
    if (k > 0) {
      const g = scratchCtx.createLinearGradient(0, yLess * ratio, 0, yThis * ratio)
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
