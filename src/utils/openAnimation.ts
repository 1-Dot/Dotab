import type { OpenAnimation } from '../stores/settings'

// 实验功能：点快捷方式时播一段短动画，跳转在动画开始时就发出。
// 浏览器在新网页拿到内容之前会一直显示当前页面、继续播动画，所以加载和动画是同时进行的，
// 网站很快时新网页会在动画中途直接出来。
// fade：图标原地放大并淡出，页面内容同时轻轻淡掉。
// grow：图标的底板展开铺满整个窗口，像是变成了要打开的网页。

const EASE = 'cubic-bezier(.2,.8,.2,1)'
const FLY_CLASS = 'dotab-open-fly'

let leftoverGuard: (() => void) | null = null

const cleanup = () => {
  leftoverGuard?.()
  leftoverGuard = null
  document.querySelectorAll(`.${FLY_CLASS}`).forEach((el) => el.remove())
  document.querySelectorAll<HTMLElement>('[data-open-hidden]').forEach((el) => {
    el.style.visibility = ''
    delete el.dataset.openHidden
  })
  document.getAnimations().forEach((a) => {
    if ((a as Animation & { id: string }).id === 'dotab-open') a.cancel()
  })
}

// 按返回键时浏览器可能直接恢复离开前的页面，这时把动画留下的东西清掉
if (typeof window !== 'undefined') {
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) cleanup()
  })
}

const pageBackground = () => {
  const body = getComputedStyle(document.body).backgroundColor
  return body && body !== 'rgba(0, 0, 0, 0)' ? body : getComputedStyle(document.documentElement).backgroundColor
}

const tag = (animation: Animation) => {
  animation.id = 'dotab-open'
  return animation
}

// 跳转没有离开这一页（比如链接是下载、或服务器不返回网页）时，动画留下的底板会一直盖着页面。
// 用户一动鼠标、键盘或滚轮就说明还在这一页，把它清掉；10 秒后也清掉。
const guardLeftovers = () => {
  const events = ['pointerdown', 'keydown', 'wheel'] as const
  const clear = () => cleanup()
  const timer = window.setTimeout(clear, 10000)
  events.forEach((type) => window.addEventListener(type, clear, { capture: true, once: true }))
  leftoverGuard = () => {
    window.clearTimeout(timer)
    events.forEach((type) => window.removeEventListener(type, clear, { capture: true }))
  }
}

/**
 * 播放打开动画，并在动画开始时调用 navigate（只调用一次）。返回 false 表示没有播（交给原来的方式打开）。
 * navigate 只应该是当前页里的跳转；在新标签页打开或切到已开着的标签页时不要用这个动画。
 */
export const playOpenAnimation = (
  mode: OpenAnimation,
  link: HTMLElement,
  navigate: () => void,
): boolean => {
  if (mode === 'off') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  const icon = link.querySelector<HTMLElement>('.shortcut-icon-container')
  if (!icon || typeof icon.animate !== 'function') return false

  cleanup()
  const rect = icon.getBoundingClientRect()
  const fly = icon.cloneNode(true) as HTMLElement
  fly.classList.add(FLY_CLASS)
  // 复制图标当前的样子，放到最上层，脱离网格单独动
  // 点下去的那一刻图标带着按下状态的蓝色描边（:active 和 persist-active），不能照抄。
  // 复制件挂在 body 上，不在快捷方式里面，样式表给它的就是图标平时的样子，从它身上读描边和底色。
  document.body.append(fly)
  const resting = getComputedStyle(fly)
  const computed = {
    backgroundColor: resting.backgroundColor,
    border: resting.border,
    borderRadius: resting.borderRadius,
    borderColor: resting.borderColor,
    // 阴影用原位的：悬停时的阴影更深，起始画面和点下去时一致
    boxShadow: getComputedStyle(icon).boxShadow,
    cornerShape: resting.getPropertyValue('corner-shape'),
  }
  Object.assign(fly.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: '0',
    zIndex: '3000',
    pointerEvents: 'none',
    background: computed.backgroundColor,
    border: computed.border,
    borderRadius: computed.borderRadius,
    boxShadow: computed.boxShadow,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    transition: 'none',
  })
  fly.style.setProperty('corner-shape', computed.cornerShape || 'superellipse(1.5)')
  icon.style.visibility = 'hidden'
  icon.dataset.openHidden = '1'

  if (mode === 'fade') {
    tag(
      fly.animate(
        [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(2.4)', opacity: 0 },
        ],
        { duration: 240, easing: EASE, fill: 'forwards' },
      ),
    )
    const content = document.querySelector<HTMLElement>('.content-container')
    content?.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(.985)' },
      ],
      { duration: 240, easing: EASE, fill: 'forwards', id: 'dotab-open' },
    )
  } else {
    const inner = Array.from(fly.children) as HTMLElement[]
    inner.forEach((el) =>
      tag(
        el.animate(
          [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(1.6)', opacity: 0 },
          ],
          { duration: 200, easing: 'ease-out', fill: 'forwards' },
        ),
      ),
    )
    tag(
      fly.animate(
        [
          {
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            borderRadius: computed.borderRadius,
            borderColor: computed.borderColor,
            backgroundColor: computed.backgroundColor,
          },
          {
            left: '0px',
            top: '0px',
            width: `${window.innerWidth}px`,
            height: `${window.innerHeight}px`,
            borderRadius: '0px',
            // 铺满窗口时边框也收掉，窗口四周不留一圈线
            borderColor: 'transparent',
            backgroundColor: pageBackground(),
          },
        ],
        { duration: 300, easing: EASE, fill: 'forwards' },
      ),
    )
  }
  guardLeftovers()

  // 等复制件和动画的第一帧画出来再发跳转，这样即使网站极快，也至少看到动画开了个头。
  // 标签页在后台时不会有下一帧，用定时器兜底。navigate 只会被调用一次。
  let navigated = false
  const go = () => {
    if (navigated) return
    navigated = true
    navigate()
  }
  requestAnimationFrame(() => requestAnimationFrame(go))
  setTimeout(go, 50)
  return true
}
