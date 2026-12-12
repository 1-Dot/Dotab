import { onUnmounted, ref, watch, type Ref } from 'vue'

// 挂到 body 上的弹出层（推荐列表、JSON 预览）跟着搜索框走：
// 页面容器会裁掉超出的部分，所以不能放在搜索框里面
export function useAnchoredPopup(anchor: Ref<HTMLElement | null>, active: Ref<boolean>, gap = 6) {
  const style = ref<Record<string, string>>({})

  const place = () => {
    const rect = anchor.value?.getBoundingClientRect()
    if (!rect) return
    // 窗口矮时不超出底边，多出来的在里面滚动
    const room = Math.max(window.innerHeight - rect.bottom - gap - 12, 160)
    style.value = {
      top: `${rect.bottom + gap}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      maxHeight: `${room}px`,
    }
  }

  let observer: ResizeObserver | null = null
  const start = () => {
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    if (anchor.value && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(place)
      observer.observe(anchor.value)
    }
  }
  const stop = () => {
    window.removeEventListener('resize', place)
    window.removeEventListener('scroll', place, true)
    observer?.disconnect()
    observer = null
  }

  watch(active, (on) => (on ? start() : stop()), { immediate: true })
  onUnmounted(stop)
  return style
}
