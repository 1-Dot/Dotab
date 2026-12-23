import type { OpenAnimation } from '../stores/settings'
import { SESSION_KEYS } from '../data/storageKeys'
import { FLY_CLASS, cleanup } from './openAnimation'

// 243 后退时收回到图标：从新标签页打开网站后，在同一个标签页里按后退回到新标签页，
// 页面从整个窗口收回到这个网站的图标，是打开动画倒过来。
// 从子页面、推荐、稍后读打开的也收回到图标（收到哪个由 open/openPage.ts 定），那里早就没有原来那一行了。
// 打开时记下是哪个图标（这个标签页自己的 sessionStorage，再在历史记录这一项上做个记号），
// 后退回来时新标签页是重新打开的，页面一开始就先铺一层和打开动画最后一帧一样的底板，
// 等图标排好再把底板收回到它的位置。
// 只认紧接着的那一次回到新标签页；刷新、从别处打开新标签页都不播，记录用一次就丢。

const SESSION_KEY = SESSION_KEYS.openReturn
const STATE_KEY = 'dotabOpenReturn'
const DURATION = 500
const EMPHASIZED = 'cubic-bezier(.2,0,0,1)'
// 打开时圆角用 (.3,0,.8,.15)：前面一直圆，快铺满才收直。收回时倒过来：一离开全屏就先圆起来
const RADIUS_EASE = 'cubic-bezier(.2,.85,.7,1)'
const FADE_EASE = 'cubic-bezier(.2,.8,.2,1)'
const FADE_DURATION = 240
// 页面一直没排好（出错之类）时，底板最多盖这么久
const COVER_TIMEOUT = 4000

interface ReturnRecord {
  token: string
  id: string
  mode: Exclude<OpenAnimation, 'off'>
  // 图标当时的样子，回来时照着重建底板，和打开动画最后一帧对得上
  html: string
  // 历史记录上的记号写没写成；写成了，回来时要对上记号才播
  marked: boolean
}

let pending: ReturnRecord | null = null
// 这一页是不是后退回来、播了收回动画（播完也一直算）：页面和壁纸自己的入场动画都不播
let cameBack = false
let coverTimer = 0

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const tag = (animation: Animation) => {
  animation.id = 'dotab-open'
  return animation
}

const stateObject = (): Record<string, unknown> => {
  const state = history.state as unknown
  return state && typeof state === 'object' && !Array.isArray(state)
    ? { ...(state as Record<string, unknown>) }
    : {}
}

/** 打开动画播起来、跳转发出之前调用：记下是哪个图标 */
export const rememberForReturn = (mode: OpenAnimation, id: string, icon: HTMLElement) => {
  if (mode === 'off') return
  const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  // 图标已经被打开动画藏起来了，记下的是它平时的样子
  const copy = icon.cloneNode(true) as HTMLElement
  copy.style.removeProperty('visibility')
  if (!copy.getAttribute('style')) copy.removeAttribute('style')
  delete copy.dataset.openHidden
  let marked = false
  try {
    history.replaceState({ ...stateObject(), [STATE_KEY]: token }, '')
    marked = (history.state as Record<string, unknown> | null)?.[STATE_KEY] === token
  } catch {
    // 写不了就只靠 sessionStorage
  }
  const record: ReturnRecord = { token, id, mode, html: copy.outerHTML, marked }
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(record))
  } catch {
    // 存不了就不播
  }
}

/** 直接跳走、没有展开时调用：把上一次没用掉的记录丢掉，后退时不会收回到不相干的图标 */
export const forgetReturn = () => {
  try {
    sessionStorage.removeItem(SESSION_KEY)
    const state = stateObject()
    if (!(STATE_KEY in state)) return
    delete state[STATE_KEY]
    history.replaceState(Object.keys(state).length ? state : null, '')
  } catch {
    // 清不掉就算了
  }
}

const isRecord = (value: unknown): value is ReturnRecord => {
  const r = value as ReturnRecord | null
  return (
    !!r &&
    typeof r.token === 'string' &&
    typeof r.id === 'string' &&
    typeof r.html === 'string' &&
    (r.mode === 'grow' || r.mode === 'fade')
  )
}

const navigationType = () => {
  try {
    return (
      performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    )?.type
  } catch {
    return undefined
  }
}

/**
 * 页面一打开就调用（只调一次）：这次是不是从快捷方式打开的网站后退回来。
 * 不管是不是，都把记录丢掉，下次回到新标签页不会再播。
 * restored：页面是从浏览器的往返缓存里原样恢复的（这时不看导航类型）
 */
export const takeReturnRecord = (restored = false): boolean => {
  pending = null
  let record: unknown = null
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    sessionStorage.removeItem(SESSION_KEY)
    record = raw ? JSON.parse(raw) : null
  } catch {
    record = null
  }
  const state = stateObject()
  const mark = state[STATE_KEY]
  if (mark !== undefined) {
    delete state[STATE_KEY]
    try {
      history.replaceState(Object.keys(state).length ? state : null, '')
    } catch {
      // 清不掉也没关系，记录已经丢了
    }
  }
  if (!isRecord(record)) return false
  if (!restored && navigationType() !== 'back_forward') return false
  if (record.marked && mark !== record.token) return false
  if (reducedMotion()) return false
  pending = record
  cameBack = true
  return true
}

/** 这一页是从网站后退回来、播收回动画的：页面和壁纸自己的入场动画就不播了 */
export const isReturning = () => cameBack

// 从记下的样子重建图标，挂到 body 上（在快捷方式外面，样式表给的就是平时的样子）
const buildFly = (html: string): HTMLElement | null => {
  const template = document.createElement('template')
  template.innerHTML = html.trim()
  const fly = template.content.firstElementChild
  if (!(fly instanceof HTMLElement) || !fly.classList.contains('shortcut-icon-container'))
    return null
  fly.querySelectorAll('script, iframe, object, embed').forEach((el) => el.remove())
  fly.classList.add(FLY_CLASS)
  return fly
}

interface Look {
  backgroundColor: string
  border: string
  borderColor: string
  borderRadius: string
  boxShadow: string
  cornerShape: string
}

const readLook = (fly: HTMLElement): Look => {
  const resting = getComputedStyle(fly)
  return {
    backgroundColor: resting.backgroundColor,
    border: resting.border,
    borderColor: resting.borderColor,
    borderRadius: resting.borderRadius,
    boxShadow: resting.boxShadow,
    cornerShape: resting.getPropertyValue('corner-shape'),
  }
}

const isDark = (color: string) => {
  const m = color.match(/\d+(\.\d+)?/g)
  if (!m || m.length < 3) return false
  const [r, g, b] = m.slice(0, 3).map(Number)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128
}

const pageBackground = () => {
  const body = getComputedStyle(document.body).backgroundColor
  return body && body !== 'rgba(0, 0, 0, 0)'
    ? body
    : getComputedStyle(document.documentElement).backgroundColor
}

// 压暗多少和打开时一样
const scrimOpacity = () => (isDark(pageBackground()) ? 0.32 : 0.14)

let cover: { fly: HTMLElement; scrim: HTMLElement; look: Look } | null = null

/**
 * 页面一打开、还没显示内容之前调用：先铺上打开动画最后一帧的样子（整个窗口是图标底板的颜色，图标在正中放大 2.4 倍），
 * 免得先闪一下空页面。只有展开模式需要；淡出模式最后一帧本来就是空的。
 */
export const showReturnCover = () => {
  if (!pending || pending.mode !== 'grow' || !document.body) return
  const fly = buildFly(pending.html)
  if (!fly) return
  const scrim = document.createElement('div')
  scrim.className = FLY_CLASS
  Object.assign(scrim.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2999',
    pointerEvents: 'none',
    background: '#000',
    opacity: String(scrimOpacity()),
  })
  document.body.append(scrim)
  document.body.append(fly)
  const look = readLook(fly)
  Object.assign(fly.style, {
    position: 'fixed',
    left: '0px',
    top: '0px',
    width: `${window.innerWidth}px`,
    height: `${window.innerHeight}px`,
    margin: '0',
    zIndex: '3000',
    pointerEvents: 'none',
    background: look.backgroundColor,
    border: look.border,
    borderColor: 'transparent',
    borderRadius: '0px',
    boxShadow: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    transition: 'none',
  })
  fly.style.setProperty('corner-shape', look.cornerShape || 'superellipse(1.5)')
  ;(Array.from(fly.children) as HTMLElement[]).forEach((el) => {
    el.style.transform = 'scale(2.4)'
  })
  cover = { fly, scrim, look }
  coverTimer = window.setTimeout(() => finish(), COVER_TIMEOUT)
}

const finish = () => {
  window.clearTimeout(coverTimer)
  pending = null
  cover = null
  cleanup()
}

// 找不到图标（删了、被搜索筛掉、在窗口外面）：底板就地淡掉
const fadeCoverAway = () => {
  if (!cover) return finish()
  const { fly, scrim } = cover
  const done = tag(
    fly.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 200,
      easing: 'ease-out',
      fill: 'forwards',
    }),
  )
  tag(
    scrim.animate([{ opacity: scrim.style.opacity }, { opacity: 0 }], {
      duration: 200,
      fill: 'forwards',
    }),
  )
  done.finished.then(finish, finish)
}

const findIcon = (id: string) => {
  const grid = document.querySelector('.shortcuts-grid')
  const link = grid?.querySelector<HTMLElement>(`[data-shortcut-id="${CSS.escape(id)}"]`)
  return link?.querySelector<HTMLElement>('.shortcut-icon-container') ?? null
}

const visible = (rect: DOMRect) =>
  rect.width > 0 &&
  rect.height > 0 &&
  rect.bottom > 0 &&
  rect.right > 0 &&
  rect.top < window.innerHeight &&
  rect.left < window.innerWidth

const shrinkContent = (rect: DOMRect, from: Keyframe, duration: number, easing: string) => {
  const content = document.querySelector<HTMLElement>('.content-container')
  if (!content) return
  const box = content.getBoundingClientRect()
  const origin = `${rect.left + rect.width / 2 - box.left}px ${rect.top + rect.height / 2 - box.top}px`
  tag(
    content.animate(
      [
        { ...from, transformOrigin: origin },
        { opacity: 1, transform: 'scale(1)', transformOrigin: origin },
      ],
      {
        duration,
        easing,
        fill: 'forwards',
      },
    ),
  )
}

// 展开模式倒过来：窗口从整个窗口收回到图标，曲线还是先快后慢，最后轻轻落在图标上；
// 圆角一离开全屏就圆起来；描边和阴影在前 40% 回来；图标从 2.4 倍缩回；桌面从 .92 回到原大，压暗退掉
const collapse = (icon: HTMLElement, rect: DOMRect) => {
  if (!cover) {
    // 底板还没铺（记下时是淡出模式，后来改成了展开）：现铺一层
    pending = { ...pending!, mode: 'grow' }
    showReturnCover()
    if (!cover) return finish()
  }
  const { fly, scrim, look } = cover!
  const W = window.innerWidth
  const H = window.innerHeight
  const radius = parseFloat(look.borderRadius) || 0
  icon.style.visibility = 'hidden'
  icon.dataset.openHidden = '1'

  const bounds = tag(
    fly.animate(
      [
        { left: '0px', top: '0px', width: `${W}px`, height: `${H}px` },
        {
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        },
      ],
      { duration: DURATION, easing: EMPHASIZED, fill: 'forwards' },
    ),
  )
  tag(
    fly.animate([{ borderRadius: '0px' }, { borderRadius: `${radius}px` }], {
      duration: DURATION,
      easing: RADIUS_EASE,
      fill: 'forwards',
    }),
  )
  tag(
    fly.animate(
      [
        { borderColor: 'transparent', boxShadow: 'none' },
        { borderColor: look.borderColor, boxShadow: look.boxShadow, offset: 0.4 },
        { borderColor: look.borderColor, boxShadow: look.boxShadow },
      ],
      { duration: DURATION, easing: 'linear', fill: 'forwards' },
    ),
  )
  ;(Array.from(fly.children) as HTMLElement[]).forEach((el) =>
    tag(
      el.animate([{ transform: 'scale(2.4)' }, { transform: 'scale(1)' }], {
        duration: DURATION,
        easing: EMPHASIZED,
        fill: 'forwards',
      }),
    ),
  )
  tag(
    scrim.animate([{ opacity: scrim.style.opacity }, { opacity: 0 }], {
      duration: DURATION,
      easing: EMPHASIZED,
      fill: 'forwards',
    }),
  )
  shrinkContent(rect, { opacity: 1, transform: 'scale(.92)' }, DURATION, EMPHASIZED)
  bounds.finished.then(finish, finish)
}

// 淡出模式倒过来：图标从 2.4 倍、透明缩回原位显出来，页面内容同时淡入
const fadeBack = (icon: HTMLElement, rect: DOMRect) => {
  const fly = buildFly(pending!.html)
  if (!fly) return finish()
  document.body.append(fly)
  const look = readLook(fly)
  Object.assign(fly.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: '0',
    zIndex: '3000',
    pointerEvents: 'none',
    background: look.backgroundColor,
    border: look.border,
    borderRadius: look.borderRadius,
    boxShadow: look.boxShadow,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    transition: 'none',
  })
  fly.style.setProperty('corner-shape', look.cornerShape || 'superellipse(1.5)')
  icon.style.visibility = 'hidden'
  icon.dataset.openHidden = '1'
  const done = tag(
    fly.animate(
      [
        { transform: 'scale(2.4)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: FADE_DURATION, easing: FADE_EASE, fill: 'forwards' },
    ),
  )
  shrinkContent(rect, { opacity: 0, transform: 'scale(.985)' }, FADE_DURATION, FADE_EASE)
  done.finished.then(finish, finish)
}

/**
 * 页面内容挂上去之后（图标已经排好位置）马上调用，在下一帧画出来之前把动画开起来。
 * mode 是现在设置里的打开动画；关掉了就不播。
 */
export const playReturnAnimation = (mode: OpenAnimation) => {
  if (!pending) return
  try {
    if (mode === 'off' || reducedMotion()) return finish()
    const icon = findIcon(pending.id)
    const rect = icon?.getBoundingClientRect()
    if (!icon || !rect || !visible(rect) || typeof icon.animate !== 'function')
      return fadeCoverAway()
    if (mode === 'grow') collapse(icon, rect)
    else {
      // 记下时是展开、现在改成了淡出：铺着的底板直接去掉
      cover?.fly.remove()
      cover?.scrim.remove()
      cover = null
      fadeBack(icon, rect)
    }
  } catch {
    finish()
  }
}

// 浏览器把离开前的页面原样恢复（往返缓存）时：打开动画留下的东西已经清掉，这里接着播收回
if (typeof window !== 'undefined') {
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return
    let mode: OpenAnimation = 'off'
    try {
      const raw = sessionStorage.getItem(SESSION_KEY)
      const record = raw ? (JSON.parse(raw) as unknown) : null
      if (isRecord(record)) mode = record.mode
    } catch {
      // 读不了就不播
    }
    if (!takeReturnRecord(true)) return
    showReturnCover()
    playReturnAnimation(mode)
  })
}
