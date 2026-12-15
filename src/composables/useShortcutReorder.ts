import { computed, nextTick, onUnmounted, reactive, type Ref } from 'vue'
import { moveItem, useShortcutsStore, type Shortcut } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { findSiteSearchPattern } from '../data/siteSearch'

// 鼠标按下后移动超过这个距离才算开始拖动，避免和点击冲突
const DRAG_THRESHOLD = 4
// 落位动画的兜底时长（毫秒），和 CSS 里的过渡时长一致
const LAND_DURATION = 320
// 站内拖快捷方式时带上的标记，页面里的其他放置处据此认出它
export const SHORTCUT_DRAG_TYPE = 'application/x-dotab-shortcut'
// 拖动离开页面里最后一个元素后，这么久没再进来就当作出了窗口
const OUTSIDE_AFTER = 80

// 浏览器自带的拖动图像换成透明的，页面里继续用自己的浮起副本
const blankImage = typeof Image === 'undefined' ? null : new Image()
if (blankImage) blankImage.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] ?? ch)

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
  outside: boolean
  // 199 拖动带惯性：副本随横向拖动速度轻轻倾斜（角度），停下或松手回正
  tilt: number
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
    outside: false,
    tilt: 0,
  })

  // 每帧按横向速度算一个目标角度，再慢慢追过去；指针停住时速度归零，自然回正
  const TILT_MAX = 6 // 度
  const TILT_PER_SPEED = 3.5 // 每 1px/ms 的横向速度倾斜多少度
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let tiltFrame = 0
  const runTilt = () => {
    cancelAnimationFrame(tiltFrame)
    drag.tilt = 0
    if (reduceMotion.matches) return
    let lastX = drag.x
    let lastT = performance.now()
    let speed = 0
    const step = (now: number) => {
      if (!drag.active || drag.landing) return
      const dt = Math.max(now - lastT, 1)
      const v = (drag.x - lastX) / dt
      lastX = drag.x
      lastT = now
      speed = speed * 0.8 + v * 0.2
      const target = Math.max(-TILT_MAX, Math.min(TILT_MAX, speed * TILT_PER_SPEED))
      const next = drag.tilt + (target - drag.tilt) * 0.22
      drag.tilt = Math.abs(next) < 0.05 && Math.abs(target) < 0.05 ? 0 : next
      tiltFrame = requestAnimationFrame(step)
    }
    tiltFrame = requestAnimationFrame(step)
  }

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
  // 浏览器原生拖动（能拖到书签栏、别的窗口和应用里）进行中
  let nativeDrag = false
  let outsideTimer: ReturnType<typeof setTimeout> | undefined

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
    runTilt()
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!drag.active) {
      if (!pendingEl) return
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < DRAG_THRESHOLD) return
      const shortcut = shortcutsStore.shortcuts.find((s) => s.id === pendingEl?.dataset.shortcutId)
      if (!shortcut) return cleanupListeners()
      beginDrag(pendingEl, shortcut)
    }
    moveTo(event.clientX, event.clientY)
  }

  const moveTo = (x: number, y: number) => {
    if (drag.landing) return
    drag.x = x - grabOffsetX
    drag.y = y - grabOffsetY
    updateOverSearch(x, y)
    if (drag.overSearch || !drag.order || !drag.id) return
    const target = targetIndexAt(x, y)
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
    drag.tilt = 0
    cancelAnimationFrame(tiltFrame)
  }

  // 副本飞回 id 对应的格子
  const land = async () => {
    drag.landing = true
    drag.lifted = false
    // 松手：倾斜跟着落位动画一起回正（见 App.vue 的 .drag-ghost-tilt）
    drag.tilt = 0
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
    commit(event.clientX, event.clientY)
  }

  // 在页面里松手：排好顺序，或者在搜索框上松手进入站内搜索
  const commit = (x: number, y: number) => {
    updateOverSearch(x, y)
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
    // 原生拖动开始时浏览器会发 pointercancel，这时交给原生拖动接着走
    if (nativeDrag) return
    cleanupListeners()
    if (!drag.active || drag.landing) return
    drag.order = null
    void land()
  }

  // 原生拖动开始时浏览器先发 pointercancel 还是先发 dragstart 不一定，晚一拍再判断
  const onPointerCancel = () => {
    setTimeout(() => {
      if (!nativeDrag) cancel()
    }, 0)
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
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', cancel)
  }

  function cleanupListeners() {
    pendingEl = null
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    window.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('blur', cancel)
  }

  // --- 原生拖动：带着真链接，能放到书签栏、别的窗口和应用里；页面里看起来和指针拖动一样 ---
  const isOwnDrag = (event: DragEvent) => nativeDrag && !!event.dataTransfer?.types.includes(SHORTCUT_DRAG_TYPE)

  let depth = 0
  const markInside = () => {
    drag.outside = false
    if (outsideTimer !== undefined) clearTimeout(outsideTimer)
    outsideTimer = undefined
  }
  const maybeOutside = () => {
    if (outsideTimer !== undefined) clearTimeout(outsideTimer)
    outsideTimer = setTimeout(() => {
      // 离开窗口：副本先藏起来，顺序回到原样，回来时再接着排
      if (!nativeDrag || drag.landing) return
      drag.outside = true
      drag.overSearch = false
      uiStore.setShortcutDragOverSearch(false)
      drag.order = shortcutsStore.shortcuts.map((s) => s.id)
    }, OUTSIDE_AFTER)
  }

  const onNativeDragOver = (event: DragEvent) => {
    if (!isOwnDrag(event)) return
    event.preventDefault()
    event.stopPropagation()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    markInside()
    moveTo(event.clientX, event.clientY)
  }

  const onNativeDrop = (event: DragEvent) => {
    if (!isOwnDrag(event)) return
    event.preventDefault()
    event.stopPropagation()
    endNative()
    if (!drag.active || drag.landing) return
    commit(event.clientX, event.clientY)
  }

  const onNativeDragEnd = () => {
    if (!nativeDrag) return
    // 放到了页面外（书签栏、别的窗口）或按了 Esc：快捷方式留在原位
    endNative()
    if (!drag.active || drag.landing) return
    drag.order = null
    void land()
  }

  // 拖动中页面里别的放置处（链接落点、稍后读、搜索框）都不响应自己的快捷方式
  const onNativeDragEnter = (event: DragEvent) => {
    if (!isOwnDrag(event)) return
    event.stopPropagation()
    depth++
    markInside()
  }
  const onNativeDragLeave = (event: DragEvent) => {
    if (!isOwnDrag(event)) return
    event.stopPropagation()
    depth = Math.max(depth - 1, 0)
    if (depth === 0) maybeOutside()
  }

  function endNative() {
    nativeDrag = false
    drag.outside = false
    if (outsideTimer !== undefined) clearTimeout(outsideTimer)
    outsideTimer = undefined
    window.removeEventListener('dragover', onNativeDragOver, true)
    window.removeEventListener('drop', onNativeDrop, true)
    window.removeEventListener('dragenter', onNativeDragEnter, true)
    window.removeEventListener('dragleave', onNativeDragLeave, true)
    window.removeEventListener('dragend', onNativeDragEnd, true)
  }

  const onDragStart = (event: DragEvent, shortcut: Shortcut) => {
    const dt = event.dataTransfer
    const el = event.currentTarget as HTMLElement | null
    if (!dt || !el || drag.landing) {
      event.preventDefault()
      return
    }
    dt.effectAllowed = 'copyMove'
    dt.setData('text/uri-list', shortcut.url)
    dt.setData('text/plain', shortcut.url)
    dt.setData('text/x-moz-url', `${shortcut.url}\n${shortcut.name}`)
    dt.setData('text/html', `<a href="${escapeHtml(shortcut.url)}">${escapeHtml(shortcut.name)}</a>`)
    dt.setData(SHORTCUT_DRAG_TYPE, shortcut.id)
    if (blankImage) dt.setDragImage(blankImage, 0, 0)
    nativeDrag = true
    // 指针拖动的监听交给原生拖动；还没过门槛时从这里开始
    const start = { x: startX, y: startY }
    const pending = pendingEl
    cleanupListeners()
    if (!drag.active) {
      if (pending !== el) {
        startX = event.clientX
        startY = event.clientY
      } else {
        startX = start.x
        startY = start.y
      }
      beginDrag(el, shortcut)
    }
    window.addEventListener('dragover', onNativeDragOver, true)
    window.addEventListener('drop', onNativeDrop, true)
    window.addEventListener('dragenter', onNativeDragEnter, true)
    window.addEventListener('dragleave', onNativeDragLeave, true)
    window.addEventListener('dragend', onNativeDragEnd, true)
    depth = 0
    markInside()
  }

  const onPointerDown = (event: PointerEvent) => {
    // 只处理鼠标和触控笔的主键；触摸屏保持原样，方便滚动
    if (event.button !== 0 || event.pointerType === 'touch' || drag.active) return
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    pendingEl = event.currentTarget as HTMLElement
    startX = event.clientX
    startY = event.clientY
    // 鼠标拖可拖出的快捷方式时走原生拖动（在 dragstart 里接手），指针这边只记下按下的位置
    if (event.pointerType === 'mouse' && pendingEl.draggable) {
      const forget = () => {
        if (!nativeDrag) pendingEl = null
      }
      window.addEventListener('pointerup', forget, { once: true })
      return
    }
    addListeners()
  }

  onUnmounted(() => {
    endNative()
    cleanupListeners()
    if (landTimer !== undefined) clearTimeout(landTimer)
  })

  return { drag, displayShortcuts, draggedShortcut, onPointerDown, onDragStart, onGhostTransitionEnd }
}
