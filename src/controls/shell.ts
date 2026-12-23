// 样张页的外壳：左浅右深两个框，框里各画一份（frame.ts）。
// 深浅色只能整页切换，不能一页里一半一半，所以用两个框。
// 这里只读设置里的深浅色和强调色，什么都不写。
import '../styles/main.scss'
import './controls.scss'
import { parseSettings } from '../model/settings'
import { LOCAL_KEYS, SETTINGS_KEY, localGetJson } from '../data/storageKeys'
import { CHANGELOG } from '../data/changelog'
import { PARTS, type PartId } from './catalog'
import { FRAME_MESSAGE, lookToQuery, type FrameReport, type Look } from './look'

const readLook = async (): Promise<Omit<Look, 'theme'>> => {
  let stored: unknown
  try {
    stored = (await globalThis.chrome?.storage?.local.get([SETTINGS_KEY]))?.[SETTINGS_KEY]
  } catch {
    // 读不到就用默认蓝
  }
  const settings = parseSettings(stored)
  if (settings.themeMode !== 'system') document.documentElement.dataset.theme = settings.themeMode
  return { accent: settings.accent, auto: localGetJson<{ light: string; dark: string }>(LOCAL_KEYS.autoAccent) }
}

const isMac = () => /mac/i.test(navigator.platform)

const drawHead = () => {
  const head = document.createElement('header')
  head.className = 'shell-head no-select'
  const keys = isMac() ? ['⌥⌘I', '⇧⌘P'] : ['F12', 'Ctrl+Shift+P']
  const title = document.createElement('h1')
  title.textContent = '控件样张'
  const version = document.createElement('span')
  version.className = 'shell-version'
  version.textContent = CHANGELOG[0].version
  title.append(version)
  const about = document.createElement('p')
  about.textContent = '左浅右深，同一个编号是同一个控件。里面的内容是示例，不会动你的快捷方式和设置。'
  const capture = document.createElement('p')
  capture.textContent = `截整页：按 ${keys[0]}，再按 ${keys[1]}，输入 screenshot 或“截图”，选整页的那一项。一块截一张。`
  head.append(title, about, capture)
  return head
}

// 三块之间切换：两个框里都只留这一块，框的高度跟着变
const drawParts = (panes: HTMLElement[]) => {
  const bar = document.createElement('nav')
  bar.className = 'shell-parts no-select'
  bar.setAttribute('aria-label', '样张分块')
  let current: PartId = PARTS[0].id
  const show = () => {
    for (const button of bar.querySelectorAll('button')) {
      if (button.dataset.part === current) button.setAttribute('aria-current', 'true')
      else button.removeAttribute('aria-current')
    }
    for (const pane of panes) {
      const root = pane.querySelector('iframe')?.contentDocument?.documentElement
      if (root) root.dataset.part = current
    }
  }
  for (const { id, name } of PARTS) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.part = id
    button.textContent = name
    button.addEventListener('click', () => {
      current = id
      show()
    })
    bar.append(button)
  }
  show()
  return { bar, show }
}

const TIMEOUT = 60_000

// 放一个框，等它画好
const openPane = (pane: HTMLElement, look: Look, onReady: () => void) =>
  new Promise<void>((resolve) => {
    const frame = document.createElement('iframe')
    frame.title = look.theme === 'dark' ? '深色样张' : '浅色样张'
    frame.src = `${location.pathname}?${lookToQuery(look)}`
    window.addEventListener('message', (event: MessageEvent<FrameReport>) => {
      if (event.source !== frame.contentWindow || event.data?.type !== FRAME_MESSAGE) return
      frame.style.height = `${event.data.height}px`
      if (pane.classList.contains('is-ready')) return
      pane.classList.add('is-ready')
      onReady()
      resolve()
    })
    setTimeout(resolve, TIMEOUT)
    pane.append(frame)
  })

export const openShell = async () => {
  const look = await readLook()
  const panes = (['light', 'dark'] as const).map((theme) => {
    const pane = document.createElement('div')
    pane.className = 'shell-pane'
    pane.dataset.wait = '正在排样张…'
    return { theme, pane }
  })
  const columns = document.createElement('div')
  columns.className = 'shell-panes'
  columns.append(...panes.map(({ pane }) => pane))
  const parts = drawParts(panes.map(({ pane }) => pane))
  document.body.append(drawHead(), parts.bar, columns)
  // 一个画完再画另一个：组件会抢输入焦点，两边一起画会互相打断
  for (const { theme, pane } of panes) await openPane(pane, { ...look, theme }, parts.show)
}
