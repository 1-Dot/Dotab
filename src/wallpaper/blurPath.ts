// 背景图从上到下怎么由糊变清：起点、终点、最糊和最清楚的程度。只有数字，画法在 progressiveBlur.ts。
//
// Figma 的模糊值换成 CSS/Canvas 的 blur()（高斯标准差 σ）：按 Bjango 的实测对比，Figma 的模糊和 CSS box-shadow
// 的 blur 半径之比是 1.136，而 box-shadow 的 blur 半径是 2σ，所以 σ = Figma 值 × 0.568，64 对应 σ ≈ 36.4px。
// （Figma 官方论坛的说法是“除以 2”，即 32px，是取整后的近似。）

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

// 现在用的路径（v0.6.82 起）：起点和最糊的程度和原稿一样，过渡按看起来均匀的方式走到画面 72% 高，
// 再往下完全清楚（你的话：“壁纸必须至少有清晰的部分”，清晰区从 72% 开始）。
// 过渡比原稿的 66.4% 长一点，不会“一条线以下突然清楚”像移轴照片；模糊的地方补一点饱和度，颜色不发灰
export const SOFT_PATH = { from: 0.379, to: 0.72, curve: 'even' as const, saturate: 0.3 }
export const SOFT_BOTTOM_SHARE = 0
export const softBlur = (top: number): ProgressiveBlurOptions => ({ top, bottom: top * SOFT_BOTTOM_SHARE, ...SOFT_PATH })

// 模糊程度随 σ 怎么走
export const shapeOf = (options: ProgressiveBlurOptions) =>
  options.curve === 'even' ? (s: number) => Math.log(s + 1) : (s: number) => s

// 画面某一高度（0 = 最上面，1 = 最下面）的 σ
export const sigmaAt = (options: ProgressiveBlurOptions, t: number): number => {
  const from = options.from ?? 0
  const to = options.to ?? 1
  if (t <= from) return options.top
  if (t >= to) return options.bottom
  const k = (t - from) / (to - from)
  if (options.curve !== 'even') return options.top + (options.bottom - options.top) * k
  const a = Math.log(options.top + 1)
  return Math.exp(a + (Math.log(options.bottom + 1) - a) * k) - 1
}
