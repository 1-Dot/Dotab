// 一种深浅色的整页样张：准备好示例数据，拍完（stage.ts），排成一页（book.ts）。
// 只在隔离好以后才加载这个文件（见 frame.ts）。
import '../styles/main.scss'
import { shootAll } from './stage'
import './controls.scss'
import { Book, drawBook } from './book'
import { openStates } from './states'
import { initStorage } from '../utils/storage'
import { ACCENT_VARIABLE_NAMES, accentVariables } from '../data/accents'
import {
  READ_LATER_KEY,
  SETTINGS_KEY,
  SHORTCUTS_KEY,
  WALLPAPER_FAVORITES_KEY,
  WALLPAPER_KEY,
  WALLPAPER_RECENT_KEY,
} from '../data/storageKeys'
import type { Look } from './look'

// 拍的时候把过渡和动画都关掉，打开、关掉都一步到位；拍完去掉，样张上悬停照样有过渡
const holdStill = () => {
  const style = document.createElement('style')
  style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }'
  document.head.append(style)
  return () => style.remove()
}

// 样张只能看和悬停：点不开链接，提交不了，也拖不走
const makeInert = () => {
  const stop = (event: Event) => {
    if (!event.isTrusted) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  for (const type of ['click', 'auxclick', 'submit', 'dragstart']) document.addEventListener(type, stop, true)
}

export const buildSheet = async ({ theme, accent, auto }: Look): Promise<{ page: HTMLElement; problems: string[] }> => {
  await initStorage([
    SETTINGS_KEY,
    SHORTCUTS_KEY,
    READ_LATER_KEY,
    WALLPAPER_KEY,
    WALLPAPER_FAVORITES_KEY,
    WALLPAPER_RECENT_KEY,
  ])
  const book = new Book()
  const release = holdStill()
  const root = document.documentElement
  root.dataset.theme = theme
  await shootAll(book)

  // 页面收掉以后留下的东西清干净，深浅色和强调色换成要看的
  document.body.replaceChildren()
  document.body.removeAttribute('style')
  root.removeAttribute('style')
  root.dataset.theme = theme
  for (const name of ACCENT_VARIABLE_NAMES) root.style.removeProperty(name)
  for (const [name, value] of Object.entries(accentVariables(accent, theme === 'dark', auto))) {
    root.style.setProperty(name, value)
  }

  // 组件的样式都加载过了，这时改才改得全
  const failed = openStates()
  if (failed.length) book.problems.push(`${failed.length} 条样式没能套上状态：${failed.slice(0, 3).join('，')}`)

  const page = drawBook(book, theme === 'dark' ? '深色' : '浅色')
  document.body.append(page)
  makeInert()
  release()
  return { page, problems: book.problems }
}
