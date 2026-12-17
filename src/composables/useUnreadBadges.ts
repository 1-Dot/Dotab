// 新标签页这边的未读数（B站、YouTube、GitHub）：读后台写好的数字，打开页面或切回来时催后台查一次
import { ref, type Ref } from 'vue'
import {
  badgeText,
  describe,
  isBiliUrl,
  messageCenterUrl,
  parseStored,
  type BiliUnread,
} from '@/model/biliUnread'
import { SITES, UNREAD_REFRESH_MESSAGE, hasUnread, parseStoredSite, siteOf, type SiteId, type SiteUnread } from '@/model/siteUnread'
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

export interface UnreadBadge {
  // 空字符串时只画一个点
  text: string
  title: string
  url: string
}

const chromeApi = (): ChromeLike | undefined => (globalThis as { chrome?: ChromeLike }).chrome

// 一个网站：开关、数字、怎么读存着的数字
interface Slot<T> {
  notifyKey: string
  unreadKey: string
  parse(raw: unknown): T | null
  enabled: boolean
  value: Ref<T | null>
}

const bili: Slot<BiliUnread> = {
  notifyKey: BILI_NOTIFY_KEY,
  unreadKey: BILI_UNREAD_KEY,
  parse: parseStored,
  enabled: false,
  value: ref(null),
}
const sites: Record<SiteId, Slot<SiteUnread>> = {
  youtube: {
    notifyKey: SITES.youtube.notifyKey,
    unreadKey: SITES.youtube.unreadKey,
    parse: parseStoredSite,
    enabled: false,
    value: ref(null),
  },
  github: {
    notifyKey: SITES.github.notifyKey,
    unreadKey: SITES.github.unreadKey,
    parse: parseStoredSite,
    enabled: false,
    value: ref(null),
  },
}
const slots: Slot<unknown>[] = [bili as Slot<unknown>, ...(Object.values(sites) as Slot<unknown>[])]

let started = false

const nudge = () => {
  if (!slots.some((slot) => slot.enabled)) return
  // 后台没醒或者扩展刚更新时会失败，下一次定时查询会补上
  chromeApi()
    ?.runtime?.sendMessage?.({ type: UNREAD_REFRESH_MESSAGE })
    ?.catch(() => undefined)
}

const start = () => {
  started = true
  const api = chromeApi()
  const local = api?.storage?.local
  if (!local) return
  const keys = slots.flatMap((slot) => [slot.notifyKey, slot.unreadKey])
  void local
    .get(keys)
    .then((stored) => {
      for (const slot of slots) {
        slot.enabled = stored[slot.notifyKey] === true
        slot.value.value = slot.enabled ? slot.parse(stored[slot.unreadKey]) : null
      }
      nudge()
    })
    .catch(() => undefined)
  api?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local') return
    for (const slot of slots) {
      if (slot.notifyKey in changes) {
        slot.enabled = changes[slot.notifyKey].newValue === true
        if (!slot.enabled) slot.value.value = null
      }
      if (slot.unreadKey in changes) {
        slot.value.value = slot.enabled ? slot.parse(changes[slot.unreadKey].newValue) : null
      }
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') nudge()
  })
}

// 给一个快捷方式地址，返回它该挂的数字（没有就是 null）。在 computed 里调用，数字变了会跟着变
export const badgeFor = (url: string | undefined): UnreadBadge | null => {
  if (isBiliUrl(url)) {
    const value = bili.value.value
    if (!value || value.total <= 0) return null
    return { text: badgeText(value.total), title: describe(value.counts), url: messageCenterUrl(value.counts) }
  }
  const id = siteOf(url)
  if (!id) return null
  const value = sites[id].value.value
  if (!hasUnread(value)) return null
  const spec = SITES[id]
  return { text: value.count > 0 ? badgeText(value.count) : '', title: spec.describe(value), url: spec.openUrl }
}

export function useUnreadBadges() {
  if (!started) start()
  return { badgeFor }
}
