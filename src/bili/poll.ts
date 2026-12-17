// 后台脚本里的 B站未读查询：开着时每分钟查一次，新标签页打开时再催一次。
// 没开、没给权限、没登录或者出错太久，就把数字清掉，什么都不显示，也不往控制台打。
import {
  BILI_DM_URL,
  BILI_FEED_URL,
  BILI_ORIGINS,
  BILI_REFRESH_MESSAGE,
  combine,
  parseDm,
  parseFeed,
  parseStored,
  type BiliUnread,
} from '../model/biliUnread'
import { BILI_NOTIFY_KEY, BILI_UNREAD_KEY } from '../data/storageKeys'
import { UNREAD_REFRESH_MESSAGE } from '../model/siteUnread'

export const BILI_ALARM = 'dotab-bili-unread'

const PERIOD_MINUTES = 1
// 新标签页连着开时不重复查
const MIN_GAP = 15_000
// 网络出错时，上一次的数字最多再留这么久
const KEEP_ON_ERROR = 5 * 60_000
const TIMEOUT = 10_000

let lastPoll = 0
let lastOk = 0
let running: Promise<void> | null = null

const getJson = async (url: string): Promise<unknown> => {
  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

const isEnabled = async (): Promise<boolean> => {
  try {
    const stored = await chrome.storage.local.get([BILI_NOTIFY_KEY])
    if (stored[BILI_NOTIFY_KEY] !== true) return false
    return await chrome.permissions.contains({ origins: BILI_ORIGINS })
  } catch {
    return false
  }
}

const readStored = async (): Promise<BiliUnread | null> => {
  try {
    const stored = await chrome.storage.local.get([BILI_UNREAD_KEY])
    return parseStored(stored[BILI_UNREAD_KEY])
  } catch {
    return null
  }
}

const write = async (value: BiliUnread | null, previous: BiliUnread | null) => {
  // 数字没变就不写，免得每分钟都叫醒所有开着的新标签页
  const same = value && previous && JSON.stringify(value.counts) === JSON.stringify(previous.counts)
  if (same || (!value && !previous)) return
  try {
    if (value) await chrome.storage.local.set({ [BILI_UNREAD_KEY]: value })
    else await chrome.storage.local.remove(BILI_UNREAD_KEY)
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
  const [feedRaw, dmRaw] = await Promise.allSettled([getJson(BILI_FEED_URL), getJson(BILI_DM_URL)])
  const feed = feedRaw.status === 'fulfilled' ? parseFeed(feedRaw.value) : ({ kind: 'error' } as const)
  const dm = dmRaw.status === 'fulfilled' ? parseDm(dmRaw.value) : ({ kind: 'error' } as const)
  const now = Date.now()
  const next = combine(feed, dm, previous, now)
  if (next === 'keep') {
    // 后台重启过（lastOk 是 0）或者出错太久：不再显示旧数字
    if (now - lastOk > KEEP_ON_ERROR) await write(null, previous)
    return
  }
  if (next) lastOk = now
  await write(next, previous)
}

export const pollBili = (force = false): Promise<void> => {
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
export const syncBiliAlarm = async (pollNow: boolean) => {
  try {
    if (await isEnabled()) {
      const existing = await chrome.alarms.get(BILI_ALARM)
      if (!existing) await chrome.alarms.create(BILI_ALARM, { periodInMinutes: PERIOD_MINUTES })
      if (pollNow) await pollBili(true)
    } else {
      await chrome.alarms.clear(BILI_ALARM)
      await write(null, await readStored())
    }
  } catch {
    // 后台 API 出错时保持安静
  }
}

export const registerBiliPolling = () => {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === BILI_ALARM) void pollBili(true)
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && BILI_NOTIFY_KEY in changes) void syncBiliAlarm(true)
  })
  // 在扩展管理页里把网站权限收回去了：开关跟着关掉
  chrome.permissions.onRemoved.addListener((removed) => {
    if (!removed.origins?.some((origin) => BILI_ORIGINS.includes(origin))) return
    void chrome.storage.local.set({ [BILI_NOTIFY_KEY]: false }).catch(() => undefined)
  })
  chrome.runtime.onMessage.addListener((message: unknown) => {
    const type = (message as { type?: string } | null)?.type
    if (type === BILI_REFRESH_MESSAGE || type === UNREAD_REFRESH_MESSAGE) void pollBili()
  })
  chrome.runtime.onStartup.addListener(() => void syncBiliAlarm(true))
  chrome.runtime.onInstalled.addListener(() => void syncBiliAlarm(true))
}
