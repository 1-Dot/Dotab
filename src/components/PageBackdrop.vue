<template>
  <!-- 背景图上的柔化层：画好的成品（渐进模糊 + 上浓下淡的底色）铺在 canvas 上 -->
  <Teleport to="body">
    <div v-if="active && !backdropBroken" class="page-backdrop" :class="{ 'is-ready': ready, 'is-dark': isDark }"
      :style="{ '--overlay': gradient }" aria-hidden="true">
      <canvas ref="canvasRef" class="page-backdrop__blur" />
      <!-- 搜索时盖在下面清楚的那段上的轻模糊 -->
      <div class="page-backdrop__hush" />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch, watchEffect } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { useIsDark } from '../composables/useTheme'
import { avatarEdges, effectiveBackground, pageRecipe, rememberRecipe } from '../wallpaper/page'
import { backdropBroken, loadBackdrop, loadSimilarBackdrop, makeBackdrop, trackBackdrop, type Backdrop } from '../wallpaper/backdrop'
import { recipeKey } from '../wallpaper/backdropStore'
import { ringLuminance } from '../wallpaper/ring'
import { coverRect } from '../wallpaper/cover'
import { loadImageUrl } from '../utils/imageStore'
import { isReturning } from '../utils/openReturn'

// 这里只管显示。成品平时是后台提前做好的，打开页面时直接铺上；没准备到的（第一次用、换了窗口大小、
// 正在拖滑块）交给 Worker 现做。怎么做的见 wallpaper/compose.ts
const settingsStore = useSettingsStore()
const isDark = useIsDark()

const image = computed(() => {
  if (!settingsStore.backgroundOverlay) return null
  const bg = effectiveBackground(isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight)
  return bg.type === 'image' && bg.value && bg.key ? { key: bg.key, value: bg.value } : null
})
const active = computed(() => !!image.value)
const ready = ref(false)
const canvasRef = ref<HTMLCanvasElement | null>(null)

// 窗口大小变了，停下来以后按新尺寸换图；换之前先把旧的拉伸着用
const resized = ref(0)
let resizeTimer: ReturnType<typeof setTimeout> | undefined
const onResize = () => {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => resized.value++, 200)
}
window.addEventListener('resize', onResize)

const recipe = computed(() => {
  void resized.value
  return pageRecipe(settingsStore, isDark.value)
})

// 别的网站的图、又没有那个网站的权限（比如没给图片地址权限的聚焦壁纸）：读不了像素，
// 只能在页面里模糊，底色用 CSS 渐变盖上
const gradient = ref('none')

// 头像的内描边：看头像周围有多亮。浅色模式黑色 8%，周围很亮时加到 11%，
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
const ring = shallowRef<number[] | null>(null)
const avatarBox = shallowRef<DOMRect | null>(null)
const measureAvatar = () => {
  avatarBox.value = document.querySelector('.user-greeting .avatar-img')?.getBoundingClientRect() ?? null
}
watchEffect(() => {
  const root = document.documentElement
  const box = avatarBox.value
  const luminance =
    active.value && ready.value && ring.value && box?.width ? ringLuminance(ring.value, box, window.innerWidth) : null
  if (luminance === null) root.style.removeProperty(RING_VAR)
  else root.style.setProperty(RING_VAR, ringColor(luminance, isDark.value))
})
onUnmounted(() => document.documentElement.style.removeProperty(RING_VAR))

// 换图时旧的要淡出多久（和样式里的过渡一样长），淡完再换上新的，不会半途硬切
const FADE_MS = 200
let faded: Promise<unknown> = Promise.resolve()

// from：成品从哪来。开发者工具里 performance.getEntriesByName('dotab:wallpaper') 能看到什么时候铺上的
const reveal = (canvas: HTMLCanvasElement, from: 'cache' | 'similar' | 'made' | 'plain') => {
  measureAvatar()
  if (!entered) {
    entered = true
    performance.mark?.('dotab:wallpaper', { detail: from })
    playEntrance(canvas)
  }
  ready.value = true
}

// 把成品铺上去。大小对不上的（拉伸着顶一下的）按 cover 居中铺满
const show = ({ bitmap, meta }: Backdrop, w: number, h: number, from: 'cache' | 'similar' | 'made') => {
  const canvas = canvasRef.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return bitmap.close()
  if (from !== 'similar') {
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    ctx.drawImage(bitmap, 0, 0)
  } else {
    canvas.width = Math.max(1, Math.round(w))
    canvas.height = Math.max(1, Math.round(h))
    const at = coverRect(bitmap.width, bitmap.height, canvas.width, canvas.height)
    ctx.drawImage(bitmap, at.x, at.y, at.w, at.h)
  }
  bitmap.close()
  gradient.value = 'none'
  ring.value = meta.ring
  reveal(canvas, from)
}

// 图片文件。读不到（没有那个网站的权限、断网、图丢了）时是 null
const readBlob = async (value: string): Promise<Blob | null> => {
  try {
    const url = await loadImageUrl(value)
    if (!url) return null
    const response = await fetch(url)
    return response.ok ? await response.blob() : null
  } catch {
    return null
  }
}

// 读不到文件、但能当图片显示的：在页面里只做模糊
const showPlain = async (value: string, isStale: () => boolean) => {
  const url = await loadImageUrl(value)
  if (!url) throw new Error('image missing')
  const img = new Image()
  img.decoding = 'async'
  img.src = url
  await img.decode()
  const [{ FIGMA_BLUR_TO_SIGMA, softBlur }, { renderProgressiveBlur }, { overlayGradient, planOverlay }] = await Promise.all([
    import('../wallpaper/blurPath'),
    import('../wallpaper/progressiveBlur'),
    import('../wallpaper/adaptiveOverlay'),
  ])
  await nextTick()
  const canvas = canvasRef.value
  const ctx = canvas?.getContext('2d')
  if (isStale() || !canvas || !ctx) return
  const options = softBlur(settingsStore.overlayBlur * FIGMA_BLUR_TO_SIGMA)
  const ratio = options.bottom >= 1.5 ? 1 : Math.min(window.devicePixelRatio || 1, 2)
  const blurred = renderProgressiveBlur(
    img, img.naturalWidth, img.naturalHeight, window.innerWidth, window.innerHeight, ratio, options,
  )
  canvas.width = blurred.width
  canvas.height = blurred.height
  ctx.drawImage(blurred, 0, 0)
  gradient.value = overlayGradient(
    planOverlay(null, 0, 0, { dark: isDark.value, adaptive: false, strength: settingsStore.overlayStrength / 100 }),
  )
  ring.value = null
  reveal(canvas, 'plain')
}

let turn = 0
let shownKey = ''
const refresh = async () => {
  const id = ++turn
  const isStale = () => id !== turn
  const source = image.value
  const want = recipe.value
  if (!source || !want) {
    ready.value = false
    return
  }
  try {
    const found = await loadBackdrop(source.key, want)
    await faded
    await nextTick()
    if (isStale()) return found?.bitmap.close()
    const full = { ...want, avatar: avatarEdges() }
    if (found) {
      show(found, want.w, want.h, 'cache')
    } else {
      // 换了窗口大小：先用同一张图别的大小的成品顶上，不让页面空着
      if (shownKey !== source.key) {
        const similar = await loadSimilarBackdrop(source.key, want)
        if (isStale()) return similar?.bitmap.close()
        if (similar) {
          show(similar, want.w, want.h, 'similar')
          shownKey = source.key
        }
      }
      const blob = await readBlob(source.value)
      if (isStale()) return
      const made = blob && (await makeBackdrop(source.key, blob, full))
      if (isStale()) return made?.bitmap.close()
      if (made) show(made, want.w, want.h, 'made')
      else await showPlain(source.value, isStale)
    }
    if (isStale()) return
    shownKey = source.key
    void rememberRecipe(full)
  } catch {
    // 图读不出来：不盖柔化层，照常显示原图
    if (isStale()) return
    ready.value = false
    backdropBroken.value = true
  }
}

// 壁纸入场（设置里打开时）：打开新标签页第一次铺上壁纸时，图从稍大一点缩回原位，同时由糊变清，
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

const update = () => {
  const done = refresh()
  if (image.value) trackBackdrop(image.value.key, done)
}

// 换了图：旧的先淡出，新的准备好再淡入
watch(
  () => image.value?.key ?? '',
  () => {
    // 连着翻几张时旧的可能还没淡完，接着等它
    if (ready.value) faded = new Promise((resolve) => setTimeout(resolve, FADE_MS))
    ready.value = false
    backdropBroken.value = false
    shownKey = ''
    update()
  },
  { immediate: true },
)
// 同一张图换了做法（深浅色、滑块、窗口大小）：直接换上，不先藏起来
watch(
  () => (recipe.value ? recipeKey(recipe.value) : ''),
  () => update(),
)

onUnmounted(() => {
  turn++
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
  // 成品铺上之前先是页面底色，铺上后淡入，不会先闪一下清楚的图
  background-color: var(--bg-color);

  // 渐变底色：平时没有（底色已经画进成品里了）。读不了像素的图用原设计稿的渐变，
  // 从上到下 #F7F7F7 85% → #FFFFFF 50%（深色模式是 #25262A → #202124）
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
  transition:
    opacity 0.2s ease,
    filter 0.3s cubic-bezier(0.3, 0, 0, 1);

  .is-ready & {
    opacity: 1;
  }
}

// 拖着快捷方式排序时：背景暗一点、糊一点
:root.is-shortcut-drag .is-ready .page-backdrop__blur {
  filter: blur(4px) brightness(0.94);
}

:root.is-shortcut-drag .is-ready.is-dark .page-backdrop__blur {
  filter: blur(4px) brightness(0.82);
}

// 光标在搜索框里时：上面本来就糊，只在下面清楚的那段（画面 45%–72% 高往下渐渐加满）蒙一层轻模糊，
// 再略加一点底色，候选列表和提示更好读。离开搜索框就退回去
.page-backdrop__hush {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  background-color: rgb(255 255 255 / 0.16);
  backdrop-filter: blur(14px);
  mask-image: linear-gradient(to bottom, transparent 45%, #000 72%);
  transition: opacity 0.3s cubic-bezier(0.3, 0, 0, 1);

  .is-dark & {
    background-color: rgb(32 33 36 / 0.22);
  }
}

:root.is-search-focus .is-ready .page-backdrop__hush {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .page-backdrop__blur,
  .page-backdrop__hush {
    transition: none;
  }
}
</style>

