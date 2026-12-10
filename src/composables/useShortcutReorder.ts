import { computed, nextTick, onUnmounted, reactive, type Ref } from 'vue'
import { moveItem, useShortcutsStore, type Shortcut } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { findSiteSearchPattern } from '../data/siteSearch'

// 鼠标按下后移动超过这个距离才算开始拖动，避免和点击冲突
const DRAG_THRESHOLD = 4
// 落位动画的兜底时长（毫秒），和 CSS 里的过渡时长一致
const LAND_DURATION = 320

interface DragState {
  id: string | null
  active: boolean
  lifted: boolean
  landing: boolean
  order: string[] | null
  x: number
  y: number
  width: number
  height: number
  overSearch: boolean
}

// 用指针事件实现的拖拽排序：
// - 拖动时原位置留空，一个浮起的副本跟随指针
// - 指针经过其他快捷方式时实时重排，其余图标用 TransitionGroup 的 FLIP 动画让位
// - 松手后副本飞回新位置；拖到搜索框上松手则进入站内搜索，顺序不变
// - 拖动中按 Esc 取消
export function useShortcutReorder(gridRef: Ref<HTMLElement | null>) {
  const shortcutsStore = useShortcutsStore()
  const uiStore = useUiStore()

  const drag = reactive<DragState>({
    id: null,
    active: false,
    lifted: false,
    landing: false,
    order: null,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    overSearch: false,
  })

  const displayShortcuts = computed<Shortcut[]>(() => {
    if (!drag.order) return shortcutsStore.shortcuts
    const byId = new Map(shortcutsStore.shortcuts.map((s) => [s.id, s]))
    return drag.order.map((id) => byId.get(id)).filter((s): s is Shortcut => !!s)
  })

  const draggedShortcut = computed(() =>
    drag.id ? (shortcutsStore.shortcuts.find((s) => s.id === drag.id) ?? null) : null,
  )

  let startX = 0
  let startY = 0
  let grabOffsetX = 0
  let grabOffsetY = 0
  let pendingEl: HTMLElement | null = null
  let landTimer: ReturnType<typeof setTimeout> | undefined

  const gridElement = (): HTMLElement | null => {
    const value = gridRef.value as unknown
    if (value instanceof HTMLElement) return value
    // TransitionGroup 的 ref 是组件实例
    const el = (value as { $el?: unknown } | null)?.$el
    return el instanceof HTMLElement ? el : null
  }

  // 用 offsetLeft/offsetTop 取格子的布局位置，不受 FLIP 动画中的 transform 影响
  const layoutRect = (el: HTMLElement) => {
    const grid = gridElement()
    const gridRect = grid?.getBoundingClientRect()
    const left = (gridRect?.left ?? 0) + el.offsetLeft
    const top = (gridRect?.top ?? 0) + el.offsetTop
    return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight }
  }

  const slotElement = (id: string): HTMLElement | null =>
    gridElement()?.querySelector<HTMLElement>(`[data-shortcut-id="${CSS.escape(id)}"]`) ?? null

  const targetIndexAt = (x: number, y: number): number | null => {
    const grid = gridElement()
    if (!grid || !drag.order) return null
    for (const child of Array.from(grid.children) as HTMLElement[]) {
      const r = layoutRect(child)
      if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue
      const id = child.dataset.shortcutId
      if (id) return drag.order.indexOf(id)
      // 指针在“添加”按钮上：放到最后
      return drag.order.length - 1
    }
    return null
  }

  const updateOverSearch = (x: number, y: number) => {
    const hit = document.elementFromPoint(x, y)
    drag.overSearch = !!hit?.closest('.search-box-wrapper')
    uiStore.setShortcutDragOverSearch(drag.overSearch)
  }

  const beginDrag = (el: HTMLElement, shortcut: Shortcut) => {
    const rect = el.getBoundingClientRect()
    grabOffsetX = startX - rect.left
    grabOffsetY = startY - rect.top
    drag.id = shortcut.id
    drag.order = shortcutsStore.shortcuts.map((s) => s.id)
    drag.width = el.offsetWidth
    drag.height = el.offsetHeight
    drag.x = rect.left
    drag.y = rect.top
    drag.active = true
    drag.lifted = false
    drag.landing = false
    // 下一帧再加上浮起效果，让缩放和阴影有过渡
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (drag.active && !drag.landing) drag.lifted = true
    }))
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!drag.active) {
      if (!pendingEl) return
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < DRAG_THRESHOLD) return
      const shortcut = shortcutsStore.shortcuts.find((s) => s.id === pendingEl?.dataset.shortcutId)
      if (!shortcut) return cleanupListeners()
      beginDrag(pendingEl, shortcut)
    }
    if (drag.landing) return
    drag.x = event.clientX - grabOffsetX
    drag.y = event.clientY - grabOffsetY
    updateOverSearch(event.clientX, event.clientY)
    if (drag.overSearch || !drag.order || !drag.id) return
    const target = targetIndexAt(event.clientX, event.clientY)
    const current = drag.order.indexOf(drag.id)
    if (target !== null && target !== -1 && target !== current) {
      drag.order = moveItem(drag.order, current, target)
    }
  }

  // 拖动结束时浏览器还会补发一次 click，拦掉它，免得打开链接
  const suppressNextClick = () => {
    const stop = (event: MouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0)
  }

  const finish = () => {
    if (landTimer !== undefined) clearTimeout(landTimer)
    landTimer = undefined
    drag.active = false
    drag.lifted = false
    drag.landing = false
    drag.order = null
    drag.id = null
    drag.overSearch = false
  }

  // 副本飞回 id 对应的格子
  const land = async () => {
    drag.landing = true
    drag.lifted = false
    drag.overSearch = false
    uiStore.setShortcutDragOverSearch(false)
    await nextTick()
    const slot = drag.id ? slotElement(drag.id) : null
    if (!slot) return finish()
    const r = layoutRect(slot)
    drag.x = r.left
    drag.y = r.top
    landTimer = setTimeout(finish, LAND_DURATION + 80)
  }

  const onGhostTransitionEnd = (event: TransitionEvent) => {
    if (drag.landing && event.target === event.currentTarget && event.propertyName === 'transform') {
      finish()
    }
  }

  const onPointerUp = (event: PointerEvent) => {
    cleanupListeners()
    if (!drag.active || drag.landing) return
    suppressNextClick()
    updateOverSearch(event.clientX, event.clientY)
    if (drag.overSearch) {
      const shortcut = draggedShortcut.value
      const matched = shortcut ? findSiteSearchPattern(shortcut.url) : null
      if (matched) uiStore.activateSiteSearch({ name: matched.name, urlTemplate: matched.urlTemplate })
    } else if (drag.order) {
      shortcutsStore.reorderShortcuts(drag.order)
    }
    // 存好后显示 store 里的顺序（保存失败时也会自动回到原来的顺序）
    drag.order = null
    void land()
  }

  const cancel = () => {
    cleanupListeners()
    if (!drag.active || drag.landing) return
    drag.order = null
    void land()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && drag.active) {
      event.preventDefault()
      event.stopPropagation()
      cancel()
    }
  }

  const addListeners = () => {
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', cancel)
  }

  function cleanupListeners() {
    pendingEl = null
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('blur', cancel)
  }

  const onPointerDown = (event: PointerEvent) => {
    // 只处理鼠标和触控笔的主键；触摸屏保持原样，方便滚动
    if (event.button !== 0 || event.pointerType === 'touch' || drag.active) return
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    pendingEl = event.currentTarget as HTMLElement
    startX = event.clientX
    startY = event.clientY
    addListeners()
  }

  onUnmounted(() => {
    cleanupListeners()
    if (landTimer !== undefined) clearTimeout(landTimer)
  })

  return { drag, displayShortcuts, draggedShortcut, onPointerDown, onGhostTransitionEnd }
}
