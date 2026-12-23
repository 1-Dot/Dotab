import { onMounted, onUnmounted } from 'vue'
import { READ_LATER_DROPPED_KEY } from '../data/storageKeys'
import { clipTitle, displayTitle, parseReadLater } from '../model/readLater'
import { useToastStore } from '../stores/toast'
import { onExternalChange, readJson, writeJson } from '../utils/storage'
import { openInNewTab } from '../utils/suggest/browser'

// 在网页、工具栏或标签栏上放进稍后读时，架子满了会挤掉最早的，那边没有地方说。
// 看到新标签页时在这里说一声，点“打开”能把它们在后台标签页里找回来
export function useReadLaterDropped() {
  const toastStore = useToastStore()

  const tell = () => {
    if (document.visibilityState !== 'visible') return
    const items = parseReadLater(readJson(READ_LATER_DROPPED_KEY), Infinity)
    if (!items.length) return
    void writeJson(READ_LATER_DROPPED_KEY, [])
    const what = items.length === 1 ? `“${clipTitle(displayTitle(items[0]))}”` : ` ${items.length} 个`
    toastStore.show(`稍后读放满了，最早的${what}被挤出去了`, {
      actionLabel: items.length === 1 ? '打开它' : `打开这 ${items.length} 个`,
      action: () => items.forEach((item) => openInNewTab(item.url)),
      duration: 12000,
    })
  }

  let stop = () => {}
  onMounted(() => {
    tell()
    stop = onExternalChange((key) => key === READ_LATER_DROPPED_KEY && tell())
    document.addEventListener('visibilitychange', tell)
  })
  onUnmounted(() => {
    stop()
    document.removeEventListener('visibilitychange', tell)
  })
}
