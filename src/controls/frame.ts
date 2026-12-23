// 样张页里的一半（浅色或深色），跑在自己的框里。
// 先把数据和联网隔开，再加载真的组件；顺序不能反，所以后面那些只用动态加载。
import { enterSandbox } from './sandbox'
import { sampleStorage } from './samples'
import { FRAME_MESSAGE, type FrameReport, type Look } from './look'

const say = (text: string) => {
  const p = document.createElement('p')
  p.textContent = text
  p.style.cssText = 'padding: 24px; font: 14px/1.6 sans-serif'
  document.body.replaceChildren(p)
  return p
}

// 标签页在后台打开时浏览器不画，组件的动画收不了尾，等切过来再开始
const whenVisible = () =>
  new Promise<void>((resolve) => {
    if (document.visibilityState === 'visible') return resolve()
    const check = () => {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', check)
      resolve()
    }
    document.addEventListener('visibilitychange', check)
  })

export const openFrame = async (look: Look) => {
  let page: HTMLElement
  const failed = enterSandbox(sampleStorage(look.theme, look.accent))
  if (failed.length) {
    page = say(`这一页没能和你的数据隔开（${failed.join('、')}），所以没有画样张。`)
  } else {
    try {
      await whenVisible()
      const { buildSheet } = await import('./sheet')
      page = (await buildSheet(look)).page
    } catch (error) {
      page = say(`样张没画出来：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const report = () => {
    const message: FrameReport = {
      type: FRAME_MESSAGE,
      theme: look.theme,
      height: Math.ceil(page.getBoundingClientRect().height),
    }
    window.parent.postMessage(message, location.origin)
  }
  new ResizeObserver(report).observe(page)
  report()
}
