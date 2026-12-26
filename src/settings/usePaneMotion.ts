import { nextTick, onMounted, onUnmounted, ref } from 'vue'

// 侧栏从右边滑进来、滑出去。用 JS 驱动（Web Animations），而不是 CSS 过渡：
// 设置面板第一帧要排版和绘制整块侧栏（圆角、阴影、几十个控件），这一帧很慢。
// CSS 过渡在这一帧开始前就计时了，等画面出来时滑入已经播完，看起来就是"啪"地出现；
// 关闭时也一样，侧栏要先单独成层才能动，结果卡住再直接消失。
// 现在先让侧栏停在屏幕外画好第一帧，确认画出来以后再开始滑；关闭也改成同样的动画，开始时间从真正画出第一帧算起。
// 侧栏不能常驻 will-change / transform：里面的下拉列表是 position: fixed，会被它截住。
const ENTER = { duration: 420, easing: 'cubic-bezier(0.17, 0.84, 0.44, 1)' }
// 关闭：起步稍缓一点点，随即走掉大半，最后页面慢慢落回原位。
// 以前是先慢后快（加速），页面要停在屏幕上，用加速曲线会先愣一下再猛地撞停
const LEAVE = { duration: 300, easing: 'cubic-bezier(0.3, 0, 0, 1)' }
const OFFSCREEN = 'translateX(calc(100% + 24px))'

const pageRoot = () => document.getElementById('app')

const afterPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

interface PaneMotionOptions {
  isOpen: () => boolean
  // 面板已经打开、量得到位置了（还在屏幕外）
  onShown: () => void
}

export function usePaneMotion(options: PaneMotionOptions) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  // 屏幕够宽时侧栏不挡住页面：页面往左让开，改动直接看得到
  const wide = window.matchMedia('(min-width: 1560px)')
  const aside = ref(wide.matches)
  // settings-aside（页面让位）在 enter 里、侧栏真正开始滑的那一刻再加，在 leave 里和侧栏滑出同一刻去掉
  const measure = () => {
    aside.value = wide.matches
  }

  let motion: Animation[] = []

  const stopMotion = () => {
    motion.forEach((a) => a.cancel())
    motion = []
  }

  // 还没滑到位就关：Vue 会先取消滑入再开始滑出。先把侧栏定在当前位置，滑出才能从这里开始，而不是先跳回终点
  const enterCancelled = () => {
    motion.forEach((a) => {
      try {
        a.commitStyles()
      } catch {
        // 元素不可见时 commitStyles 会报错，忽略即可
      }
    })
    stopMotion()
  }

  // 关闭时页面右移回原位也用 JS 驱动，和侧栏滑出同一刻开始、同一时长和曲线。
  // 以前是删掉 settings-aside 后交给 #app 的 CSS 过渡（420ms 先快后慢），侧栏却是 240ms 先慢后快，两边对不上。
  let appShift: Animation | null = null

  // 关到一半又打开：把页面定在当前位置，交回 CSS 过渡从这里接着往左让
  const releasePage = () => {
    const app = pageRoot()
    if (appShift && app) {
      try {
        appShift.commitStyles()
      } catch {
        // 元素不可见时 commitStyles 会报错，直接回到终点即可
      }
      appShift.cancel()
      void getComputedStyle(app).transform
    }
    appShift = null
    if (app) app.style.transition = ''
  }

  const enter = (el: Element, done: () => void) => {
    const dialog = el as HTMLDialogElement
    const pane = dialog.querySelector<HTMLElement>('.pane')
    releasePage()
    if (!dialog.open) dialog.showModal()
    void nextTick(options.onShown)
    if (!pane || reducedMotion.matches) {
      pageRoot()?.style.removeProperty('transform')
      document.documentElement.classList.toggle('settings-aside', aside.value)
      done()
      return
    }
    // 先停在起点（屏幕外、背景透明）把第一帧画好
    const backdrop = getComputedStyle(dialog).backgroundColor
    pane.style.transform = OFFSCREEN
    dialog.style.backgroundColor = 'transparent'
    void afterPaint().then(() => {
      if (!dialog.isConnected || !options.isOpen()) return
      pane.style.transform = ''
      dialog.style.backgroundColor = ''
      // 页面往左让位和侧栏滑入同一刻开始
      pageRoot()?.style.removeProperty('transform')
      document.documentElement.classList.toggle('settings-aside', aside.value)
      const slide = pane.animate([{ transform: OFFSCREEN }, { transform: 'none' }], ENTER)
      motion = [slide, dialog.animate([{ backgroundColor: 'transparent' }, { backgroundColor: backdrop }], { duration: 300, easing: 'ease' })]
      slide.finished.then(() => {
        motion = []
        done()
      }, () => {})
    })
  }

  const leave = (el: Element, done: () => void) => {
    const dialog = el as HTMLDialogElement
    const pane = dialog.querySelector<HTMLElement>('.pane')
    // 还没滑到位就关：从当前位置往回滑
    const from = pane ? getComputedStyle(pane).transform : 'none'
    const backdrop = getComputedStyle(dialog).backgroundColor
    const app = pageRoot()
    const pageFrom = app ? getComputedStyle(app).transform : 'none'
    stopMotion()
    releasePage()
    app?.style.removeProperty('transform')
    if (!pane || reducedMotion.matches) {
      document.documentElement.classList.remove('settings-aside')
      done()
      return
    }
    // 页面从当前位置回原位，关掉 #app 的 CSS 过渡，免得两套动画叠在一起
    if (app && pageFrom !== 'none') app.style.transition = 'none'
    document.documentElement.classList.remove('settings-aside')
    const slide = pane.animate([{ transform: from === 'none' ? 'none' : from }, { transform: OFFSCREEN }], { ...LEAVE, fill: 'forwards' })
    motion = [slide, dialog.animate([{ backgroundColor: backdrop }, { backgroundColor: 'transparent' }], { ...LEAVE, fill: 'forwards' })]
    if (app && pageFrom !== 'none') {
      const shift = app.animate([{ transform: pageFrom }, { transform: 'none' }], LEAVE)
      appShift = shift
      shift.finished.then(() => {
        if (appShift !== shift) return
        appShift = null
        app.style.transition = ''
      }, () => {})
    }
    slide.finished.then(() => {
      motion = []
      done()
    }, () => done())
  }

  const onWideChange = () => {
    if (!options.isOpen()) return
    measure()
    document.documentElement.classList.toggle('settings-aside', aside.value)
  }
  onMounted(() => wide.addEventListener('change', onWideChange))
  onUnmounted(() => {
    wide.removeEventListener('change', onWideChange)
    releasePage()
    pageRoot()?.style.removeProperty('transform')
    document.documentElement.classList.remove('settings-aside')
  })

  return { aside, measure, enter, leave, enterCancelled }
}
