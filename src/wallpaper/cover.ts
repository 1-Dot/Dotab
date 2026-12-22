// 背景图铺满的位置（和 background-size: cover; background-position: center 一样）
export const coverRect = (iw: number, ih: number, w: number, h: number) => {
  const scale = Math.max(w / iw, h / ih)
  const dw = iw * scale
  const dh = ih * scale
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh }
}
