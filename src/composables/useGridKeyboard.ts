import { nextTick } from 'vue'
import type { Shortcut } from '../model/shortcuts'
import { useShortcutsStore } from '../stores/shortcuts'

interface GridKeyboardOptions {
  focusSearch: () => void
  deleteShortcut: (shortcut: Shortcut) => void
}

// 快捷方式网格的方向键、Home/End、Esc 回搜索框、Delete 删除
export function useGridKeyboard(gridElement: () => HTMLElement | null, options: GridKeyboardOptions) {
  const shortcutsStore = useShortcutsStore()

  // 网格里能聚焦的格子：快捷方式加最后的“添加”按钮（不算正在移除的）
  const gridItems = (): HTMLElement[] =>
    Array.from(
      gridElement()?.querySelectorAll<HTMLElement>(':scope > .shortcut-item-wrapper:not(.shortcut-leave-active)') ?? [],
    )

  const focusGridItem = (index: number) => {
    const items = gridItems()
    if (items.length === 0) return
    items[Math.min(Math.max(index, 0), items.length - 1)].focus()
  }

  // 一行有几格，按实际布局算
  const columnCount = (items: HTMLElement[]) => {
    if (items.length === 0) return 1
    const top = items[0].offsetTop
    const count = items.findIndex((el) => el.offsetTop !== top)
    return count === -1 ? items.length : count
  }

  const onGridKeydown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const items = gridItems()
    const index = items.indexOf(document.activeElement as HTMLElement)
    if (index === -1) return
    const cols = columnCount(items)
    let next: number | null = null

    switch (event.key) {
      case 'ArrowRight':
        next = Math.min(index + 1, items.length - 1)
        break
      case 'ArrowLeft':
        next = Math.max(index - 1, 0)
        break
      case 'ArrowDown':
        next = index + cols < items.length ? index + cols : index
        break
      case 'ArrowUp':
        if (index < cols) {
          event.preventDefault()
          options.focusSearch()
          return
        }
        next = index - cols
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = items.length - 1
        break
      case 'Escape':
        event.preventDefault()
        options.focusSearch()
        return
      case 'Delete':
      case 'Backspace': {
        const shortcut = shortcutsStore.shortcuts.find((s) => s.id === items[index].dataset.shortcutId)
        if (!shortcut) return
        event.preventDefault()
        options.deleteShortcut(shortcut)
        void nextTick(() => focusGridItem(index))
        return
      }
    }
    if (next !== null) {
      event.preventDefault()
      items[next].focus()
    }
  }

  return { focusGridItem, onGridKeydown }
}
