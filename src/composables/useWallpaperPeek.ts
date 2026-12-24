// 看原图：在页面空白处按住（约 0.35 秒），柔化层和页面上的东西一起淡出，露出没有模糊、没有底色的原图；
// 松开就回来。只在背景是图片时有用。按下后挪动了（在选字、拖东西）、右键、滚轮、切走都不算
import { onUnmounted, ref, watch, type Ref } from 'vue'

export const HOLD_MS = 350
const MOVE_TOLERANCE = 8
const PEEK_CLASS = 'is-wallpaper-peek'

// 算“空白处”的：页面本身、内容区和快捷方式网格的空隙
const BLANK = 'html, body, #app, .new-tab-page, .content-container, .shortcuts-grid'
export const isBlankTarget = (target: EventTarget | null) =>
  target instanceof Element && target.matches(BLANK)

// 柔化层开着时 body 上平时不放原图（被盖住，不白白解码）。一按下空白处就先把原图放上去，
// 等按满时多半已经解码好；松开、淡回来以后再撤掉
export const peekArmed = ref(false)
const DISARM_MS = 400

export function useWallpaperPeek(enabled: Ref<boolean>) {
  const peeking = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let disarm: ReturnType<typeof setTimeout> | undefined
  let start: { x: number; y: number; id: number } | null = null

  const stop = () => {
    clearTimeout(timer)
    timer = undefined
    start = null
    peeking.value = false
    clearTimeout(disarm)
    if (peekArmed.value) disarm = setTimeout(() => (peekArmed.value = false), DISARM_MS)
  }

  const onDown = (event: PointerEvent) => {
    if (!enabled.value || event.button !== 0 || !event.isPrimary || !isBlankTarget(event.target)) return
    stop()
    start = { x: event.clientX, y: event.clientY, id: event.pointerId }
    clearTimeout(disarm)
    peekArmed.value = true
    timer = setTimeout(() => {
      timer = undefined
      if (start) peeking.value = true
    }, HOLD_MS)
  }
  const onMove = (event: PointerEvent) => {
    if (!start || peeking.value || event.pointerId !== start.id) return
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) stop()
  }
  const onUp = (event: PointerEvent) => {
    if (start && event.pointerId === start.id) stop()
  }
  const onVisibility = () => {
    if (document.hidden) stop()
  }

  window.addEventListener('pointerdown', onDown)
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
  window.addEventListener('contextmenu', stop)
  window.addEventListener('wheel', stop, { passive: true })
  window.addEventListener('blur', stop)
  document.addEventListener('visibilitychange', onVisibility)

  watch(enabled, (on) => {
    if (!on) stop()
  })
  watch(peeking, (on) => document.documentElement.classList.toggle(PEEK_CLASS, on))

  onUnmounted(() => {
    stop()
    clearTimeout(disarm)
    peekArmed.value = false
    document.documentElement.classList.remove(PEEK_CLASS)
    window.removeEventListener('pointerdown', onDown)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    window.removeEventListener('contextmenu', stop)
    window.removeEventListener('wheel', stop)
    window.removeEventListener('blur', stop)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return { peeking }
}
