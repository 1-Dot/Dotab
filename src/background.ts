// 扩展的后台脚本：工具栏上点 Dotab 图标，或在网页上右键“添加到 Dotab”，
// 把当前页（右键在链接上时是那个链接）存成快捷方式。已经打开的新标签页会自动出现新图标。
// 右键“放进 Dotab 稍后读”则放到新标签页底部的稍后读架上。
import { defaultShortcutName, findSameUrl, isPageUrl } from './utils/newShortcut'
import { engineOfResultsUrl } from './data/searchEngines'
// 这里不引入 store，免得把 Vue 打进后台脚本
import { READ_LATER_KEY, SEARCH_ENGINE_KEY, SHORTCUTS_KEY, SYNC_META_KEY } from './data/storageKeys'
import * as sync from './sync/engine'
import { pollBili, registerBiliPolling } from './bili/poll'
import { pollYoutube, registerYoutubePolling } from './notify/youtube'
import { pollGithub, registerGithubPolling, resetGithubPageTimer } from './notify/github'
import { createLeaveWatch } from './notify/leaveWatch'
import { registerWallpaper } from './wallpaper/fetcher'

const MENU_ID = 'dotab-add'
// 和 stores/readLater.ts 的 MAX_ITEMS 一样
const READ_LATER_MAX = 30
const READ_LATER_MENU_ID = 'dotab-read-later'

const ENGINE_KEY = SEARCH_ENGINE_KEY



type Result = 'added' | 'exists' | 'invalid' | 'failed'
type Target = 'shortcut' | 'readLater'

async function addReadLater(url: string | undefined, title: string): Promise<Result> {
  if (!isPageUrl(url)) return 'invalid'
  try {
    const href = new URL(url).href
    const stored = await chrome.storage.local.get([READ_LATER_KEY])
    const list = Array.isArray(stored[READ_LATER_KEY]) ? (stored[READ_LATER_KEY] as { url?: string }[]) : []
    if (list.some((item) => item?.url === href)) return 'exists'
    const next = [...list, { id: crypto.randomUUID(), url: href, title: title.trim().slice(0, 200), addedAt: Date.now() }]
    await chrome.storage.local.set({ [READ_LATER_KEY]: next.slice(-READ_LATER_MAX) })
    return 'added'
  } catch {
    return 'failed'
  }
}

async function addShortcut(url: string | undefined): Promise<Result> {
  if (!isPageUrl(url)) return 'invalid'
  try {
    const stored = await chrome.storage.local.get([SHORTCUTS_KEY])
    const list = Array.isArray(stored[SHORTCUTS_KEY]) ? (stored[SHORTCUTS_KEY] as { url: string }[]) : []
    if (findSameUrl(list, url)) return 'exists'
    const next = [...list, { id: crypto.randomUUID(), name: defaultShortcutName(url), url }]
    await chrome.storage.local.set({ [SHORTCUTS_KEY]: next })
    return 'added'
  } catch {
    return 'failed'
  }
}

// 在工具栏图标上给一个短暂的反馈
async function showResult(result: Result, tabId?: number, target: Target = 'shortcut') {
  const badge: Record<Result, [string, string, string]> = {
    added: ['✓', '#0f7b0f', target === 'readLater' ? '已放进 Dotab 稍后读' : '已添加到 Dotab'],
    exists: ['✓', '#6b6b6b', target === 'readLater' ? '稍后读里已经有这个网页了' : 'Dotab 里已经有这个网页了'],
    invalid: ['!', '#9d5d00', '这个页面不能添加到 Dotab'],
    failed: ['!', '#c42b1c', '没能添加，存储空间可能不够'],
  }
  const [text, color, title] = badge[result]
  try {
    await chrome.action.setBadgeBackgroundColor({ color, tabId })
    await chrome.action.setBadgeText({ text, tabId })
    await chrome.action.setTitle({ title, tabId })
    setTimeout(() => {
      void chrome.action.setBadgeText({ text: '', tabId })
      void chrome.action.setTitle({ title: '添加到 Dotab', tabId })
    }, 2500)
  } catch {
    // 标签页已经关了
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: '添加到 Dotab', contexts: ['page', 'link'] })
    chrome.contextMenus.create({ id: READ_LATER_MENU_ID, title: '放进 Dotab 稍后读', contexts: ['page', 'link'] })
  })
})

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === READ_LATER_MENU_ID) {
    // 右键在链接上时拿不到链接文字，先空着，新标签页里会用网址拼一个名字
    const url = info.linkUrl ?? info.pageUrl ?? tab?.url
    const title = info.linkUrl ? '' : (tab?.title ?? '')
    void addReadLater(url, title).then((result) => showResult(result, tab?.id, 'readLater'))
    return
  }
  if (info.menuItemId !== MENU_ID) return
  void addShortcut(info.linkUrl ?? info.pageUrl ?? tab?.url).then((result) => showResult(result, tab?.id))
})

chrome.action.onClicked.addListener((tab) => {
  void addShortcut(tab.url).then((result) => showResult(result, tab.id))
})

// --- 默认搜索引擎是哪个 ---
// Chrome 不让扩展直接读默认搜索引擎。新标签页用默认引擎搜索前发来一条消息，
// 这里看那个标签页接下来跳到了哪个搜索引擎的结果页，记下引擎的名字（不记搜索词），
// 搜索框的联想词就跟着这个引擎。15 秒内没跳到认识的结果页就算了。
const learnFrom = async (url: string | undefined): Promise<boolean> => {
  const id = url ? engineOfResultsUrl(url) : null
  if (!id) return false
  await chrome.storage.local.set({ [ENGINE_KEY]: { id, at: Date.now() } })
  return true
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if ((message as { type?: string } | null)?.type !== 'dotab-searched') return
  const tabId = sender.tab?.id
  if (tabId === undefined) return
  let done = false
  const stop = () => {
    done = true
    chrome.tabs.onUpdated.removeListener(onUpdated)
    clearTimeout(timer)
  }
  const onUpdated = (id: number, change: { url?: string }) => {
    if (id !== tabId || done || !change.url) return
    void learnFrom(change.url).then((ok) => ok && stop())
  }
  const timer = setTimeout(stop, 15000)
  chrome.tabs.onUpdated.addListener(onUpdated)
  // 消息到得晚、页面已经跳过去了的情况
  chrome.tabs
    .get(tabId)
    .then((tab) => learnFrom(tab.url))
    .then((ok) => ok && stop())
    .catch(() => {})
})

// --- 多设备同步（设置里打开）---
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && sync.DATA_KEYS.some((key) => key in changes)) void sync.schedulePush()
  if (area === 'sync' && SYNC_META_KEY in changes) void sync.onCloudChanged(changes[SYNC_META_KEY].newValue)
})

chrome.runtime.onStartup.addListener(() => void sync.startup())
chrome.runtime.onInstalled.addListener(() => void sync.startup())

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  const request = message as sync.SyncRequest | null
  if (request?.type !== 'dotab-sync') return
  const task =
    request.action === 'enable'
      ? sync.enable()
      : request.action === 'disable'
        ? sync.disable()
        : sync.migrate(request.enabled, request.device, request.pendingAt)
  task.then(
    (result) => sendResponse({ ok: true, result }),
    (error) => sendResponse({ ok: false, error: String((error as Error)?.message ?? error) }),
  )
  return true
})

// --- B站未读消息（设置里打开，快捷方式上显示数字）---
registerBiliPolling()
// YouTube、GitHub 也一样，各自一个开关
registerYoutubePolling()
registerGithubPolling()
// 从这三个网站的标签页切走、关掉或跳走时马上查一次（开关没开时这几个调用什么都不查）
createLeaveWatch({
  bili: () => void pollBili(true, true),
  youtube: () => void pollYoutube(true),
  github: () => {
    resetGithubPageTimer()
    void pollGithub(true)
  },
}).register()

// --- 在线壁纸（设置 → 背景 → 在线壁纸）：必应每天一张，Windows 聚焦每次打开换一张 ---
registerWallpaper()
