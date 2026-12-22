import { computed, nextTick, onUnmounted, reactive, shallowRef, watch, type Ref } from 'vue'
import { moveItem, useShortcutsStore, type Shortcut } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { findSiteSearchPattern } from '../data/siteSearch'
import type { SubLink } from '../data/subLinks'
import { canTakeIn, pageLinkName, pageRelation } from '../model/siteMatch'
import { shortcutFromSubLink } from '../model/subLinkMoves'
import { playChipMorph } from '../utils/chipMorph'
import { useReadLaterAdd } from './useReadLaterAdd'
import { useSubLinkMoves } from './useSubLinkMoves'

// 鼠标按下后移动超过这个距离才算开始拖动，避免和点击冲突
const DRAG_THRESHOLD = 4
// 从右键菜单里拖子页面时放宽一点，免得点菜单时手一抖就成了拖
const LINK_DRAG_THRESHOLD = 8
// 254 停在同一个网站的图标上这么久，图标亮起来，松手就收进去；没亮就松手照旧是排到那个位置
const TAKE_IN_AFTER = 300
// 停在这种图标旁边（两个图标之间）这么久没动，才照常让位；手还在动就先不让，免得图标在瞄准的时候跑掉
const SETTLE_AFTER = 160
// 亮起来以后往外多留几像素，手稍微晃一下不会灭
const TAKE_IN_SLACK = 6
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
  // 松手会收进哪个图标（它正亮着）
  takeInId: string | null
  // 从菜单里拖出来的标签页能放进稍后读：open 是底部的架子出来了，over 是正停在架子上
  shelf: 'open' | 'over' | null
}

// 拖着的东西停在图标上、松手会怎样：图标上方的小标签
export interface DropHint {
  icon: string
  label: string
}

// 开着的标签页（网址已经去掉跟踪参数）
export interface OpenPage {
  id: number
  url: string
  title: string
}

// 从右键菜单里拖出来的子页面，或者开着的标签页（page）：先当成一个还没存下来的快捷方式
interface Incoming {
  sourceId: string
  link: SubLink
  page: OpenPage | null
  shortcut: Shortcut
  // 指针已经离开菜单（菜单这时关掉）。还在菜单里时只有副本跟着走，松手就当没拖过
  leftMenu: boolean
}

interface MenuAccess {
  visible: () => boolean
  close: () => void
}

// 浮起的副本。松手后副本自己飞回格子，拖动本身当场结束：
// 飞的这一小段里快捷方式列表照常能点、能悬停、能右键、能接着拖
export interface DragGhost {
  key: number
  id: string
  shortcut: Shortcut
  x: number
  y: number
  width: number
  height: number
  lifted: boolean
  landing: boolean
  outside: boolean
  // 199 拖动带惯性：副本随横向拖动速度轻轻倾斜（角度），停下或松手回正
  tilt: number
  // 从菜单里拖出来的：从小到大浮出来
  born: boolean
  // 正在缩进某个图标（收成子页面、放回去）或原地消失
  absorbing: boolean
}

// 用指针事件实现的拖拽排序：
// - 拖动时原位置留空，一个浮起的副本跟随指针
// - 指针经过其他快捷方式时实时重排，其余图标用 TransitionGroup 的 FLIP 动画让位
// - 松手后副本飞回新位置；拖到搜索框上松手则进入站内搜索，顺序不变
// - 拖到同一个网站的图标上停一下，图标亮起来，松手收成它的子页面
// - 右键菜单里的子页面和开着的标签页也能拖出来变成快捷方式；标签页还能放进底部的稍后读
// - 拖动中按 Esc 取消
export function useShortcutReorder(gridRef: Ref<HTMLElement | null>, menu?: MenuAccess) {
  const shortcutsStore = useShortcutsStore()
  const uiStore = useUiStore()
  const moves = useSubLinkMoves()
  const addToReadLater = useReadLaterAdd()

  const drag = reactive<DragState>({
    id: null,
    active: false,
    order: null,
    overSearch: false,
    takeInId: null,
    shelf: null,
  })
  const incoming = shallowRef<Incoming | null>(null)

  // 正在拖的副本和还在飞回去的副本（连着拖几次时可能同时有几个在飞）
  const ghosts = reactive<DragGhost[]>([])
  let ghostKey = 0
  // 跟着指针的那个
  const liveGhost = (): DragGhost | null => ghosts.find((g) => !g.landing && !g.absorbing) ?? null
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
      if (!drag.active || ghost.landing || ghost.absorbing) return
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
    if (incoming.value) byId.set(incoming.value.shortcut.id, incoming.value.shortcut)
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
  let pendingLink: { source: Shortcut; link: SubLink; page: OpenPage | null } | null = null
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
    gridElement()?.querySelector<HTMLElement>(`[data-shortcut-id="${CSS.escape(id)}"]:not(.shortcut-leave-active)`) ?? null

  const cellAt = (x: number, y: number): HTMLElement | null => {
    for (const child of Array.from(gridElement()?.children ?? []) as HTMLElement[]) {
      // 正在淡出的不算，它已经不占位置了
      if (child.classList.contains('shortcut-leave-active')) continue
      const r = layoutRect(child)
      if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) return child
    }
    return null
  }

  // 拖着的那一项排到 index；从菜单里拖出来、还没进网格的就插进去
  const reorderTo = (index: number) => {
    if (!drag.order || !drag.id || index === -1) return
    const current = drag.order.indexOf(drag.id)
    if (current === -1) drag.order = [...drag.order.slice(0, index), drag.id, ...drag.order.slice(index)]
    else if (index !== current) drag.order = moveItem(drag.order, current, index)
  }

  // 指针在 cell 上时应该排到第几。“添加”按钮上：放到最后
  const indexOfCell = (cell: HTMLElement): number => {
    if (!drag.order || !drag.id) return -1
    const id = cell.dataset.shortcutId
    if (id) return drag.order.indexOf(id)
    return drag.order.includes(drag.id) ? drag.order.length - 1 : drag.order.length
  }

  // --- 254 收进图标：只有同一个网站的图标才接，别的图标照旧一碰就让位 ---
  let takers = new Set<string>()
  let hover: { id: string; zone: 'icon' | 'gap'; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null

  const clearHover = () => {
    if (hover) clearTimeout(hover.timer)
    hover = null
    drag.takeInId = null
  }

  const settleAt = (id: string) => {
    clearHover()
    reorderTo(drag.order?.indexOf(id) ?? -1)
  }

  // 看得见的那个图标方块的中心在不在 cell 的图标方块里。副本和格子一样大，图标在里面的位置也一样
  const isOnIcon = (cell: HTMLElement, slack: number): boolean => {
    const icon = cell.querySelector<HTMLElement>('.shortcut-icon-container')
    const ghost = liveGhost()
    if (!icon || !ghost) return false
    const r = layoutRect(cell)
    return (
      Math.abs(ghost.x - r.left) <= icon.offsetWidth / 2 + slack && Math.abs(ghost.y - r.top) <= icon.offsetHeight / 2 + slack
    )
  }

  const hoverTaker = (cell: HTMLElement, id: string, x: number, y: number) => {
    const zone = isOnIcon(cell, drag.takeInId === id ? TAKE_IN_SLACK : 0) ? 'icon' : 'gap'
    if (hover?.id === id && hover.zone === zone && (zone === 'icon' || Math.hypot(x - hover.x, y - hover.y) < 3)) return
    clearHover()
    const timer =
      zone === 'icon'
        ? setTimeout(() => {
            drag.takeInId = id
          }, TAKE_IN_AFTER)
        : setTimeout(() => settleAt(id), SETTLE_AFTER)
    hover = { id, zone, x, y, timer }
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
    lift(shortcut, { x: rect.left, y: rect.top, width: el.offsetWidth, height: el.offsetHeight }, false)
    takers = new Set(shortcutsStore.shortcuts.filter((s) => canTakeIn(s, shortcut)).map((s) => s.id))
  }

  // 从右键菜单里拖出一个子页面或标签页：副本是它变成快捷方式以后的样子，图标正好在指针下面
  const beginLinkDrag = ({ source, link, page }: NonNullable<typeof pendingLink>) => {
    const cell = slotElement(source.id) ?? (gridElement()?.firstElementChild as HTMLElement | null)
    if (!cell) return cleanupListeners()
    const icon = cell.querySelector<HTMLElement>('.shortcut-icon-container')
    grabOffsetX = icon ? icon.offsetLeft + icon.offsetWidth / 2 : cell.offsetWidth / 2
    grabOffsetY = icon ? icon.offsetTop + icon.offsetHeight / 2 : cell.offsetHeight / 2
    const shortcut = shortcutFromSubLink(source, link, crypto.randomUUID())
    incoming.value = { sourceId: source.id, link, page, shortcut, leftMenu: false }
    lift(
      shortcut,
      { x: startX - grabOffsetX, y: startY - grabOffsetY, width: cell.offsetWidth, height: cell.offsetHeight },
      true,
    )
    // 子页面停回原来的图标上松手就是放回去；同一个网站的别的图标也能直接收。
    // 标签页本来就没存在哪个图标里，还没有这个子页面的图标都能收
    const takes = (s: Shortcut) =>
      page ? canTakeIn(s, shortcut) && pageRelation(s, link.url) === 'none' : s.id === source.id || canTakeIn(s, shortcut)
    takers = new Set(shortcutsStore.shortcuts.filter(takes).map((s) => s.id))
  }

  const lift = (shortcut: Shortcut, box: { x: number; y: number; width: number; height: number }, born: boolean) => {
    drag.id = shortcut.id
    drag.order = shortcutsStore.shortcuts.map((s) => s.id)
    drag.active = true
    const ghost = reactive<DragGhost>({
      key: ++ghostKey,
      id: shortcut.id,
      shortcut,
      ...box,
      lifted: false,
      landing: false,
      outside: false,
      tilt: 0,
      born,
      absorbing: false,
    })
    ghosts.push(ghost)
    const live = ghosts[ghosts.length - 1]
    // 下一帧再加上浮起效果，让缩放和阴影有过渡
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!live.landing && !live.absorbing && ghosts.includes(live)) live.lifted = true
    }))
    runTilt(live)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!drag.active && pendingLink) {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < LINK_DRAG_THRESHOLD) return
      beginLinkDrag(pendingLink)
      if (!drag.active) return
    } else if (!drag.active) {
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
    const link = incoming.value
    if (link) {
      if (!link.leftMenu) {
        if (isInMenu(x, y)) return
        link.leftMenu = true
        menu?.close()
      }
      if (link.page) drag.shelf = isOverShelf(x, y) ? 'over' : 'open'
      if (drag.shelf === 'over' || !isOverGrid(x, y)) {
        // 拖到网格外面：让出来的空位合上
        clearHover()
        if (drag.order?.includes(link.shortcut.id)) drag.order = drag.order.filter((id) => id !== link.shortcut.id)
        return
      }
    } else {
      updateOverSearch(x, y)
    }
    if (drag.overSearch || !drag.order || !drag.id) return clearHover()
    const cell = cellAt(x, y)
    if (!cell) {
      clearHover()
      // 从菜单里拖到最后一行的空处：放到最后
      const last = gridElement()?.lastElementChild as HTMLElement | null
      if (link && last && !drag.order.includes(drag.id)) {
        const r = layoutRect(last)
        if (x >= r.right && y >= r.top) reorderTo(drag.order.length)
      }
      return
    }
    const id = cell.dataset.shortcutId
    if (id && id !== drag.id && takers.has(id)) return hoverTaker(cell, id, x, y)
    clearHover()
    reorderTo(indexOfCell(cell))
  }

  const isInMenu = (x: number, y: number): boolean => {
    const r = menu?.visible() ? document.querySelector('.context-menu-content')?.getBoundingClientRect() : null
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }

  const isOverGrid = (x: number, y: number): boolean => {
    const r = gridElement()?.getBoundingClientRect()
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }

  const isOverShelf = (x: number, y: number): boolean => !!document.elementFromPoint(x, y)?.closest('.read-later')

  // 从菜单里拖着时菜单自己关了（按了 Esc）：不拖了
  if (menu) {
    watch(menu.visible, (visible) => {
      if (!visible && incoming.value && !incoming.value.leftMenu) cancel()
    })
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
    clearHover()
    takers = new Set()
    incoming.value = null
    drag.active = false
    drag.order = null
    drag.id = null
    drag.overSearch = false
    drag.shelf = null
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

  // 副本缩进 id 对应的图标里；没有 id（在菜单里就松了手、放进了稍后读）时原地缩小消失
  const absorb = async (id: string | null) => {
    const ghost = liveGhost()
    endDrag()
    uiStore.setShortcutDragOverSearch(false)
    if (!ghost) return
    ghost.absorbing = true
    ghost.lifted = false
    ghost.tilt = 0
    landTimers.set(ghost.key, setTimeout(() => removeGhost(ghost), LAND_DURATION))
    if (!id) return
    // 等列表排好再量：收进来的那个走了以后，图标可能往前挪了一格
    await nextTick()
    const slot = slotElement(id)
    if (!slot || !ghosts.includes(ghost)) return
    const r = layoutRect(slot)
    ghost.x = r.left
    ghost.y = r.top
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
    const link = incoming.value
    if (!link) updateOverSearch(x, y)
    if (link?.page && drag.shelf === 'over') {
      void addToReadLater(link.page.url, link.page.title)
      void absorb(null)
      return
    }
    const taker = drag.overSearch ? null : drag.takeInId
    if (taker) {
      if (link?.page) moves.addPageInto(taker, link.link)
      else if (link) moves.moveInto(link.sourceId, taker, link.link)
      else if (drag.id) moves.takeIn(taker, drag.id)
      drag.order = null
      void absorb(taker)
      return
    }
    // 停在同一个网站的图标上、还没亮就松手：照旧排到那个位置
    if (hover && !drag.overSearch) settleAt(hover.id)
    if (link) {
      const order = drag.order
      const added =
        !!order?.includes(link.shortcut.id) &&
        (link.page ? moves.addPage(link.shortcut, order) : moves.takeOut(link.sourceId, link.link, link.shortcut, order))
      if (!added) return cancel()
      drag.order = null
      void land()
      return
    }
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
    const link = incoming.value
    drag.order = null
    // 从菜单里拖出来的没有格子可回：缩回它原来的图标
    if (link) void absorb(link.leftMenu ? link.sourceId : null)
    else void land()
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
    pendingLink = null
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
      clearHover()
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

  // 在右键菜单的子页面或标签页上按下左键，拖动一点就从菜单里拿出来
  const pressInMenu = (event: PointerEvent, source: Shortcut, link: SubLink, page: OpenPage | null) => {
    if (event.button !== 0 || event.pointerType === 'touch' || drag.active) return
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    pendingLink = { source, link, page }
    startX = event.clientX
    startY = event.clientY
    addListeners()
  }

  const onSubLinkPointerDown = (event: PointerEvent, source: Shortcut, link: SubLink) =>
    pressInMenu(event, source, link, null)
  // 名字和工具栏里“加成子页面”取的一样：网页标题去掉网站名，不超过 16 个字
  const onOpenPagePointerDown = (event: PointerEvent, source: Shortcut, page: OpenPage) =>
    pressInMenu(event, source, { name: pageLinkName(page.url, page.title, [source.name]), url: page.url }, page)

  onUnmounted(() => {
    endNative()
    cleanupListeners()
    clearHover()
    for (const timer of landTimers.values()) clearTimeout(timer)
    landTimers.clear()
  })

  // 拖着的东西停在 id 这个图标上时，图标上写的字
  const dropHintFor = (id: string): DropHint | null => {
    if (drag.takeInId !== id) return null
    const link = incoming.value
    if (link?.page) return { icon: 'link', label: '加成子页面' }
    return { icon: 'link', label: link?.sourceId === id ? '放回去' : '收成子页面' }
  }
  // 菜单里正被拖出去的那一项：子页面认网址，标签页认编号
  const draggedLinkUrl = computed(() => (incoming.value && !incoming.value.page ? incoming.value.link.url : null))
  const draggedTabId = computed(() => incoming.value?.page?.id ?? null)

  return {
    drag,
    dropHintFor,
    draggedLinkUrl,
    draggedTabId,
    onSubLinkPointerDown,
    onOpenPagePointerDown,
    ghosts,
    landingIds,
    displayShortcuts,
    draggedShortcut,
    onPointerDown,
    onDragStart,
    onGhostTransitionEnd,
  }
}
