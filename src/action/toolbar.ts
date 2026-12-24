// 238 工具栏图标认得这页：当前网页的网站已经在 Micatab 里时，图标右下角挂一个小勾，
// 点开是一个小菜单（popup.html），可以把这页加成那个快捷方式的子页面，或者放进稍后读。
// 不在 Micatab 里的网页照旧：点图标直接添加成快捷方式（background.ts 里的 onClicked）。
//
// 图标、提示文字、弹出框都只对这一个标签页设置；标签页跳到别的网页时 Chrome 会把它们清掉，
// 所以网址变了、换了标签页、快捷方式有增减时重新判断一次。
import checkmarkSvg from '../assets/fluent-icons/ic_fluent_checkmark_12_filled.svg?raw'
import { SHORTCUTS_KEY } from '../data/storageKeys'
import { parseShortcuts } from '../model/shortcuts'
import { findSiteShortcuts } from '../model/siteMatch'

export const DEFAULT_TITLE = '添加到 Micatab'
const POPUP = 'popup.html'
const ICON_PATHS = { 16: 'images/icon16.png', 32: 'images/icon32.png' }
// 图标右下格原本是一个冰蓝的点；在 Micatab 里时这个点长大成一个蓝底白勾（深一档的蓝，白勾看得清），
// 照图标本身的 Win11 风格从左上到右下带一点渐变
const CHECK_BG: [string, string] = ['#2b9cf0', '#0063b8']

// Fluent UI System Icons 的 checkmark_12_filled，原样取路径
const CHECK_PATH = /\sd="([^"]+)"/.exec(checkmarkSvg)?.[1] ?? ''

let checkedIcon: Promise<Record<number, ImageData> | null> | null = null

// 原图标右下角挖掉一圈，放一个实心蓝圆和白勾（Windows 任务栏图标上的状态标记那样），正好盖住原来的点
export async function drawChecked(size: number): Promise<ImageData> {
  const response = await fetch(chrome.runtime.getURL(ICON_PATHS[size as 16 | 32]))
  const bitmap = await createImageBitmap(await response.blob())
  const canvas = new OffscreenCanvas(size, size)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, 0, 0, size, size)
  const unit = size / 16
  const r = 4.5 * unit
  const cx = size - r
  const cy = size - r
  // 挖空的一圈（1px）让勾和图标分开，深浅工具栏上都看得清
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.arc(cx, cy, r + unit, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalCompositeOperation = 'source-over'
  const gradient = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
  gradient.addColorStop(0, CHECK_BG[0])
  gradient.addColorStop(1, CHECK_BG[1])
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  if (CHECK_PATH) {
    // 12 的勾放进 9 的圆里，稍微放大一点更清楚
    const scale = (r * 2 * 1.02) / 12
    ctx.save()
    ctx.translate(cx - 6 * scale, cy - 6 * scale)
    ctx.scale(scale, scale)
    ctx.fillStyle = '#ffffff'
    ctx.fill(new Path2D(CHECK_PATH))
    ctx.restore()
  }
  return ctx.getImageData(0, 0, size, size)
}

function checkedImages(): Promise<Record<number, ImageData> | null> {
  checkedIcon ??= Promise.all([drawChecked(16), drawChecked(32)])
    .then(([a, b]) => ({ 16: a, 32: b }))
    .catch(() => {
      checkedIcon = null
      return null
    })
  return checkedIcon
}

async function readShortcuts() {
  try {
    const stored = await chrome.storage.local.get([SHORTCUTS_KEY])
    return parseShortcuts(stored[SHORTCUTS_KEY])
  } catch {
    return []
  }
}

// 正在显示别的提示（刚添加完的“已添加”角标）时先不改提示文字，等它自己清掉
const busyTitles = new Set<number>()
export const holdTitle = (tabId: number, ms: number) => {
  busyTitles.add(tabId)
  setTimeout(() => busyTitles.delete(tabId), ms)
}

export async function refreshTab(tab: { id?: number; url?: string; incognito?: boolean }, list?: Awaited<ReturnType<typeof readShortcuts>>) {
  const tabId = tab.id
  if (tabId === undefined || tabId < 0) return
  const shortcuts = list ?? (await readShortcuts())
  const matches = tab.url ? findSiteShortcuts(shortcuts, tab.url) : []
  try {
    if (matches.length) {
      const images = await checkedImages()
      if (images) await chrome.action.setIcon({ tabId, imageData: images })
      await chrome.action.setPopup({ tabId, popup: POPUP })
      if (!busyTitles.has(tabId)) {
        await chrome.action.setTitle({ tabId, title: `已在 Micatab：${matches.map((s) => s.name).join('、')}` })
      }
    } else {
      await chrome.action.setIcon({ tabId, path: ICON_PATHS })
      await chrome.action.setPopup({ tabId, popup: '' })
      if (!busyTitles.has(tabId)) await chrome.action.setTitle({ tabId, title: DEFAULT_TITLE })
    }
  } catch {
    // 标签页已经关了
  }
}

async function refreshAll() {
  try {
    const [tabs, shortcuts] = await Promise.all([chrome.tabs.query({}), readShortcuts()])
    await Promise.all(tabs.map((tab) => refreshTab(tab, shortcuts)))
  } catch {
    // 读不到标签页就算了
  }
}

export function registerToolbar() {
  chrome.tabs.onUpdated.addListener((_id, change, tab) => {
    // 跳到新网页时 Chrome 清掉了按标签页设的图标，加载完再设一次（单页应用改网址也会走这里）
    if (change.url || change.status === 'complete') void refreshTab(tab)
  })
  chrome.tabs.onActivated.addListener(({ tabId }) => {
    chrome.tabs.get(tabId).then((tab) => refreshTab(tab), () => {})
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && SHORTCUTS_KEY in changes) void refreshAll()
  })
  chrome.runtime.onStartup.addListener(() => void refreshAll())
  chrome.runtime.onInstalled.addListener(() => void refreshAll())
}
