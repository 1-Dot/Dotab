// 后台脚本里的 B站查询：未读消息开着时每分钟查一次，新标签页打开时再催一次；
// 稍后再看总数另一个开关，接口会把整个列表一起返回，最多三分钟查一次。
// 没开、没给权限、没登录或者出错太久，就把数字清掉，什么都不显示，也不往控制台打。
import {
  BILI_DM_URL,
  BILI_FEED_URL,
  BILI_ORIGINS,
  BILI_REFRESH_MESSAGE,
  BILI_TOVIEW_URL,
  combine,
  parseDm,
  parseFeed,
  parseStored,
  parseStoredToview,
  parseToview,
  type BiliToview,
  type BiliUnread,
} from '../model/biliUnread'
import { BILI_NOTIFY_KEY, BILI_TOVIEW_COUNT_KEY, BILI_TOVIEW_KEY, BILI_UNREAD_KEY } from '../data/storageKeys'
import { UNREAD_REFRESH_MESSAGE } from '../model/siteUnread'

export const BILI_ALARM = 'dotab-bili-unread'

const PERIOD_MINUTES = 1
// 新标签页连着开时不重复查
const MIN_GAP = 15_000
// 网络出错时，上一次的数字最多再留这么久
const KEEP_ON_ERROR = 5 * 60_000
const TIMEOUT = 10_000
// 稍后再看的接口带整个列表，查得少一点
const TOVIEW_GAP = 3 * 60_000

let lastPoll = 0
let lastOk = 0
let running: Promise<void> | null = null
let lastToview = 0

const getJson = async (url: string): Promise<unknown> => {
  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

// 两个开关各自开没开；没给权限时都算关
const readSwitches = async (): Promise<{ notify: boolean; toview: boolean }> => {
  try {
    const stored = await chrome.storage.local.get([BILI_NOTIFY_KEY, BILI_TOVIEW_KEY])
    const notify = stored[BILI_NOTIFY_KEY] === true
    const toview = stored[BILI_TOVIEW_KEY] === true
    if (!notify && !toview) return { notify, toview }
    const granted = await chrome.permissions.contains({ origins: BILI_ORIGINS })
    return granted ? { notify, toview } : { notify: false, toview: false }
  } catch {
    return { notify: false, toview: false }
  }
}

const isEnabled = async (): Promise<boolean> => {
  const { notify, toview } = await readSwitches()
  return notify || toview
}

const readStoredToview = async (): Promise<BiliToview | null> => {
  try {
    const stored = await chrome.storage.local.get([BILI_TOVIEW_COUNT_KEY])
    return parseStoredToview(stored[BILI_TOVIEW_COUNT_KEY])
  } catch {
    return null
  }
}

const writeToview = async (value: BiliToview | null, previous: BiliToview | null) => {
  if (value && previous && value.count === previous.count) return
  if (!value && !previous) return
  try {
    if (value) await chrome.storage.local.set({ [BILI_TOVIEW_COUNT_KEY]: value })
    else await chrome.storage.local.remove(BILI_TOVIEW_COUNT_KEY)
  } catch {
    // 存不下就算了，下次再写
  }
}

const pollToview = async (on: boolean, force: boolean) => {
  const previous = await readStoredToview()
  if (!on) {
    lastToview = 0
    await writeToview(null, previous)
    return
  }
  const now = Date.now()
  if (!force && previous && now - lastToview < TOVIEW_GAP) return
  lastToview = now
  let result: ReturnType<typeof parseToview>
  try {
    result = parseToview(await getJson(BILI_TOVIEW_URL))
  } catch {
    result = { kind: 'error' }
  }
  // 出错时先留着上一次的数字；没登录才清掉
  if (result.kind === 'error') return
  await writeToview(result.kind === 'ok' ? { count: result.count, checkedAt: now } : null, previous)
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

const pollOnce = async (forceToview = false) => {
  const switches = await readSwitches()
  await pollToview(switches.toview, forceToview)
  const previous = await readStored()
  if (!switches.notify) {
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

// forceToview：开关刚打开时不等三分钟，稍后再看也马上查
export const pollBili = (force = false, forceToview = false): Promise<void> => {
  if (running) return running
  if (!force && Date.now() - lastPoll < MIN_GAP) return Promise.resolve()
  lastPoll = Date.now()
  running = pollOnce(forceToview)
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
      if (pollNow) await pollBili(true, true)
    } else {
      await chrome.alarms.clear(BILI_ALARM)
      await write(null, await readStored())
      await writeToview(null, await readStoredToview())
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
    if (area === 'local' && (BILI_NOTIFY_KEY in changes || BILI_TOVIEW_KEY in changes)) void syncBiliAlarm(true)
  })
  // 在扩展管理页里把网站权限收回去了：开关跟着关掉
  chrome.permissions.onRemoved.addListener((removed) => {
    if (!removed.origins?.some((origin) => BILI_ORIGINS.includes(origin))) return
    void chrome.storage.local.set({ [BILI_NOTIFY_KEY]: false, [BILI_TOVIEW_KEY]: false }).catch(() => undefined)
  })
  chrome.runtime.onMessage.addListener((message: unknown) => {
    const type = (message as { type?: string } | null)?.type
    if (type === BILI_REFRESH_MESSAGE || type === UNREAD_REFRESH_MESSAGE) void pollBili()
  })
  chrome.runtime.onStartup.addListener(() => void syncBiliAlarm(true))
  chrome.runtime.onInstalled.addListener(() => void syncBiliAlarm(true))
}
