// 在本地找图片里的二维码，不联网。
// Chrome 在 macOS、ChromeOS、Android 上有 BarcodeDetector；Windows 和 Linux 桌面版没有，
// 这时才按需加载 jsQR（单独打成一个小文件，平时不加载）。

interface DetectedBarcode {
  rawValue: string
}
interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>
}
interface BarcodeDetectorCtor {
  new (options?: { formats: string[] }): BarcodeDetectorLike
  getSupportedFormats(): Promise<string[]>
}

let nativeDetector: Promise<BarcodeDetectorLike | null> | null = null

function getNativeDetector(): Promise<BarcodeDetectorLike | null> {
  nativeDetector ??= (async () => {
    const Ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
    if (!Ctor) return null
    try {
      const formats = await Ctor.getSupportedFormats()
      if (!formats.includes('qr_code')) return null
      return new Ctor({ formats: ['qr_code'] })
    } catch {
      return null
    }
  })()
  return nativeDetector
}

// 缩到最长边不超过 maxSide 再取像素，大截图解得更快也更稳
function pixels(bitmap: ImageBitmap, maxSide: number): ImageData | null {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(w, h)
      : Object.assign(document.createElement('canvas'), { width: w, height: h })
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null
  if (!ctx) return null
  // 透明背景的二维码图（比如 PNG）先垫白
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

async function decodeWithJsQr(bitmap: ImageBitmap): Promise<string | null> {
  const { default: jsQR } = await import('jsqr')
  // 先中等大小，再缩小（大图里的大码），最后原大（大图里的小码）
  const longest = Math.max(bitmap.width, bitmap.height)
  const sides = [1200, 600]
  if (longest > 1200) sides.push(Math.min(longest, 2400))
  for (const side of sides) {
    const image = pixels(bitmap, side)
    if (!image) return null
    const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' })
    if (code?.data) return code.data
  }
  return null
}

/** 图片里有二维码就返回它的内容，没有或认不出返回 null */
export async function scanQrCode(image: Blob): Promise<string | null> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(image)
  } catch {
    return null
  }
  try {
    const native = await getNativeDetector()
    if (native) {
      try {
        const found = await native.detect(bitmap)
        const value = found.find((b) => b.rawValue)?.rawValue
        if (value) return value
        return null
      } catch {
        // 系统识别出错时退回 jsQR
      }
    }
    return await decodeWithJsQr(bitmap)
  } catch {
    return null
  } finally {
    bitmap.close()
  }
}
