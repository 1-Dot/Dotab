import { onUnmounted, ref, shallowRef } from 'vue'
import { suppressNextClick } from '../utils/suppressClick'

// 按下后移动超过这个距离才算拖，免得点一下时手一抖就成了拖
const THRESHOLD = 8
// 指针越过边框这么多才算拖出去：往旁边歪一点没关系；上下排时冲过头更常见，放得更宽
const LEAVE_X = 20
const LEAVE_Y = 48
// 离滚动区域的上下边缘这么近时自己滚，越靠外滚得越快（每帧最多这么多像素）
const EDGE = 40
const SCROLL_MAX = 12
// 松手后那一行还盖在别的行上面这么久，等它落进位置（比 CSS 里的过渡长一点）
const SETTLE = 260

interface ListSortOptions {
  // 列表所在的、位置固定的容器（行的位置相对它量），拖出去也是以它为界
  root: () => HTMLElement | null
  // 能排的几行，按现在的顺序
  rows: () => HTMLElement[]
  // 松手时换了位置
  onSort: (from: number, to: number) => void
  // 拖到容器外面：不排了，交给它接着处理（右键菜单里的子页面拖出去变成快捷方式）
  onLeave?: (event: PointerEvent, index: number) => void
  // 行多了会滚动的容器
  scroller?: () => HTMLElement | null
}

// 一列里按住一行上下拖着换位置（右键菜单里的子页面、子页面对话框里的行）：
// - 拿起来的那一行跟着指针上下走，不出这一列；经过的行当场让开
// - 拖的时候不动数据，只用 --shift 挪位置（行里面看得见的那一块写 translate: var(--shift, none)），
//   松手才真的换顺序。行的 TransitionGroup 负责从松手的地方滑进新位置，两边的过渡时长和曲线要一样
// - Esc 取消
export function useListSort(options: ListSortOptions) {
  const sorting = shallowRef<{ index: number; to: number; shift: number } | null>(null)
  // 盖在别的行上面的那一行：拖着的，和刚松手、正滑进位置的
  const raised = ref<number | null>(null)
  let press: { index: number; x: number; y: number } | null = null
  // 每一行原来的位置
  let slots: number[] = []
  let originY = 0
  let originScroll = 0
  let pointerY = 0
  let scrollFrame = 0
  let settleTimer: ReturnType<typeof setTimeout> | undefined

  const topOf = (el: HTMLElement): number => {
    const root = options.root()
    let top = 0
    for (let node: HTMLElement | null = el; node && node !== root; node = node.offsetParent as HTMLElement | null) {
      top += node.offsetTop
    }
    return top
  }
  const scrollTop = () => options.scroller?.()?.scrollTop ?? 0

  const start = (event: PointerEvent, index: number) => {
    if (event.button !== 0 || event.pointerType === 'touch' || press) return
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    press = { index, x: event.clientX, y: event.clientY }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', onKeyDown, true)
  }

  function stop() {
    press = null
    sorting.value = null
    cancelAnimationFrame(scrollFrame)
    scrollFrame = 0
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('blur', cancel)
    window.removeEventListener('keydown', onKeyDown, true)
  }

  const raise = (index: number, settle: boolean) => {
    clearTimeout(settleTimer)
    raised.value = index
    if (settle) settleTimer = setTimeout(() => (raised.value = null), SETTLE)
  }

  const isOutside = (event: PointerEvent): boolean => {
    const r = options.root()?.getBoundingClientRect()
    if (!r) return true
    return (
      event.clientX < r.left - LEAVE_X ||
      event.clientX > r.right + LEAVE_X ||
      event.clientY < r.top - LEAVE_Y ||
      event.clientY > r.bottom + LEAVE_Y
    )
  }

  function onMove(event: PointerEvent) {
    if (!press) return
    if (!sorting.value) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < THRESHOLD) return
      slots = options.rows().map(topOf)
      if (press.index >= slots.length) return stop()
      // 从过门槛的这一刻算起，那一行不会一下子跳过去
      originY = event.clientY
      originScroll = scrollTop()
      sorting.value = { index: press.index, to: press.index, shift: 0 }
      raise(press.index, false)
    }
    if (options.onLeave && isOutside(event)) {
      const { index } = press
      stop()
      raised.value = null
      options.onLeave(event, index)
      return
    }
    pointerY = event.clientY
    follow()
    if (!scrollFrame) scrollNearEdge()
  }

  // 拖着的那一行最多能挪到哪儿：第一行和最后一行的位置
  const limits = (index: number) => ({ min: slots[0] - slots[index], max: slots[slots.length - 1] - slots[index] })

  const follow = () => {
    if (!press) return
    const { index } = press
    const { min, max } = limits(index)
    const shift = Math.min(max, Math.max(min, pointerY - originY + scrollTop() - originScroll))
    const top = slots[index] + shift
    let to = index
    slots.forEach((slot, i) => {
      if (Math.abs(slot - top) < Math.abs(slots[to] - top)) to = i
    })
    sorting.value = { index, to, shift }
  }

  const scrollNearEdge = () => {
    scrollFrame = 0
    const box = options.scroller?.()
    const now = sorting.value
    if (!box || !now) return
    const r = box.getBoundingClientRect()
    const over = pointerY < r.top + EDGE ? pointerY - r.top - EDGE : pointerY > r.bottom - EDGE ? pointerY - r.bottom + EDGE : 0
    const { min, max } = limits(now.index)
    if (!over || (over < 0 ? now.shift <= min : now.shift >= max)) return
    const before = box.scrollTop
    box.scrollTop = before + Math.sign(over) * Math.min(SCROLL_MAX, Math.ceil(Math.abs(over) * 0.3))
    if (box.scrollTop === before) return
    follow()
    scrollFrame = requestAnimationFrame(scrollNearEdge)
  }

  function onUp() {
    const now = sorting.value
    stop()
    if (!now) return
    suppressNextClick()
    raise(now.to, true)
    if (now.to !== now.index) options.onSort(now.index, now.to)
  }

  function cancel() {
    const now = sorting.value
    stop()
    if (now) raise(now.index, true)
  }

  // 只取消这次拖动，不关掉对话框
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !sorting.value) return
    event.preventDefault()
    event.stopImmediatePropagation()
    cancel()
  }

  onUnmounted(() => {
    stop()
    clearTimeout(settleTimer)
  })

  const rowClass = (index: number) => ({
    'is-sorting': sorting.value?.index === index,
    'is-raised': raised.value === index,
  })

  // 拖着的那一行挪了多少，或者这一行要让开多少
  const rowStyle = (index: number) => {
    const now = sorting.value
    if (!now) return undefined
    let shift = 0
    if (index === now.index) shift = now.shift
    else if (index > now.index && index <= now.to) shift = slots[index - 1] - slots[index]
    else if (index < now.index && index >= now.to) shift = slots[index + 1] - slots[index]
    return shift ? { '--shift': `0 ${shift}px` } : undefined
  }

  return { sorting, start, rowClass, rowStyle }
}
