// 新标签页这边的 B站未读数：读后台写好的数字，打开页面或切回来时催后台查一次
import { ref } from 'vue'
import { BILI_REFRESH_MESSAGE, parseStored, type BiliUnread } from '@/model/biliUnread'
import { BILI_NOTIFY_KEY, BILI_UNREAD_KEY } from '@/data/storageKeys'

interface StorageArea {
  get(keys: string[]): Promise<Record<string, unknown>>
}
interface ChromeLike {
  storage?: {
    local?: StorageArea
    onChanged?: { addListener(fn: (changes: Record<string, { newValue?: unknown }>, area: string) => void): void }
  }
  runtime?: { sendMessage?(message: unknown): Promise<unknown> }
}

const chromeApi = (): ChromeLike | undefined => (globalThis as { chrome?: ChromeLike }).chrome

const unread = ref<BiliUnread | null>(null)
let started = false
let enabled = false

const nudge = () => {
  if (!enabled) return
  // 后台没醒或者扩展刚更新时会失败，下一分钟的定时查询会补上
  chromeApi()
    ?.runtime?.sendMessage?.({ type: BILI_REFRESH_MESSAGE })
    ?.catch(() => undefined)
}

export function useBiliUnread() {
  if (!started) {
    started = true
    const api = chromeApi()
    const local = api?.storage?.local
    if (local) {
      void local
        .get([BILI_NOTIFY_KEY, BILI_UNREAD_KEY])
        .then((stored) => {
          enabled = stored[BILI_NOTIFY_KEY] === true
          unread.value = enabled ? parseStored(stored[BILI_UNREAD_KEY]) : null
          nudge()
        })
        .catch(() => undefined)
      api?.storage?.onChanged?.addListener((changes, area) => {
        if (area !== 'local') return
        if (BILI_NOTIFY_KEY in changes) {
          enabled = changes[BILI_NOTIFY_KEY].newValue === true
          if (!enabled) unread.value = null
        }
        if (BILI_UNREAD_KEY in changes) unread.value = enabled ? parseStored(changes[BILI_UNREAD_KEY].newValue) : null
      })
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') nudge()
      })
    }
  }
  return { biliUnread: unread }
}
