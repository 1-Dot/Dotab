// 看明暗用的小图宽 192，约 10 个 CSS 像素一格，和一行字差不多大
export const SAMPLE_WIDTH = 192
// 头像周围往外多看 12px
export const RING_PAD = 12

// 头像周围的平均亮度（相对亮度，0–1）。box 是头像上下边，width 是窗口宽（CSS 像素）
export const ringLuminance = (rows: number[], box: { top: number; bottom: number }, width: number) => {
  const scale = SAMPLE_WIDTH / width
  const y0 = Math.max(0, Math.floor((box.top - RING_PAD) * scale))
  const y1 = Math.min(rows.length, Math.ceil((box.bottom + RING_PAD) * scale))
  if (y1 <= y0) return null
  let sum = 0
  for (let y = y0; y < y1; y++) sum += rows[y]!
  return sum / (y1 - y0)
}
