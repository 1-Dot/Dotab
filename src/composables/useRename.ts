import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useShortcutsStore } from '../stores/shortcuts'

interface RenameOptions {
  // 对话框、右键菜单开着，或者正在拖动时不管
  blocked: () => boolean
}

// 271 原地改名：鼠标停在图标上（或者用键盘移到图标上）按 F2，名字就地变成输入框
export function useRename(gridElement: () => HTMLElement | null, { blocked }: RenameOptions) {
  const shortcutsStore = useShortcutsStore()
  const renamingId = ref<string | null>(null)
  // 从键盘焦点上开始改的，改完焦点回到那个图标，接着用方向键走
  let fromKeyboard = false
  // 鼠标和键盘焦点在两个不同的图标上时，后动的那个算
  let mouseLast = false
  const onPointerMove = () => (mouseLast = true)
  const onFocusIn = () => (mouseLast = false)

  const cells = () =>
    Array.from(gridElement()?.children ?? []).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset.shortcutId && !el.matches('.shortcut-leave-active'),
    )

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'F2' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || blocked()) return
    const focused = cells().find((el) => el.matches(':focus-visible'))
    const hovered = cells().find((el) => el.matches(':hover'))
    const target = mouseLast ? (hovered ?? focused) : (focused ?? hovered)
    if (!target) return
    event.preventDefault()
    fromKeyboard = target === focused
    renamingId.value = target.dataset.shortcutId!
  }

  const finishRename = (name: string | null) => {
    const shortcut = shortcutsStore.shortcuts.find((s) => s.id === renamingId.value)
    // 按回车或 Esc 收起时焦点还在输入框里；点别处、按 Tab 收起时已经离开了，不去抢
    const refocus = fromKeyboard && !!gridElement()?.contains(document.activeElement)
    renamingId.value = null
    if (!shortcut) return
    // 清空了等于没改
    if (name) void shortcutsStore.updateShortcut({ ...shortcut, name })
    if (!refocus) return
    void nextTick(() =>
      cells()
        .find((el) => el.dataset.shortcutId === shortcut.id)
        ?.focus(),
    )
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('pointermove', onPointerMove, { passive: true, capture: true })
    window.addEventListener('focusin', onFocusIn)
  })
  onUnmounted(() => {
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('pointermove', onPointerMove, { capture: true })
    window.removeEventListener('focusin', onFocusIn)
  })

  return { renamingId, finishRename }
}
