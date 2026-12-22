// 用户上传的图片（背景、头像、快捷方式图标）以 data URL 存在设置和快捷方式里，
// 原图动辄几 MB，会拖慢每次读写、备份和同步。存之前缩到用得上的大小：
// 比上限大或文件太大时，按比例缩小后重新编码成 WebP；本来就小的原样保留。
// SVG 和 GIF 不动（矢量图不用缩，GIF 重新编码会丢掉动画）。

export interface ShrinkOptions {
  // 长边最多多少像素
  maxSide: number
  // 文件小于这个字节数、尺寸也没超时，原样保留
  keepBelowBytes: number
  quality?: number
}

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })

const decode = async (blob: Blob): Promise<ImageBitmap | HTMLImageElement> => {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob)
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function shrinkImage(blob: Blob, options: ShrinkOptions): Promise<string> {
  if (/^image\/(svg\+xml|gif)$/i.test(blob.type)) return readAsDataUrl(blob)
  let source: ImageBitmap | HTMLImageElement
  try {
    source = await decode(blob)
  } catch {
    return readAsDataUrl(blob)
  }
  const width = source.width
  const height = source.height
  const scale = Math.min(1, options.maxSide / Math.max(width, height, 1))
  if (scale === 1 && blob.size <= options.keepBelowBytes) {
    if ('close' in source) source.close()
    return readAsDataUrl(blob)
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    if ('close' in source) source.close()
    return readAsDataUrl(blob)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  if ('close' in source) source.close()
  const out = canvas.toDataURL('image/webp', options.quality ?? 0.92)
  // 浏览器不支持 WebP 编码时会退回 PNG，可能反而更大：这时只在确实缩小了尺寸时才用
  if (!out.startsWith('data:image/webp') && scale === 1) return readAsDataUrl(blob)
  return out
}

// 快捷方式图标：图标最大显示 60px 左右，三倍屏也够用
export const shrinkIcon = (blob: Blob) => shrinkImage(blob, { maxSide: 192, keepBelowBytes: 48 * 1024 })

// 浏览器画不画得出这张图（HEIC、坏掉的文件画不出）
export const canDisplay = (src: string): Promise<boolean> =>
  new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = src
  })

// 头像
export const shrinkAvatar = (blob: Blob) => shrinkImage(blob, { maxSide: 256, keepBelowBytes: 64 * 1024 })

// 背景图：缩到这台电脑屏幕的实际像素（最多 4K），一般看不出差别
export const shrinkBackground = (blob: Blob) => {
  const ratio = Math.min(globalThis.devicePixelRatio || 1, 3)
  const side = Math.max(globalThis.screen?.width ?? 1920, globalThis.screen?.height ?? 1080) * ratio
  return shrinkImage(blob, { maxSide: Math.min(Math.max(Math.round(side), 1920), 3840), keepBelowBytes: 1024 * 1024 })
}
