// 已打开就切过去：记着现在开着哪些网页标签页，标签页一变就重新读
import { ref } from 'vue'
import type { OpenTab } from '@/utils/openTabMatch'

interface RawTab { id?: number; windowId: number; url?: string; title?: string; lastAccessed?: number; incognito?: boolean; pinned?: boolean; audible?: boolean }
interface TabEvent { addListener(fn: (...args: unknown[]) => void): void }
interface TabsApi {
  query(info: Record<string, unknown>): Promise<RawTab[]>
  getCurrent(): Promise<RawTab | undefined>
  onCreated?: TabEvent
  onUpdated?: TabEvent
  onRemoved?: TabEvent
  onReplaced?: TabEvent
}

const tabsApi = (): TabsApi | undefined => (globalThis as { chrome?: { tabs?: TabsApi } }).chrome?.tabs

const openTabs = ref<OpenTab[]>([])
const ownWindowId = ref<number | null>(null)
let started = false
let timer: ReturnType<typeof setTimeout> | undefined

const refresh = async () => {
  const tabs = tabsApi()
  if (!tabs) return
  try {
    const [all, own] = await Promise.all([tabs.query({}), tabs.getCurrent()])
    ownWindowId.value = own?.windowId ?? null
    openTabs.value = all
      .filter((t) => t.id !== undefined && t.id !== own?.id && !!t.url && /^https?:\/\//i.test(t.url) && !t.incognito)
      .map((t) => ({
        id: t.id!,
        windowId: t.windowId,
        url: t.url!,
        title: t.title ?? '',
        lastAccessed: t.lastAccessed ?? 0,
        pinned: !!t.pinned,
        audible: !!t.audible,
      }))
  } catch {
    // 读不到就当没有，点击照常打开
  }
}

const schedule = () => {
  clearTimeout(timer)
  timer = setTimeout(() => void refresh(), 150)
}

export function useOpenTabs() {
  if (!started) {
    started = true
    const tabs = tabsApi()
    if (tabs) {
      void refresh()
      for (const event of [tabs.onCreated, tabs.onUpdated, tabs.onRemoved, tabs.onReplaced]) event?.addListener(schedule)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void refresh()
      })
    }
  }
  return { openTabs, ownWindowId }
}
