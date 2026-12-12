import type { OpenAnimation } from '../stores/settings'

// 实验功能：点快捷方式时先播一段短动画，播完再跳转。
// fade：图标原地放大并淡出，页面内容同时轻轻淡掉。
// grow：图标的底板展开铺满整个窗口，像是变成了要打开的网页。

const EASE = 'cubic-bezier(.2,.8,.2,1)'
const FLY_CLASS = 'dotab-open-fly'

const cleanup = () => {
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

/**
 * 播放打开动画，播完调用 navigate。返回 false 表示没有播（交给原来的方式打开）。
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
  const computed = getComputedStyle(icon)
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
  })
  fly.style.setProperty('corner-shape', computed.getPropertyValue('corner-shape') || 'superellipse(1.5)')
  document.body.append(fly)
  icon.style.visibility = 'hidden'
  icon.dataset.openHidden = '1'

  let done = false
  const finish = () => {
    if (done) return
    done = true
    navigate()
  }

  let main: Animation
  if (mode === 'fade') {
    main = tag(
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
    main = tag(
      fly.animate(
        [
          {
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            borderRadius: computed.borderRadius,
            backgroundColor: computed.backgroundColor,
          },
          {
            left: '0px',
            top: '0px',
            width: `${window.innerWidth}px`,
            height: `${window.innerHeight}px`,
            borderRadius: '0px',
            backgroundColor: pageBackground(),
          },
        ],
        { duration: 300, easing: EASE, fill: 'forwards' },
      ),
    )
  }
  main.addEventListener('finish', finish)
  // 动画被打断或标签页在后台时也要跳转
  setTimeout(finish, 450)
  return true
}
