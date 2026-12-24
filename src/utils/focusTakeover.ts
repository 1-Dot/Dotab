// 让新标签页打开时光标落在 Micatab 的搜索框，而不是浏览器地址栏（设置里的实验开关，默认关闭）。
//
// Chrome 不让扩展的新标签页抢地址栏的焦点，autofocus 也不管用。绕法：新标签页一打开，
// 就在原位置用扩展接口开一个 home.html?focus 的标签页并关掉原来的。由扩展打开的页面，
// 焦点会落在页面里。用“开新的再关旧的”而不是原地跳转，是为了不在返回键里留下一条
// 会再次跳走的记录。第一次加载不挂载页面，入场动画只在新标签页里播一次。

import { SESSION_KEYS } from '../data/storageKeys'

interface TabLike {
  id?: number
  index: number
  windowId: number
  active: boolean
  pinned: boolean
  groupId?: number
  openerTabId?: number
  url?: string
  pendingUrl?: string
}

interface ChromeLike {
  runtime?: { getURL(path: string): string }
  tabs?: {
    getCurrent(): Promise<TabLike | undefined>
    create(props: {
      url: string
      index?: number
      windowId?: number
      active?: boolean
      pinned?: boolean
      openerTabId?: number
    }): Promise<TabLike>
    remove(tabId: number): Promise<void>
    group?(options: { groupId: number; tabIds: number | number[] }): Promise<number>
  }
}

const MARK = 'focus'
// 记在这个标签页自己的 sessionStorage 里：刷新时不再跳一次
const SESSION_KEY = SESSION_KEYS.focusTaken

// 测试环境的类型里没有 DOM，这里只用到地址和历史记录
interface PageLike {
  location: { href: string }
  history: { state: unknown; replaceState(data: unknown, unused: string, url?: string): void }
}
const page = () => globalThis as unknown as PageLike

let requested = false

// 这次打开是不是要把光标放进搜索框
export const focusRequested = () => requested

const chromeApi = () => (globalThis as { chrome?: ChromeLike }).chrome

const isNewTabUrl = (url: string | undefined) => !!url && /^chrome:\/\/new-?tab\/?$/.test(url)

// 返回 true 表示已经换到新的标签页，这一页不用再显示
export async function takeFocusFromOmnibox(enabled: boolean): Promise<boolean> {
  const { location, history } = page()
  const url = new URL(location.href)
  if (url.searchParams.has(MARK)) {
    // 换过来的那一页：记下来，把地址里的标记去掉
    requested = enabled
    try {
      sessionStorage.setItem(SESSION_KEY, '1')
    } catch {
      // 存不了就算了，最多刷新时再跳一次
    }
    url.searchParams.delete(MARK)
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
    return false
  }
  if (!enabled) return false
  try {
    if (sessionStorage.getItem(SESSION_KEY)) return false
  } catch {
    // 读不了就照常往下走
  }
  const chrome = chromeApi()
  if (!chrome?.tabs || !chrome.runtime) return false
  try {
    const tab = await chrome.tabs.getCurrent()
    // 只接管用 Ctrl+T 等方式打开的、正在前台的新标签页
    if (!tab || tab.id === undefined || !tab.active || !isNewTabUrl(tab.pendingUrl ?? tab.url)) return false
    const created = await chrome.tabs.create({
      url: chrome.runtime.getURL(`home.html?${MARK}`),
      index: tab.index,
      windowId: tab.windowId,
      active: true,
      pinned: tab.pinned,
      ...(tab.openerTabId !== undefined ? { openerTabId: tab.openerTabId } : {}),
    })
    // 原来在标签组里就放回同一个组
    if (created.id !== undefined && tab.groupId !== undefined && tab.groupId >= 0) {
      await chrome.tabs.group?.({ groupId: tab.groupId, tabIds: created.id }).catch(() => undefined)
    }
    await chrome.tabs.remove(tab.id)
    return true
  } catch (error) {
    console.warn('Could not move focus into the page', error)
    return false
  }
}
