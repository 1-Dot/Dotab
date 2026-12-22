import { ref, watch, type Ref } from 'vue'
import type { BackgroundSetting } from '../stores/settings'
import { parseColor, rgbToOklch } from '../utils/color'
import { deriveAccent, pickSeed, sourceKey, type AccentPair } from '../utils/autoAccent'
import { LOCAL_KEYS, localGetJson, localSet } from '../data/storageKeys'
import { loadImageUrl } from '../utils/imageStore'
import { backdropAccent } from '../wallpaper/backdrop'

// “跟随背景”算出来的强调色。设置里的色块也读它
export const autoAccent = ref<AccentPair | null>(null)


interface Cached extends AccentPair {
  key: string
}

// 缓存坏了就重新算；存不下也没关系，只是加速用的
const readCache = (): Cached | null => {
  const raw = localGetJson<Cached>(LOCAL_KEYS.autoAccent)
  return raw && typeof raw.key === 'string' && typeof raw.light === 'string' && typeof raw.dark === 'string' ? raw : null
}

const writeCache = (value: Cached) => localSet(LOCAL_KEYS.autoAccent, JSON.stringify(value))

const SAMPLE = 64

// 把图片缩到 64×64 再取像素，够用也很快
const sampleImage = (src: string): Promise<Uint8ClampedArray | null> =>
  new Promise((resolve) => {
    const img = new Image()
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = SAMPLE
        canvas.height = SAMPLE
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE)
        resolve(ctx.getImageData(0, 0, SAMPLE, SAMPLE).data)
      } catch {
        // 网络图片不允许读取像素时，退回默认色
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })

export async function accentFromBackground(bg: BackgroundSetting): Promise<AccentPair | null> {
  if (bg.type === 'color') {
    const rgb = parseColor(bg.value)
    return rgb ? deriveAccent(rgbToOklch(rgb)) : null
  }
  if (bg.type === 'image') {
    const url = await loadImageUrl(bg.value)
    const pixels = url ? await sampleImage(url) : null
    const seed = pixels ? pickSeed(pixels) : null
    return seed ? deriveAccent(seed) : null
  }
  return null
}

// enabled 为真时，背景一变就重新取色。没有背景时是 null，页面用默认蓝
// key：同一张图换了地址（比如每次打开都是新的 blob: 地址）也能认出来，不用重新取色
export function useAutoAccent(enabled: Ref<boolean>, background: Ref<BackgroundSetting & { key?: string }>) {
  let run = 0
  watch(
    [enabled, () => background.value.type, () => background.value.value, () => background.value.key],
    async () => {
      const current = ++run
      if (!enabled.value) return
      const bg = background.value
      if (bg.type === 'default') {
        autoAccent.value = null
        return
      }
      const key = bg.key ?? `${bg.type}:${sourceKey(bg.value)}`
      const cached = readCache()
      if (cached?.key === key) {
        autoAccent.value = { light: cached.light, dark: cached.dark }
        return
      }
      // 壁纸成品里带着做的时候取好的颜色，有就不用再把原图解码一遍
      const pair = (bg.key && (await backdropAccent(bg.key))) || (await accentFromBackground(bg))
      if (current !== run) return
      autoAccent.value = pair
      if (pair) writeCache({ key, ...pair })
    },
    { immediate: true },
  )
}
