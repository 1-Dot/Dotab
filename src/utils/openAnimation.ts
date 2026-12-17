import type { OpenAnimation } from '../stores/settings'

// 实验功能：点快捷方式时播一段短动画，跳转在动画开始时就发出。
// 浏览器在新网页拿到内容之前会一直显示当前页面、继续播动画，所以加载和动画是同时进行的，
// 网站很快时新网页会在动画中途直接出来。
// fade：图标原地放大并淡出，页面内容同时轻轻淡掉。
// grow：图标的底板按弹簧曲线变形铺满整个窗口（位置、大小、圆角一起变），像 iOS 打开 App。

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

// 弹簧曲线：像 iOS 打开 App 那样，先快后慢、最后几乎不察觉地轻轻落定。
// response 是弹簧来回一次大约的时长（秒），damping 小于 1 时会有一点点过冲。
// 返回整个动画的时长和对应的 CSS linear() 缓动。
const springEasing = (response: number, damping: number) => {
  const w0 = (2 * Math.PI) / response
  const wd = w0 * Math.sqrt(1 - damping * damping)
  const x = (t: number) =>
    1 - Math.exp(-damping * w0 * t) * (Math.cos(wd * t) + ((damping * w0) / wd) * Math.sin(wd * t))
  // 找到停稳的时刻：此后偏差一直小于 0.1%
  let end = 0
  for (let t = 0; t < 3; t += 0.004) if (Math.abs(x(t) - 1) > 0.001) end = t
  end += 0.004
  const steps = 48
  const points: string[] = []
  for (let i = 0; i <= steps; i++) {
    const v = i === steps ? 1 : x((end * i) / steps)
    points.push(String(Math.round(v * 10000) / 10000))
  }
  return { duration: Math.round(end * 1000), easing: `linear(${points.join(', ')})` }
}

const supportsLinearEasing = () =>
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timing-function', 'linear(0, 1)')

// grow：底板的位置、大小、圆角一起按弹簧曲线变形铺满窗口。
// 图标跟着底板居中放大并很快淡掉，底色同时过渡成页面的颜色，背后的页面轻轻往里缩，
// 整体读起来像图标“长成”了要打开的网页。
const growLikeIOS = (
  fly: HTMLElement,
  rect: DOMRect,
  computed: { backgroundColor: string; borderRadius: string; borderColor: string; boxShadow: string },
) => {
  const spring = supportsLinearEasing()
    ? springEasing(0.46, 0.88)
    : { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)' }
  const W = window.innerWidth
  const H = window.innerHeight

  // 底板：位置、大小、圆角一起走弹簧
  tag(
    fly.animate(
      [
        { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, borderRadius: computed.borderRadius },
        { left: '0px', top: '0px', width: `${W}px`, height: `${H}px`, borderRadius: '0px' },
      ],
      { duration: spring.duration, easing: spring.easing, fill: 'forwards' },
    ),
  )
  // 颜色、描边、阴影：前段就换成页面底色，铺满前描边和阴影已经消失
  tag(
    fly.animate(
      [
        { backgroundColor: computed.backgroundColor, borderColor: computed.borderColor, boxShadow: computed.boxShadow },
        { backgroundColor: pageBackground(), borderColor: 'transparent', boxShadow: 'none' },
      ],
      { duration: Math.round(spring.duration * 0.55), easing: 'cubic-bezier(.33,0,.2,1)', fill: 'forwards' },
    ),
  )
  // 图标：跟着底板放大（比底板慢得多），在前 40% 里淡掉
  const grow = Math.min(2.6, Math.max(1.6, Math.min(W, H) / rect.width / 6))
  ;(Array.from(fly.children) as HTMLElement[]).forEach((el) =>
    tag(
      el.animate(
        [
          { transform: 'scale(1)', opacity: 1 },
          { transform: `scale(${(1 + (grow - 1) * 0.45).toFixed(3)})`, opacity: 0, offset: 0.4 },
          { transform: `scale(${grow.toFixed(3)})`, opacity: 0 },
        ],
        { duration: spring.duration, easing: spring.easing, fill: 'forwards' },
      ),
    ),
  )
  // 背后的页面以图标为中心轻轻缩小、淡一点，像主屏幕退到后面
  const content = document.querySelector<HTMLElement>('.content-container')
  if (content) {
    const box = content.getBoundingClientRect()
    const ox = rect.left + rect.width / 2 - box.left
    const oy = rect.top + rect.height / 2 - box.top
    tag(
      content.animate(
        [
          { transform: 'scale(1)', opacity: 1, transformOrigin: `${ox}px ${oy}px` },
          { transform: 'scale(.94)', opacity: .75, transformOrigin: `${ox}px ${oy}px` },
        ],
        { duration: spring.duration, easing: spring.easing, fill: 'forwards' },
      ),
    )
  }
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
    growLikeIOS(fly, rect, computed)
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
