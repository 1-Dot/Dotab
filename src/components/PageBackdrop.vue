<template>
  <!-- 背景图上的叠加层（原设计稿）：渐进模糊画在 canvas 上，渐变用 CSS 盖在上面 -->
  <Teleport to="body">
    <div v-if="active" class="page-backdrop" :class="{ 'is-ready': ready, 'is-dark': isDark }" aria-hidden="true">
      <canvas ref="canvasRef" class="page-backdrop__blur" />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { useIsDark } from '../composables/useTheme'
import { effectiveBackground } from '../wallpaper/page'
import { renderProgressiveBlur } from '../wallpaper/progressiveBlur'

const settingsStore = useSettingsStore()
const isDark = useIsDark()

const imageSrc = computed(() => {
  if (!settingsStore.backgroundOverlay) return ''
  const bg = effectiveBackground(isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight)
  return bg.type === 'image' && bg.value ? bg.value : ''
})
const active = computed(() => !!imageSrc.value)
const ready = ref(false)
const canvasRef = ref<HTMLCanvasElement | null>(null)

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
    if (id === renderId) ready.value = false
    return
  }
  await nextTick()
  const canvas = canvasRef.value
  if (id !== renderId || !canvas) return
  const w = window.innerWidth
  const h = window.innerHeight
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  const started = performance.now()
  const blurred = renderProgressiveBlur(img, img.naturalWidth, img.naturalHeight, w, h, ratio)
  if (import.meta.env.DEV) (window as { __ovlMs?: number }).__ovlMs = Math.round(performance.now() - started)
  canvas.width = blurred.width
  canvas.height = blurred.height
  canvas.getContext('2d')?.drawImage(blurred, 0, 0)
  ready.value = true
}

watch(imageSrc, () => {
  ready.value = false
  void render()
}, { immediate: true })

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

  // 原设计稿的渐变：从上到下，#F7F7F7 85% → #FFFFFF 50%
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(to bottom, rgb(247 247 247 / 0.85), rgb(255 255 255 / 0.5));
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

// 深色：同样的浓淡，换成深色页面的底色
.page-backdrop.is-dark::after {
  background: linear-gradient(to bottom, rgb(32 33 36 / 0.85), rgb(32 33 36 / 0.5));
}
</style>
