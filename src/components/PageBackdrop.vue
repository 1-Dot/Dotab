<template>
  <!-- 背景图上的叠加层（原设计稿）：渐进模糊画在 canvas 上，渐变用 CSS 盖在上面 -->
  <Teleport to="body">
    <div v-if="active && !broken" class="page-backdrop" :class="{ 'is-ready': ready }" :style="{ '--overlay': gradient }"
      aria-hidden="true">
      <canvas ref="canvasRef" class="page-backdrop__blur" />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch, watchEffect } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { useIsDark } from '../composables/useTheme'
import { effectiveBackground } from '../wallpaper/page'
import { FIGMA_BLUR_TO_SIGMA, coverRect, renderProgressiveBlur, softBlur } from '../wallpaper/progressiveBlur'
import { LIFT_EXTRA, alphaAt, backdropLuminance, overlayGradient, planOverlay } from '../wallpaper/adaptiveOverlay'
import { contrastBoost, liftColors } from '../wallpaper/colorLift'
import { isReturning } from '../utils/openReturn'

const settingsStore = useSettingsStore()
const isDark = useIsDark()

const imageSrc = computed(() => {
  if (!settingsStore.backgroundOverlay) return ''
  const bg = effectiveBackground(isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight)
  return bg.type === 'image' && bg.value ? bg.value : ''
})
const active = computed(() => !!imageSrc.value)
const ready = ref(false)
// 这张图画不了叠加层（读不出来之类）：整层撤掉，直接露出 body 上的原图，不能拿底色把图挡住
const broken = ref(false)
const canvasRef = ref<HTMLCanvasElement | null>(null)

// 模糊后的整页缩成小图，用来看明暗（宽 192，约 10 个 CSS 像素一格，和一行字差不多大）
const SAMPLE_WIDTH = 192
const sample = ref<{ pixels: Uint8ClampedArray; w: number; h: number } | null>(null)
const sampleOf = (source: HTMLCanvasElement) => {
  const w = SAMPLE_WIDTH
  const h = Math.max(1, Math.round((source.height / source.width) * w))
  const small = document.createElement('canvas')
  small.width = w
  small.height = h
  const ctx = small.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, w, h)
  try {
    return { pixels: ctx.getImageData(0, 0, w, h).data, w, h }
  } catch {
    // 别的网站的图（比如没拿到图片地址权限的聚焦壁纸）画上去以后读不了像素：
    // 模糊照样能画，只是不能按明暗自动调浓淡，用原稿的浓度
    return null
  }
}

const stops = computed(() => {
  const s = sample.value
  return planOverlay(s?.pixels ?? null, s?.w ?? 0, s?.h ?? 0, {
    dark: isDark.value,
    adaptive: settingsStore.overlayAdaptive,
    strength: settingsStore.overlayStrength / 100,
  })
})
// 保色提亮的浓度（某一高度，0 = 最上面）：自动浓淡算出的渐变再加一成；自动浓淡打开时，
// 内容那几段的文字对比度不够 4.5:1 就整体加浓（contrastBoost）；最后乘上设置里的底色浓度，最多 95%
const baseStops = computed(() => {
  const s = sample.value
  return planOverlay(s?.pixels ?? null, s?.w ?? 0, s?.h ?? 0, {
    dark: isDark.value,
    adaptive: settingsStore.overlayAdaptive,
    strength: 1,
  })
})
const boost = computed(() => {
  const s = sample.value
  if (!s || !settingsStore.overlayAdaptive) return 1
  const base = baseStops.value
  return contrastBoost(s.pixels, s.w, s.h, (t) => alphaAt(base, t) * LIFT_EXTRA, isDark.value)
})
const liftAlpha = computed(() => {
  const base = baseStops.value
  const k = LIFT_EXTRA * boost.value * (settingsStore.overlayStrength / 100)
  return (t: number) => Math.min(0.95, alphaAt(base, t) * k)
})

// 保色提亮画好了就不再盖 CSS 渐变；读不了像素（别的网站的图）时退回原稿的盖白渐变
const lifted = ref(false)
const gradient = computed(() => (lifted.value ? 'none' : overlayGradient(stops.value)))

// 头像的内描边：看头像周围（往外多 12px）叠加以后有多亮。浅色模式黑色 8%，周围很亮时加到 11%，
// 比较暗时减到 5%；深色模式白色 10%，周围很暗时加到 13%，比较亮时减到 7%。平时几乎看不出来
const RING_VAR = '--greeting-avatar-ring-color'
const ringColor = (luminance: number, dark: boolean) => {
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  if (dark) {
    const alpha = 0.1 + 0.03 * clamp((0.03 - luminance) / 0.02) - 0.03 * clamp((luminance - 0.08) / 0.1)
    return `rgba(255, 255, 255, ${alpha.toFixed(3)})`
  }
  const alpha = 0.08 + 0.03 * clamp((luminance - 0.7) / 0.2) - 0.03 * clamp((0.4 - luminance) / 0.2)
  return `rgba(0, 0, 0, ${alpha.toFixed(3)})`
}
const avatarBox = ref<DOMRect | null>(null)
const measureAvatar = () => {
  const el = document.querySelector('.user-greeting .avatar-img')
  avatarBox.value = el ? el.getBoundingClientRect() : null
}
watchEffect(() => {
  const root = document.documentElement
  const s = sample.value
  const box = avatarBox.value
  if (!active.value || !ready.value || !s || !box || box.width === 0) {
    root.style.removeProperty(RING_VAR)
    return
  }
  const scale = s.w / window.innerWidth
  const pad = 12
  // 提亮已经画进图里了，看的就是图本身；没提亮时按 CSS 渐变叠上去算
  const over = lifted.value && finalSample.value ? stops.value.map((stop) => ({ ...stop, alpha: 0 })) : stops.value
  const px = lifted.value && finalSample.value ? finalSample.value : s
  const luminance = backdropLuminance(px.pixels, px.w, px.h, over, {
    x0: (box.left - pad) * scale,
    y0: (box.top - pad) * scale,
    x1: (box.right + pad) * scale,
    y1: (box.bottom + pad) * scale,
  })
  if (luminance === null) root.style.removeProperty(RING_VAR)
  else root.style.setProperty(RING_VAR, ringColor(luminance, isDark.value))
})
onUnmounted(() => document.documentElement.style.removeProperty(RING_VAR))

let image: HTMLImageElement | null = null
let imageFor = ''
let renderId = 0

const loadImage = async (src: string) => {
  if (image && imageFor === src) return image
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  await img.decode()
  image = img
  imageFor = src
  return img
}

// 按 cover 铺满时屏幕上露出的那一块，缩到屏幕的像素大小（图本来就小的不放大）
let fittedCache: { key: string; canvas: HTMLCanvasElement | HTMLImageElement } | null = null
const fitImage = (img: HTMLImageElement, w: number, h: number, ratio: number) => {
  const key = `${img.src}|${w}|${h}|${ratio}`
  if (fittedCache?.key === key) return fittedCache.canvas
  const iw = img.naturalWidth
  const ih = img.naturalHeight
  const cover = coverRect(iw, ih, w, h)
  const scale = (cover.w / iw) * ratio
  let result: HTMLCanvasElement | HTMLImageElement = img
  if (scale < 0.9) {
    // 露出的那一块（原图坐标）
    const sx = -cover.x / (cover.w / iw)
    const sy = -cover.y / (cover.h / ih)
    const sw = (w / cover.w) * iw
    const sh = (h / cover.h) * ih
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
      result = canvas
    }
  }
  fittedCache = { key, canvas: result }
  return result
}

const render = async () => {
  const id = ++renderId
  const src = imageSrc.value
  if (!src) {
    ready.value = false
    return
  }
  let img: HTMLImageElement
  try {
    img = await loadImage(src)
  } catch {
    // 图读不出来：不盖叠加层，照常显示 body 上的背景
    if (id === renderId) {
      ready.value = false
      broken.value = true
    }
    return
  }
  await nextTick()
  const canvas = canvasRef.value
  if (id !== renderId || !canvas) return
  try {
    draw(canvas, img)
  } catch {
    if (id === renderId) {
      ready.value = false
      broken.value = true
    }
  }
}

const draw = (canvas: HTMLCanvasElement, img: HTMLImageElement) => {
  const w = window.innerWidth
  const h = window.innerHeight
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  const started = performance.now()
  const top = settingsStore.overlayBlur * FIGMA_BLUR_TO_SIGMA
  // 大图（比如 4K 壁纸）先缩到屏幕大小，后面每一层都从这张小的取，快得多
  // 最清楚的地方也有 σ ≥ 1.5 的模糊时，按 CSS 像素算就够了，高分屏上不必按两倍像素算（省下大半时间）
  const options = softBlur(top)
  const drawRatio = options.bottom >= 1.5 ? 1 : ratio
  const fitted = fitImage(img, w, h, drawRatio)
  const fw = fitted instanceof HTMLImageElement ? fitted.naturalWidth : fitted.width
  const fh = fitted instanceof HTMLImageElement ? fitted.naturalHeight : fitted.height
  const blurred = renderProgressiveBlur(fitted, fw, fh, w, h, drawRatio, options)
  blurredCanvas = blurred
  // 看的是模糊以后、提亮之前的图：模糊调小了图更花，自动浓淡会跟着多提一点
  sample.value = sampleOf(blurred)
  paint(canvas)
  if (import.meta.env.DEV) (window as { __ovlMs?: number }).__ovlMs = Math.round(performance.now() - started)
  measureAvatar()
  if (!entered) {
    entered = true
    playEntrance(canvas)
  }
  ready.value = true
}

// 把模糊图画到页面的 canvas 上，再按渐变的浓度保色提亮。浓度跟着自动浓淡、底色浓度和深浅色变，
// 这些改了只重新提亮，不重新模糊
let blurredCanvas: HTMLCanvasElement | null = null
let paintedFor = ''
const finalSample = ref<{ pixels: Uint8ClampedArray; w: number; h: number } | null>(null)
const paint = (canvas: HTMLCanvasElement) => {
  const blurred = blurredCanvas
  if (!blurred) return
  canvas.width = blurred.width
  canvas.height = blurred.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  ctx.drawImage(blurred, 0, 0)
  let data: ImageData
  try {
    data = ctx.getImageData(0, 0, canvas.width, canvas.height)
  } catch {
    // 读不了像素：保持模糊图，叠加交给 CSS 渐变
    lifted.value = false
    finalSample.value = null
    return
  }
  const rows = canvas.height
  const alphaOf = liftAlpha.value
  const alphas = Array.from({ length: rows }, (_, y) => alphaOf(rows > 1 ? y / (rows - 1) : 0))
  paintedFor = alphas.filter((_, y) => y % 64 === 0).join(',') + isDark.value
  liftColors(data.data, canvas.width, canvas.height, { dark: isDark.value, alphaOfRow: (y) => alphas[y]! })
  ctx.putImageData(data, 0, 0)
  lifted.value = true
  finalSample.value = sampleOf(canvas)
}
watch([liftAlpha, isDark], () => {
  const canvas = canvasRef.value
  if (!canvas || !blurredCanvas || !ready.value) return
  const rows = canvas.height
  const alphaOf = liftAlpha.value
  const key = Array.from({ length: rows }, (_, y) => alphaOf(rows > 1 ? y / (rows - 1) : 0))
    .filter((_, y) => y % 64 === 0)
    .join(',') + isDark.value
  if (paintedFor === key) return
  paint(canvas)
})

// 壁纸入场（设置里打开时）：打开新标签页第一次画上模糊图时，图从稍大一点缩回原位，同时由糊变清，
// 像启动器打开应用那样先快后慢地停住，没有回弹。不透明度在前 30% 里就到满，避免先看到一层灰。
// 只在页面打开时播一次；之后换图、调模糊、改窗口大小都不播
const ENTRANCE_MS = 850
const ENTRANCE_EASE = 'cubic-bezier(0.3, 0, 0, 1)'
let entered = false
const playEntrance = (canvas: HTMLCanvasElement) => {
  if (!settingsStore.wallpaperEntrance || !settingsStore.entranceAnimation) return
  // 从网站后退回来、页面正收回到图标时不播
  if (isReturning()) return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  if (typeof canvas.animate !== 'function') return
  canvas.style.transition = 'none'
  const animation = canvas.animate(
    [
      { opacity: 0, transform: 'scale(1.06)', filter: 'blur(28px)' },
      { opacity: 1, offset: 0.3 },
      { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
    ],
    { duration: ENTRANCE_MS, easing: ENTRANCE_EASE, fill: 'backwards' },
  )
  animation.finished.then(() => canvas.style.removeProperty('transition'), () => undefined)
}

watch(imageSrc, () => {
  ready.value = false
  broken.value = false
  void render()
}, { immediate: true })

// 改模糊程度：直接重画，不先藏起来
watch(() => settingsStore.overlayBlur, () => void render())

// 窗口大小变了，停下来以后按新尺寸重画；重画前先把旧的拉伸着用
let resizeTimer: ReturnType<typeof setTimeout> | undefined
const onResize = () => {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => void render(), 200)
}
window.addEventListener('resize', onResize)
onUnmounted(() => {
  window.removeEventListener('resize', onResize)
  clearTimeout(resizeTimer)
})
</script>

<style scoped lang="scss">
.page-backdrop {
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  // 模糊图算好之前先用页面底色挡住清晰的原图，算好后淡入，不会先闪一下清楚的图
  background-color: var(--bg-color);

  // 渐变底色：原设计稿是从上到下 #F7F7F7 85% → #FFFFFF 50%（深色模式是 #25262A → #202124），
  // 默认按图片明暗自动调浓淡，色标由脚本算好放在 --overlay 里
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--overlay);
  }
}

.page-backdrop__blur {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  transition: opacity 0.2s ease;

  .is-ready & {
    opacity: 1;
  }
}
</style>

