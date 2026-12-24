import type { OpenAnimation } from '../stores/settings'
import type { BoxSpot, Spot } from '../open/spot'

// 实验功能：打开网页时从点的地方播一段短动画，跳转在动画开始时就发出。
// 浏览器在新网页拿到内容之前会一直显示当前页面、继续播动画，所以加载和动画是同时进行的，
// 网站很快时新网页会在动画中途直接出来。
// fade：图标原地放大并淡出，页面内容同时轻轻淡掉。
// grow：图标的底板长成整个窗口，像手机桌面点开 App。
// 从哪里展开见 open/spot.ts；要打开网页请用 open/openPage.ts，它会决定播不播、跳去哪。

const EASE = 'cubic-bezier(.2,.8,.2,1)'
export const FLY_CLASS = 'dotab-open-fly'

let leftoverGuard: (() => void) | null = null
// 还没发出去的那次跳转
let dropNavigation: (() => void) | null = null

export const cleanup = () => {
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

/** 窗口正盖着页面（在长大，或者长好了等网站回应） */
export const isOpening = () => leftoverGuard !== null

/** 又要打开别的了：上一次还没来得及跳的不跳了 */
export const cancelOpening = () => {
  dropNavigation?.()
  if (isOpening()) cleanup()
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

// grow：像手机桌面点开 App。点下去的图标底板就是 App 的窗口：位置、大小一起从图标长到整个窗口，
// 曲线用 Material 3 的 emphasized（起步稍稍蓄力、很快冲出去、后面一长段慢慢收住，不回弹）。
// 图标留在窗口正中跟着放大，像启动画面；圆角前面基本保持，快铺满时才收成直角。
// 背后的桌面以图标为中心往里退一点、压暗，让窗口从桌面上浮出来。
const GROW_DURATION = 500
// 展开模式到这一刻才发跳转：窗口已经长到约 93%，剩下的只是最后慢慢收住的那一小段。
// 常见的快网站从发出跳转到换页大约 0.1–0.3 秒，换页时动画基本已经播完；慢网站则停在启动画面上等。
const GROW_NAVIGATE_AT = 300
const EMPHASIZED = 'cubic-bezier(.2,0,0,1)'

const isDark = (color: string) => {
  const m = color.match(/\d+(\.\d+)?/g)
  if (!m || m.length < 3) return false
  const [r, g, b] = m.slice(0, 3).map(Number)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128
}

// 铺在页面上、准备动起来的窗口
interface Stage {
  fly: HTMLElement
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
  computed: { borderRadius: string; borderColor: string; boxShadow: string }
  // 里面的图标从哪到哪
  glyph: { from: string; to: string }
  // 原来没有底板（菜单、推荐里的一行）：描边和阴影在刚离开原位时才出来
  lifts: boolean
}

const growLikeLauncher = ({ fly, rect, computed, glyph, lifts }: Stage) => {
  const W = window.innerWidth
  const H = window.innerHeight
  const radius = parseFloat(computed.borderRadius) || 0

  // 压暗层：在桌面和窗口之间
  const scrim = document.createElement('div')
  scrim.className = FLY_CLASS
  Object.assign(scrim.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2999',
    pointerEvents: 'none',
    background: '#000',
    opacity: '0',
  })
  document.body.insertBefore(scrim, fly)
  tag(
    scrim.animate([{ opacity: 0 }, { opacity: isDark(pageBackground()) ? 0.32 : 0.14 }], {
      duration: GROW_DURATION,
      easing: EMPHASIZED,
      fill: 'forwards',
    }),
  )

  // 窗口：位置和大小一条曲线
  tag(
    fly.animate(
      [
        { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` },
        { left: '0px', top: '0px', width: `${W}px`, height: `${H}px` },
      ],
      { duration: GROW_DURATION, easing: EMPHASIZED, fill: 'forwards' },
    ),
  )
  // 圆角：前段保持，后段才收掉
  tag(
    fly.animate([{ borderRadius: `${radius}px` }, { borderRadius: '0px' }], {
      duration: GROW_DURATION,
      easing: 'cubic-bezier(.3,0,.8,.15)',
      fill: 'forwards',
    }),
  )
  // 描边和阴影：窗口长大的过程中一直在，最后 40% 才淡掉；底色保持图标底板的颜色
  const edge = { borderColor: computed.borderColor, boxShadow: computed.boxShadow }
  const noEdge = { borderColor: 'transparent', boxShadow: 'none' }
  tag(
    fly.animate(
      [...(lifts ? [noEdge, { ...edge, offset: 0.12 }] : [edge]), { ...edge, offset: 0.6 }, noEdge],
      { duration: GROW_DURATION, easing: 'linear', fill: 'forwards' },
    ),
  )
  // 图标：留在正中，跟着窗口放大到 2.4 倍，不淡出，像启动画面
  ;(Array.from(fly.children) as HTMLElement[]).forEach((el) =>
    tag(
      el.animate([{ transform: glyph.from }, { transform: glyph.to }], {
        duration: GROW_DURATION,
        easing: EMPHASIZED,
        fill: 'forwards',
      }),
    ),
  )
  // 桌面：以图标为中心退后一点
  const content = document.querySelector<HTMLElement>('.content-container')
  if (content) {
    const box = content.getBoundingClientRect()
    const origin = `${rect.left + rect.width / 2 - box.left}px ${rect.top + rect.height / 2 - box.top}px`
    tag(
      content.animate(
        [
          { transform: 'scale(1)', transformOrigin: origin },
          { transform: 'scale(.92)', transformOrigin: origin },
        ],
        { duration: GROW_DURATION, easing: EMPHASIZED, fill: 'forwards' },
      ),
    )
  }
  recedeWallpaper(rect.left + rect.width / 2, rect.top + rect.height / 2, GROW_DURATION, EMPHASIZED)
}

// 壁纸跟着往后退：稍微变糊、压暗，以点开的地方为中心轻轻放大一点，像手机打开应用时后面的桌面被推开。
// 只动柔化背景图的那层（没开柔化背景图时没有它，就不动）；和别的动画一样，清理时一起撤掉
const recedeWallpaper = (x: number, y: number, duration: number, easing: string) => {
  const wallpaper = document.querySelector<HTMLElement>('.page-backdrop')
  if (!wallpaper) return
  const dark = isDark(pageBackground())
  tag(
    wallpaper.animate(
      [
        { transform: 'scale(1)', filter: 'blur(0px) brightness(1)', transformOrigin: `${x}px ${y}px` },
        {
          transform: 'scale(1.03)',
          filter: `blur(10px) brightness(${dark ? 0.8 : 0.93})`,
          transformOrigin: `${x}px ${y}px`,
        },
      ],
      { duration, easing, fill: 'forwards' },
    ),
  )
}

// 跳转没有离开这一页（比如链接是下载、或服务器不返回网页）时，动画留下的底板会一直盖着页面。
// 用户一动鼠标、键盘或滚轮就说明还在这一页，把它清掉；10 秒后也清掉。
const guardLeftovers = () => {
  const events = ['pointerdown', 'keydown', 'wheel'] as const
  // 用键盘打开时键还按着，自动重复的不算
  const clear = (event?: Event) => {
    if (!(event as KeyboardEvent | undefined)?.repeat) cleanup()
  }
  const timer = window.setTimeout(() => clear(), 10000)
  events.forEach((type) => window.addEventListener(type, clear, { capture: true }))
  leftoverGuard = () => {
    window.clearTimeout(timer)
    events.forEach((type) => window.removeEventListener(type, clear, { capture: true }))
  }
}

// 窗口脱离页面、铺在最上层，图标居中
const PLATE = {
  position: 'fixed',
  margin: '0',
  zIndex: '3000',
  pointerEvents: 'none',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
  transition: 'none',
}

// 从图标展开：复制图标当前的样子，放到最上层，脱离网格单独动
const stageTile = (icon: HTMLElement): Stage => {
  const rect = icon.getBoundingClientRect()
  const fly = icon.cloneNode(true) as HTMLElement
  fly.classList.add(FLY_CLASS)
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
    ...PLATE,
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    background: computed.backgroundColor,
    border: computed.border,
    borderRadius: computed.borderRadius,
    boxShadow: computed.boxShadow,
  })
  fly.style.setProperty('corner-shape', computed.cornerShape || 'superellipse(1.5)')
  icon.style.visibility = 'hidden'
  icon.dataset.openHidden = '1'
  return { fly, rect, computed, glyph: { from: 'scale(1)', to: 'scale(2.4)' }, lifts: false }
}

// 快捷方式图标放大到 2.4 倍时多大（35.7px 的图标），小图标也走到这么大
const SPLASH_SIZE = 35.7 * 2.4

// 从别的一块展开：照那一块的位置和圆角铺一块图标底板颜色的窗口，小图标从原位走到正中。
// 窗口从头到尾都盖得住原来那一块，所以原来的不用藏。
const stageBox = ({ box, radius, glyph }: BoxSpot): Stage => {
  const fly = document.createElement('div')
  fly.className = FLY_CLASS
  Object.assign(fly.style, {
    ...PLATE,
    boxSizing: 'border-box',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    background: 'var(--shortcut-icon-bg-color)',
    border: '0.5px solid var(--search-border-color)',
    borderRadius: radius,
    boxShadow: 'var(--shadow-raised)',
  })
  fly.style.setProperty('corner-shape', 'superellipse(1.5)')
  let from = 'none'
  let to = 'none'
  if (glyph) {
    fly.append(glyph.el)
    const dx = glyph.box.left + glyph.box.width / 2 - (box.left + box.width / 2)
    const dy = glyph.box.top + glyph.box.height / 2 - (box.top + box.height / 2)
    const size = Math.max(glyph.box.width, glyph.box.height)
    from = `translate(${dx}px, ${dy}px) scale(1)`
    to = `translate(0px, 0px) scale(${Math.min(SPLASH_SIZE, glyph.limit) / size})`
  }
  document.body.append(fly)
  const { borderColor, boxShadow } = getComputedStyle(fly)
  return { fly, rect: box, computed: { borderRadius: radius, borderColor, boxShadow }, glyph: { from, to }, lifts: true }
}

// 淡出模式没有窗口，只有图标自己：从别的一块打开时，动的是那一块里的小图标
const stageGlyph = ({ glyph }: BoxSpot): HTMLElement | null => {
  if (!glyph) return null
  const fly = document.createElement('div')
  fly.className = FLY_CLASS
  Object.assign(fly.style, {
    ...PLATE,
    left: `${glyph.box.left}px`,
    top: `${glyph.box.top}px`,
    width: `${glyph.box.width}px`,
    height: `${glyph.box.height}px`,
  })
  fly.append(glyph.el)
  document.body.append(fly)
  return fly
}

/**
 * 从 spot 播放打开动画，并在动画开始时调用 navigate（只调用一次）。返回 false 表示没有播（直接打开）。
 * navigate 只应该是当前页里的跳转；在新标签页打开或切到已开着的标签页时不要用这个动画。
 */
export const playOpenAnimation = (
  mode: OpenAnimation,
  spot: Spot,
  navigate: () => void,
): boolean => {
  if (mode === 'off') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if (typeof document.body.animate !== 'function') return false

  dropNavigation?.()
  cleanup()

  if (mode === 'fade') {
    const fly = spot.kind === 'tile' ? stageTile(spot.icon).fly : stageGlyph(spot)
    if (fly) {
      tag(
        fly.animate(
          [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(2.4)', opacity: 0 },
          ],
          { duration: 240, easing: EASE, fill: 'forwards' },
        ),
      )
    }
    const content = document.querySelector<HTMLElement>('.content-container')
    content?.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(.985)' },
      ],
      { duration: 240, easing: EASE, fill: 'forwards', id: 'dotab-open' },
    )
    const at = spot.kind === 'tile' ? spot.icon.getBoundingClientRect() : spot.box
    recedeWallpaper(at.left + at.width / 2, at.top + at.height / 2, 240, EASE)
  } else {
    growLikeLauncher(spot.kind === 'tile' ? stageTile(spot.icon) : stageBox(spot))
  }
  guardLeftovers()

  // 淡出：等第一帧画出来就发跳转，加载和动画同时进行。
  // 展开：等窗口快铺满（GROW_NAVIGATE_AT）再发，否则快网站会在动画中途就把它换掉。
  // 标签页在后台时不会有下一帧，用定时器兜底。navigate 只会被调用一次。
  let navigated = false
  const go = () => {
    if (navigated) return
    navigated = true
    dropNavigation = null
    navigate()
  }
  dropNavigation = () => {
    navigated = true
    dropNavigation = null
  }
  if (mode === 'fade') {
    requestAnimationFrame(() => requestAnimationFrame(go))
    setTimeout(go, 50)
  } else {
    setTimeout(go, GROW_NAVIGATE_AT)
  }
  return true
}
