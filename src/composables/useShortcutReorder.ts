import { computed, nextTick, onUnmounted, reactive, watch, type Ref } from 'vue'
import { moveItem, useShortcutsStore, type Shortcut } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { findSiteSearchPattern } from '../data/siteSearch'
import { playChipMorph } from '../utils/chipMorph'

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
  order: string[] | null
  overSearch: boolean
}

// 浮起的副本。松手后副本自己飞回格子，拖动本身当场结束：
// 飞的这一小段里快捷方式列表照常能点、能悬停、能右键、能接着拖
export interface DragGhost {
  key: number
  id: string
  x: number
  y: number
  width: number
  height: number
  lifted: boolean
  landing: boolean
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
    order: null,
    overSearch: false,
  })

  // 正在拖的副本和还在飞回去的副本（连着拖几次时可能同时有几个在飞）
  const ghosts = reactive<DragGhost[]>([])
  let ghostKey = 0
  // 跟着指针的那个
  const liveGhost = (): DragGhost | null => ghosts.find((g) => !g.landing) ?? null
  const landTimers = new Map<number, ReturnType<typeof setTimeout>>()

  // 每帧按横向速度算一个目标角度，再慢慢追过去；指针停住时速度归零，自然回正
  const TILT_MAX = 6 // 度
  const TILT_PER_SPEED = 3.5 // 每 1px/ms 的横向速度倾斜多少度
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let tiltFrame = 0
  const runTilt = (ghost: DragGhost) => {
    cancelAnimationFrame(tiltFrame)
    ghost.tilt = 0
    if (reduceMotion.matches) return
    let lastX = ghost.x
    let lastT = performance.now()
    let speed = 0
    const step = (now: number) => {
      if (!drag.active || ghost.landing) return
      const dt = Math.max(now - lastT, 1)
      const v = (ghost.x - lastX) / dt
      lastX = ghost.x
      lastT = now
      speed = speed * 0.8 + v * 0.2
      const target = Math.max(-TILT_MAX, Math.min(TILT_MAX, speed * TILT_PER_SPEED))
      const next = ghost.tilt + (target - ghost.tilt) * 0.22
      ghost.tilt = Math.abs(next) < 0.05 && Math.abs(target) < 0.05 ? 0 : next
      tiltFrame = requestAnimationFrame(step)
    }
    tiltFrame = requestAnimationFrame(step)
  }

  const displayShortcuts = computed<Shortcut[]>(() => {
    if (!drag.order) return shortcutsStore.shortcuts
    const byId = new Map(shortcutsStore.shortcuts.map((s) => [s.id, s]))
    return drag.order.map((id) => byId.get(id)).filter((s): s is Shortcut => !!s)
  })

  const shortcutById = (id: string | null) => (id ? (shortcutsStore.shortcuts.find((s) => s.id === id) ?? null) : null)
  const draggedShortcut = computed(() => shortcutById(drag.id))

  // 副本还在往回飞的格子：先不显示，但照常接收点击、悬停和右键，副本落下时正好接上
  const landingIds = computed(() => new Set(ghosts.filter((g) => g.landing).map((g) => g.id)))

  let startX = 0
  let startY = 0
  let grabOffsetX = 0
  let grabOffsetY = 0
  let pendingEl: HTMLElement | null = null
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
    // 又拿起了一个还在往回飞的：那个副本不用再飞了，从这个格子重新浮起
    for (const g of ghosts.filter((g) => g.landing && g.id === shortcut.id)) removeGhost(g)
    const rect = el.getBoundingClientRect()
    grabOffsetX = startX - rect.left
    grabOffsetY = startY - rect.top
    drag.id = shortcut.id
    drag.order = shortcutsStore.shortcuts.map((s) => s.id)
    drag.active = true
    const ghost = reactive<DragGhost>({
      key: ++ghostKey,
      id: shortcut.id,
      x: rect.left,
      y: rect.top,
      width: el.offsetWidth,
      height: el.offsetHeight,
      lifted: false,
      landing: false,
      outside: false,
      tilt: 0,
    })
    ghosts.push(ghost)
    const live = ghosts[ghosts.length - 1]
    // 下一帧再加上浮起效果，让缩放和阴影有过渡
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!live.landing && ghosts.includes(live)) live.lifted = true
    }))
    runTilt(live)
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
    const ghost = liveGhost()
    if (!drag.active || !ghost) return
    ghost.x = x - grabOffsetX
    ghost.y = y - grabOffsetY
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

  function removeGhost(ghost: DragGhost) {
    const timer = landTimers.get(ghost.key)
    if (timer !== undefined) clearTimeout(timer)
    landTimers.delete(ghost.key)
    const index = ghosts.findIndex((g) => g.key === ghost.key)
    if (index !== -1) ghosts.splice(index, 1)
  }

  // 拖动当场结束，列表马上恢复正常
  const endDrag = () => {
    drag.active = false
    drag.order = null
    drag.id = null
    drag.overSearch = false
    cancelAnimationFrame(tiltFrame)
  }

  // 让飞回去的副本瞄准它格子现在的位置；格子没了就直接收掉
  const aim = (ghost: DragGhost) => {
    const slot = slotElement(ghost.id)
    if (!slot) return removeGhost(ghost)
    const r = layoutRect(slot)
    if (r.left === ghost.x && r.top === ghost.y && landTimers.has(ghost.key)) return
    ghost.x = r.left
    ghost.y = r.top
    // 过渡没正常收尾（被打断、标签页在后台）时的兜底
    const timer = landTimers.get(ghost.key)
    if (timer !== undefined) clearTimeout(timer)
    landTimers.set(ghost.key, setTimeout(() => removeGhost(ghost), LAND_DURATION + 80))
  }

  // 副本飞回 id 对应的格子
  const land = async () => {
    const ghost = liveGhost()
    endDrag()
    uiStore.setShortcutDragOverSearch(false)
    if (!ghost) return
    ghost.landing = true
    ghost.lifted = false
    // 松手：倾斜跟着落位动画一起回正（见 App.vue 的 .drag-ghost-tilt）
    ghost.tilt = 0
    await nextTick()
    if (ghosts.includes(ghost)) aim(ghost)
  }

  // 拖到搜索框上松手：副本变成站内搜索标签，格子里的原图标轻轻浮现回来。
  // 拖动当场结束，列表马上能用（和飞回格子一样）
  const morphIntoChip = async (urlTemplate: string) => {
    const ghost = liveGhost()
    endDrag()
    uiStore.setShortcutDragOverSearch(false)
    if (!ghost) return
    // 不再跟着指针；格子先继续空着，等形变接手
    ghost.landing = true
    const ghostEl = document.querySelector<HTMLElement>(`.drag-ghost[data-ghost-key="${ghost.key}"]`)
    uiStore.setMorphingSite(urlTemplate)
    await nextTick()
    const chip = Array.from(document.querySelectorAll<HTMLElement>('.site-search-chip')).find(
      (el) => el.dataset.site === urlTemplate,
    )
    const slot = slotElement(ghost.id)
    if (!ghostEl || !chip || reduceMotion.matches) {
      removeGhost(ghost)
      uiStore.setMorphingSite(null)
      return
    }
    const morph = playChipMorph(ghostEl, chip, ghost.tilt, () => {
      const index = uiStore.siteSearches.findIndex((site) => site.urlTemplate === urlTemplate)
      if (index !== -1) uiStore.removeSiteSearch(index)
      uiStore.setMorphingSite(null)
    })
    // 形变层已经接手，同一帧收掉副本，格子里的图标淡入回来
    removeGhost(ghost)
    if (typeof slot?.animate === 'function') slot.animate(
      [
        { opacity: 0, transform: 'scale(0.85)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: 280, delay: 120, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'backwards' },
    )
    await morph
    if (uiStore.morphingSite !== urlTemplate) return
    // 真标签直接换上：先关掉它自己的透明度过渡，不然会从 0 再淡入一遍
    chip.style.transition = 'none'
    uiStore.setMorphingSite(null)
    await nextTick()
    void chip.offsetWidth
    requestAnimationFrame(() => chip.style.removeProperty('transition'))
  }

  // 副本飞回去的路上格子又挪了（接着拖了别的、删了、加了）：改飞到新位置
  watch(
    displayShortcuts,
    () => {
      for (const g of ghosts) if (g.landing && landTimers.has(g.key)) aim(g)
    },
    { flush: 'post' },
  )

  const onGhostTransitionEnd = (event: TransitionEvent, ghost: DragGhost) => {
    if (ghost.landing && event.target === event.currentTarget && event.propertyName === 'transform') {
      removeGhost(ghost)
    }
  }

  const onPointerUp = (event: PointerEvent) => {
    cleanupListeners()
    if (!drag.active) return
    suppressNextClick()
    commit(event.clientX, event.clientY)
  }

  // 在页面里松手：排好顺序，或者在搜索框上松手进入站内搜索
  const commit = (x: number, y: number) => {
    updateOverSearch(x, y)
    if (drag.overSearch) {
      const shortcut = draggedShortcut.value
      const matched = shortcut ? findSiteSearchPattern(shortcut.url) : null
      // 加上了（或者本来就有）：副本就地形变成那个标签；满了或这个站不能站内搜索：照常飞回格子
      if (matched && uiStore.activateSiteSearch({ name: matched.name, urlTemplate: matched.urlTemplate })) {
        drag.order = null
        void morphIntoChip(matched.urlTemplate)
        return
      }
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
    if (!drag.active) return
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
    const ghost = liveGhost()
    if (ghost) ghost.outside = false
    if (outsideTimer !== undefined) clearTimeout(outsideTimer)
    outsideTimer = undefined
  }
  const maybeOutside = () => {
    if (outsideTimer !== undefined) clearTimeout(outsideTimer)
    outsideTimer = setTimeout(() => {
      // 离开窗口：副本先藏起来，顺序回到原样，回来时再接着排
      const ghost = liveGhost()
      if (!nativeDrag || !drag.active || !ghost) return
      ghost.outside = true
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
    if (!drag.active) return
    commit(event.clientX, event.clientY)
  }

  const onNativeDragEnd = () => {
    if (!nativeDrag) return
    // 放到了页面外（书签栏、别的窗口）或按了 Esc：快捷方式留在原位
    endNative()
    if (!drag.active) return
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
    const ghost = liveGhost()
    if (ghost) ghost.outside = false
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
    if (!dt || !el || drag.active) {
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
    for (const timer of landTimers.values()) clearTimeout(timer)
    landTimers.clear()
  })

  return {
    drag,
    ghosts,
    landingIds,
    displayShortcuts,
    draggedShortcut,
    shortcutById,
    onPointerDown,
    onDragStart,
    onGhostTransitionEnd,
  }
}
