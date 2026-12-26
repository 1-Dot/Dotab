// 修饰键预览：按住 Ctrl、Shift、Alt（Mac 上是 ⌘、⇧、⌥）一小会儿，
// 每个快捷方式图标角上浮出一个小标签，说明这时点下去会怎样。
// 只按修饰键时才出现；按了别的键（比如 Ctrl+L、Shift 打大写）就不出现，免得一用快捷键就闪。
import { onMounted, onUnmounted, ref } from 'vue'

export type ModifierHint = 'background' | 'newTab' | 'window' | 'here'

const HOLD_MS = 350
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'])

// 浏览器里点链接时这些组合的效果；Alt 点击在 Micatab 里是“在当前页打开”（见 ShortcutItem）
export function hintFor(e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): ModifierHint | null {
  const primary = isMac ? e.metaKey : e.ctrlKey
  const other = isMac ? e.ctrlKey : e.metaKey
  if (other) return null
  if (primary && e.shiftKey && !e.altKey) return 'newTab'
  if (primary && !e.shiftKey && !e.altKey) return 'background'
  if (!primary && e.shiftKey && !e.altKey) return 'window'
  if (!primary && !e.shiftKey && e.altKey) return 'here'
  return null
}

export function useModifierHint(blocked: () => boolean) {
  const hint = ref<ModifierHint | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  // 这一轮按住修饰键期间按过别的键，就不再显示，直到修饰键全部松开
  let spoiled = false

  const hide = () => {
    clearTimeout(timer)
    timer = undefined
    hint.value = null
  }

  const onKeydown = (event: KeyboardEvent) => {
    if (!MODIFIER_KEYS.has(event.key)) {
      spoiled = true
      hide()
      return
    }
    if (spoiled || blocked()) return
    const next = hintFor(event)
    if (hint.value) {
      hint.value = next
      return
    }
    clearTimeout(timer)
    if (!next) return
    timer = setTimeout(() => {
      timer = undefined
      if (!spoiled && !blocked()) hint.value = next
    }, HOLD_MS)
  }

  const onKeyup = (event: KeyboardEvent) => {
    const anyHeld = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
    if (!anyHeld) {
      spoiled = false
      hide()
      return
    }
    if (spoiled) return
    const next = hintFor(event)
    if (hint.value) hint.value = next
    else if (!next) hide()
  }

  const reset = () => {
    spoiled = false
    hide()
  }
  const onVisibility = () => {
    if (document.visibilityState !== 'visible') reset()
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown, true)
    window.addEventListener('keyup', onKeyup, true)
    window.addEventListener('blur', reset)
    document.addEventListener('visibilitychange', onVisibility)
  })
  onUnmounted(() => {
    window.removeEventListener('keydown', onKeydown, true)
    window.removeEventListener('keyup', onKeyup, true)
    window.removeEventListener('blur', reset)
    document.removeEventListener('visibilitychange', onVisibility)
    clearTimeout(timer)
  })

  return { hint, hide: reset }
}
