// 离开网站就查：从 B站、YouTube、GitHub 的标签页切走、关掉或者在里面跳到别的网站时，马上查一次那个网站的数字。
// 在网站里看完消息再回到新标签页，数字已经跟上了，不用等下一次定时查询。
// 后台会被 Chrome 随时停掉，所以“哪个标签页是哪个网站、每个窗口现在是哪个标签页”记在 storage.session 里。
import { isBiliUrl } from '../model/biliUnread'
import { siteOf } from '../model/siteUnread'

export type Platform = 'bili' | 'youtube' | 'github'

export const platformOf = (url: string | undefined): Platform | null => (isBiliUrl(url) ? 'bili' : siteOf(url))

interface LeaveState {
  tabs: Record<string, Platform>
  active: Record<string, number>
}

const STATE_KEY = 'dotab-leave-watch'
// 网站把消息标成已读的请求可能还在路上，等一下再查
const DELAY = 1500

let memory: LeaveState = { tabs: {}, active: {} }

const session = () => (globalThis as { chrome?: typeof chrome }).chrome?.storage?.session

const load = async (): Promise<LeaveState> => {
  try {
    const stored = await session()?.get(STATE_KEY)
    const value = stored?.[STATE_KEY] as LeaveState | undefined
    if (value && typeof value === 'object' && value.tabs && value.active) memory = value
  } catch {
    // 没有 session 存储时只用内存里的
  }
  return memory
}

const save = async (state: LeaveState) => {
  memory = state
  try {
    await session()?.set({ [STATE_KEY]: state })
  } catch {
    // 存不下就只留在内存里
  }
}

// 事件一个接一个处理，免得两个事件同时改状态
let queue: Promise<void> = Promise.resolve()
const serial = (work: (state: LeaveState) => Promise<Platform | null | void>, onLeave: (p: Platform) => void) => {
  queue = queue
    .then(async () => {
      const state = await load()
      const left = await work(state)
      await save(state)
      if (left) onLeave(left)
    })
    .catch(() => undefined)
  return queue
}

export const createLeaveWatch = (pollers: Record<Platform, () => void>, delay = DELAY) => {
  const timers: Partial<Record<Platform, ReturnType<typeof setTimeout>>> = {}
  const onLeave = (platform: Platform) => {
    // 连着切好几次时只查一次
    if (timers[platform]) clearTimeout(timers[platform])
    timers[platform] = setTimeout(() => {
      delete timers[platform]
      try {
        pollers[platform]()
      } catch {
        // 查不了就等定时查询
      }
    }, delay)
  }

  const urlOf = async (tabId: number): Promise<string | undefined> => {
    try {
      return (await chrome.tabs.get(tabId))?.url
    } catch {
      return undefined
    }
  }

  // 标签页里换了地址：从某个网站跳走了算离开
  const updated = (tabId: number, url: string) =>
    serial(async (state) => {
      const before = state.tabs[tabId] ?? null
      const now = platformOf(url)
      if (now) state.tabs[tabId] = now
      else delete state.tabs[tabId]
      return before && before !== now ? before : null
    }, onLeave)

  // 切到另一个标签页：刚才那个标签页是某个网站、新的这个不是同一个网站，算离开
  const activated = (tabId: number, windowId: number) =>
    serial(async (state) => {
      const previous = state.active[windowId]
      state.active[windowId] = tabId
      const now = state.tabs[tabId] ?? platformOf(await urlOf(tabId))
      if (now) state.tabs[tabId] = now
      if (previous === undefined || previous === tabId) return null
      const before = state.tabs[previous] ?? null
      return before && before !== now ? before : null
    }, onLeave)

  const removed = (tabId: number, windowId?: number) =>
    serial(async (state) => {
      const before = state.tabs[tabId] ?? null
      delete state.tabs[tabId]
      if (windowId !== undefined && state.active[windowId] === tabId) delete state.active[windowId]
      return before
    }, onLeave)

  const register = () => {
    chrome.tabs.onUpdated.addListener((tabId, change) => {
      if (change.url) void updated(tabId, change.url)
    })
    chrome.tabs.onActivated.addListener(({ tabId, windowId }) => void activated(tabId, windowId))
    chrome.tabs.onRemoved.addListener((tabId, info) => void removed(tabId, info?.windowId))
  }

  return { updated, activated, removed, register, flush: () => queue }
}
