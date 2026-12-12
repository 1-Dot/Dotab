// 扩展的后台脚本：工具栏上点 Dotab 图标，或在网页上右键“添加到 Dotab”，
// 把当前页（右键在链接上时是那个链接）存成快捷方式。已经打开的新标签页会自动出现新图标。
import { nameFromUrl } from './utils/shortcutName'

// 和 stores/shortcuts.ts 的 STORAGE_KEY 一样。这里不引入 store，免得把 Vue 打进后台脚本
const SHORTCUTS_KEY = 'dotab-shortcuts'
const MENU_ID = 'dotab-add'

interface Tab {
  id?: number
  url?: string
  title?: string
}

interface ChromeApi {
  runtime: { onInstalled: { addListener(cb: () => void): void } }
  contextMenus: {
    create(options: { id: string; title: string; contexts: string[] }): void
    removeAll(cb?: () => void): void
    onClicked: { addListener(cb: (info: { linkUrl?: string; pageUrl?: string; menuItemId: string | number }, tab?: Tab) => void): void }
  }
  action: {
    onClicked: { addListener(cb: (tab: Tab) => void): void }
    setBadgeText(details: { text: string; tabId?: number }): Promise<void>
    setBadgeBackgroundColor(details: { color: string; tabId?: number }): Promise<void>
    setTitle(details: { title: string; tabId?: number }): Promise<void>
  }
  storage: {
    local: {
      get(keys: string[]): Promise<Record<string, unknown>>
      set(items: Record<string, unknown>): Promise<void>
    }
  }
}

const chrome = (globalThis as unknown as { chrome: ChromeApi }).chrome

const isWebUrl = (url: string | undefined): url is string => !!url && /^https?:\/\//i.test(url)

// 和添加对话框里的“自动”一样，用网站名做标签
const labelFor = (url: string): string => nameFromUrl(url) ?? new URL(url).hostname

type Result = 'added' | 'exists' | 'invalid' | 'failed'

async function addShortcut(url: string | undefined): Promise<Result> {
  if (!isWebUrl(url)) return 'invalid'
  try {
    const stored = await chrome.storage.local.get([SHORTCUTS_KEY])
    const list = Array.isArray(stored[SHORTCUTS_KEY]) ? (stored[SHORTCUTS_KEY] as { url?: string }[]) : []
    const normalized = (value: string) => value.replace(/\/$/, '')
    if (list.some((item) => typeof item?.url === 'string' && normalized(item.url) === normalized(url))) {
      return 'exists'
    }
    const next = [...list, { id: crypto.randomUUID(), name: labelFor(url), url }]
    await chrome.storage.local.set({ [SHORTCUTS_KEY]: next })
    return 'added'
  } catch {
    return 'failed'
  }
}

// 在工具栏图标上给一个短暂的反馈
async function showResult(result: Result, tabId?: number) {
  const badge: Record<Result, [string, string, string]> = {
    added: ['✓', '#0f7b0f', '已添加到 Dotab'],
    exists: ['✓', '#6b6b6b', 'Dotab 里已经有这个网页了'],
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
  })
})

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID) return
  void addShortcut(info.linkUrl ?? info.pageUrl ?? tab?.url).then((result) => showResult(result, tab?.id))
})

chrome.action.onClicked.addListener((tab) => {
  void addShortcut(tab.url).then((result) => showResult(result, tab.id))
})
