// 后台里 YouTube、GitHub 未读数的通用查询：开着时按各自的间隔查，新标签页打开时再催一次。
// 没开、没给权限、没登录或者出错太久，就把数字清掉，什么都不显示，也不往控制台打。
import { sameUnread, parseStoredSite, type SiteSpec, type SiteUnread } from '../model/siteUnread'

// fetchUnread 的结果：数字；null 是没登录（清掉）；'keep' 是这次没查成，先留着上一次的
export type FetchResult = SiteUnread | null | 'keep'

export interface PollerOptions {
  spec: SiteSpec
  alarm: string
  periodMinutes: number
  fetchUnread(previous: SiteUnread | null, now: number): Promise<FetchResult>
}

// 新标签页连着开时不重复查
const MIN_GAP = 15_000
// 网络出错时，上一次的数字最多再留这么久
const KEEP_ON_ERROR = 5 * 60_000

export const createSitePoller = ({ spec, alarm, periodMinutes, fetchUnread }: PollerOptions) => {
  let lastPoll = 0
  let lastOk = 0
  let running: Promise<void> | null = null

  const isEnabled = async (): Promise<boolean> => {
    try {
      const stored = await chrome.storage.local.get([spec.notifyKey])
      if (stored[spec.notifyKey] !== true) return false
      return await chrome.permissions.contains({ origins: spec.origins, permissions: spec.permissions })
    } catch {
      return false
    }
  }

  const readStored = async (): Promise<SiteUnread | null> => {
    try {
      const stored = await chrome.storage.local.get([spec.unreadKey])
      return parseStoredSite(stored[spec.unreadKey])
    } catch {
      return null
    }
  }

  const write = async (value: SiteUnread | null, previous: SiteUnread | null) => {
    // 数字没变就不写，免得每次都叫醒所有开着的新标签页
    if (sameUnread(value, previous)) return
    try {
      if (value) await chrome.storage.local.set({ [spec.unreadKey]: value })
      else await chrome.storage.local.remove(spec.unreadKey)
    } catch {
      // 存不下就算了，下次再写
    }
  }

  const pollOnce = async () => {
    const previous = await readStored()
    if (!(await isEnabled())) {
      await write(null, previous)
      return
    }
    const now = Date.now()
    let next: FetchResult
    try {
      next = await fetchUnread(previous, now)
    } catch {
      next = 'keep'
    }
    if (next === 'keep') {
      // 后台重启过（lastOk 是 0）或者出错太久：不再显示旧数字
      if (now - lastOk > KEEP_ON_ERROR) await write(null, previous)
      return
    }
    if (next) lastOk = now
    await write(next, previous)
  }

  const poll = (force = false): Promise<void> => {
    if (running) return running
    if (!force && Date.now() - lastPoll < MIN_GAP) return Promise.resolve()
    lastPoll = Date.now()
    running = pollOnce()
      .catch(() => undefined)
      .finally(() => {
        running = null
      })
    return running
  }

  // 按开关建或删定时器；开着时顺手查一次
  const sync = async (pollNow: boolean) => {
    try {
      if (await isEnabled()) {
        const existing = await chrome.alarms.get(alarm)
        if (!existing) await chrome.alarms.create(alarm, { periodInMinutes: periodMinutes })
        if (pollNow) await poll(true)
      } else {
        await chrome.alarms.clear(alarm)
        await write(null, await readStored())
      }
    } catch {
      // 后台 API 出错时保持安静
    }
  }

  const register = (refreshMessage: string) => {
    chrome.alarms.onAlarm.addListener((fired) => {
      if (fired.name === alarm) void poll(true)
    })
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && spec.notifyKey in changes) void sync(true)
    })
    // 在扩展管理页里把权限收回去了：开关跟着关掉
    chrome.permissions.onRemoved.addListener((removed) => {
      const hit =
        removed.origins?.some((origin) => spec.origins.includes(origin)) ||
        removed.permissions?.some((permission) => spec.permissions.includes(permission))
      if (!hit) return
      void chrome.storage.local.set({ [spec.notifyKey]: false }).catch(() => undefined)
    })
    chrome.runtime.onMessage.addListener((message: unknown) => {
      if ((message as { type?: string } | null)?.type === refreshMessage) void poll()
    })
    chrome.runtime.onStartup.addListener(() => void sync(true))
    chrome.runtime.onInstalled.addListener(() => void sync(true))
  }

  return { poll, sync, register }
}
