// 右边提示和你打的字放不下时：先收起次要的部分（颜色只留选中的格式、时区只留时间），还放不下就从左边截掉。
// 放得下时一点不动
import { nextTick, onMounted, onUnmounted, ref, watch, type Ref, type WatchSource } from 'vue'

const TEXT_ROOM_MIN = 40 // 至少给你打的字留这么宽
const RIGHT = 112 // 右边两个按钮占的

export function useHintFit(options: {
  hint: () => HTMLElement | null
  wrapper: Ref<HTMLElement | null>
  input: Ref<HTMLInputElement | null>
  left: Ref<number> // 文字从哪里开始
  sources: WatchSource[]
}) {
  const compact = ref(false)
  const room = ref<number | null>(null)
  const width = ref(0)

  let ctx: CanvasRenderingContext2D | null = null
  const textWidth = () => {
    const input = options.input.value
    if (!input) return 0
    ctx ??= document.createElement('canvas').getContext('2d')
    if (!ctx) return 0
    const cs = getComputedStyle(input)
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    return ctx.measureText(input.value).width
  }

  const fit = async () => {
    await nextTick()
    const hint = options.hint()
    const wrapper = options.wrapper.value
    if (!hint || !wrapper) return
    const space = Math.max(0, wrapper.clientWidth - RIGHT - options.left.value - 2 - 16 - Math.max(TEXT_ROOM_MIN, textWidth()))
    compact.value = false
    room.value = null
    await nextTick()
    if (hint.scrollWidth > space) {
      compact.value = true
      await nextTick()
      if (hint.scrollWidth > space) room.value = space
    }
    width.value = Math.min(hint.offsetWidth, space)
  }

  watch([...options.sources, options.left], fit, { flush: 'post' })
  let resize: ResizeObserver | null = null
  onMounted(() => {
    if (typeof ResizeObserver === 'undefined' || !options.wrapper.value) return
    resize = new ResizeObserver(() => void fit())
    resize.observe(options.wrapper.value)
  })
  onUnmounted(() => resize?.disconnect())

  return { compact, room, width }
}
