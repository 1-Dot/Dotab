import { ref, watch, type Ref } from 'vue'
import type { BackgroundSetting } from '../stores/settings'
import { parseColor, rgbToOklch } from '../utils/color'
import { deriveAccent, pickSeed, sourceKey, type AccentPair } from '../utils/autoAccent'

// “跟随背景”算出来的强调色。设置里的色块也读它
export const autoAccent = ref<AccentPair | null>(null)

const CACHE_KEY = 'dotab-auto-accent'

interface Cached extends AccentPair {
  key: string
}

const readCache = (): Cached | null => {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    if (raw && typeof raw.key === 'string' && typeof raw.light === 'string' && typeof raw.dark === 'string') {
      return raw
    }
  } catch {
    // 缓存坏了就重新算
  }
  return null
}

const writeCache = (value: Cached) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(value))
  } catch {
    // 只是加速用的，存不下没关系
  }
}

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
    const pixels = await sampleImage(bg.value)
    const seed = pixels ? pickSeed(pixels) : null
    return seed ? deriveAccent(seed) : null
  }
  return null
}

// enabled 为真时，背景一变就重新取色。没有背景时是 null，页面用默认蓝
export function useAutoAccent(enabled: Ref<boolean>, background: Ref<BackgroundSetting>) {
  let run = 0
  watch(
    [enabled, () => background.value.type, () => background.value.value],
    async () => {
      const current = ++run
      if (!enabled.value) return
      const bg = background.value
      if (bg.type === 'default') {
        autoAccent.value = null
        return
      }
      const key = `${bg.type}:${sourceKey(bg.value)}`
      const cached = readCache()
      if (cached?.key === key) {
        autoAccent.value = { light: cached.light, dark: cached.dark }
        return
      }
      const pair = await accentFromBackground(bg)
      if (current !== run) return
      autoAccent.value = pair
      if (pair) writeCache({ key, ...pair })
    },
    { immediate: true },
  )
}
