/// <reference lib="dom.iterable" />
// 每一种打开网页的方式，挂起整个页面走一遍，看它从哪里展开、去了哪、后退会收回到哪个图标。
// 每一条都写着改之前（v0.6.74）和现在各是什么样；没写“以前”的，就是和以前一模一样。
// 这个文件只碰看得见的东西和浏览器接口，拿到 v0.6.74 的代码里用 DOTAB_BEFORE=1 跑，对的就是“以前”那一栏。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App as VueApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { READ_LATER_KEY, SETTINGS_KEY, SHORTCUTS_KEY } from '../../data/storageKeys'
import { useToastStore } from '../../stores/toast'
import { useReadLaterStore } from '../../stores/readLater'

const BEFORE = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.DOTAB_BEFORE

const stub = (name: string) => ({ default: defineComponent({ name, setup: () => () => h('div') }) })
vi.mock('../../components/PageBackdrop.vue', () => stub('PageBackdrop'))
vi.mock('../../components/WallpaperCredit.vue', () => stub('WallpaperCredit'))
vi.mock('../../components/UserGreeting.vue', () => stub('UserGreeting'))
vi.mock('../../composables/usePageBackground', () => ({ usePageBackground: () => {} }))
vi.mock('../../composables/useSync', () => ({ useSync: () => {} }))
let unread = false // GitHub 图标上挂不挂未读角标
vi.mock('../../composables/useUnreadBadges', () => ({
  useUnreadBadges: () => ({
    badgeFor: (url: string) => (unread && url === 'https://github.com/' ? { text: '3', title: '3 条未读', url: 'https://github.com/notifications' } : null),
    subLinkCountFor: () => null,
    unreadSectionsFor: () => [],
  }),
}))
vi.mock('../../utils/qrScan', () => ({ scanQrCode: async () => 'https://github.com/qr' }))
vi.setConfig({ testTimeout: 20_000 })

const SHORTCUTS = [
  { id: 'gh', name: 'GitHub', url: 'https://github.com/', customFavicon: 'data:gh' },
  { id: 'yt', name: 'YouTube', url: 'https://www.youtube.com/', customFavicon: 'data:yt' },
  { id: 'repo', name: 'Dotab', url: 'https://github.com/1-Dot/Dotab', customFavicon: 'data:repo' },
  { id: 'mail', name: 'Mail', url: 'mailto:me@example.com', customFavicon: 'data:mail' },
]
const READ_LATER = [
  { id: 'r1', url: 'https://github.com/vuejs/core/issues/1', title: 'Issue 1', addedAt: 1 },
  { id: 'r2', url: 'https://blog.example.com/post?utm_source=x&id=2', title: 'Post', addedAt: 2 },
]
const HISTORY = [
  { url: 'https://github.com/trending', title: 'Trending', visitCount: 1, typedCount: 0 },
  { url: 'https://news.example.com/trend', title: 'Trend news', visitCount: 1, typedCount: 0 },
]

// --- 假的排版：看得见的每一块各占一处，动画从哪个框开始就知道是从哪块展开的 ---
const PLACES: [selector: string, name: (el: Element) => string][] = [
  ['.shortcuts-grid .shortcut-icon-container', (el) => `${el.closest('a')!.querySelector('.shortcut-name')!.textContent} 图标`],
  ['.context-menu .mi', (el) => `菜单“${el.textContent!.trim()}”`],
  ['.read-later .rl-icon', (el) => `稍后读“${el.closest('a')!.textContent!.trim()}”`],
  ['.suggest-row', (el) => `推荐“${el.querySelector('.row-main')!.textContent!.trim()}”`],
  ['.clip-open', () => '打开刚复制的链接'],
  ['.toast-action', (el) => `按钮“${el.textContent!.trim()}”`],
]
const boxes = new Map<Element, { rect: DOMRect; name: string }>()
const place = (el: Element) => {
  const known = boxes.get(el)
  if (known) return known.rect
  const found = PLACES.find(([selector]) => el.matches(selector))
  if (found) {
    const n = boxes.size
    const rect = new DOMRect(10 + (n % 20) * 40, 10 + Math.floor(n / 20) * 40, 36, 36)
    boxes.set(el, { rect, name: found[1](el) })
    return rect
  }
  // 小图标在那一块里面，靠左
  const owner = [...boxes.entries()].find(([box]) => box.contains(el))
  return owner ? new DOMRect(owner[1].rect.x + 6, owner[1].rect.y + 10, 16, 16) : new DOMRect(0, 0, 0, 0)
}
const nameAt = (left: string, top: string) =>
  [...boxes.values()].find(({ rect }) => `${rect.x}px` === left && `${rect.y}px` === top)?.name ?? `(${left}, ${top})`

let app: VueApp
let log: string[] = []
const tabs: { id: number; windowId: number; url: string; title: string; lastAccessed: number }[] = []
let missing = false // 要切过去的标签页刚好关了

const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve()
  await nextTick()
}
const wait = async (ms = 250) => {
  await settle()
  await vi.advanceTimersByTimeAsync(ms)
  await settle()
}

interface World {
  open?: string[] // 别的标签页里开着的网址，编号从 1 起
  settings?: Record<string, unknown>
  clipboard?: string
  badge?: boolean
}

const mount = async ({ open = [], settings = {}, clipboard = '', badge = false }: World = {}) => {
  unread = badge
  tabs.length = 0
  open.forEach((url, i) => tabs.push({ id: i + 1, windowId: 1, url, title: `页${i + 1}`, lastAccessed: 100 - i }))
  localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(SHORTCUTS))
  localStorage.setItem(READ_LATER_KEY, JSON.stringify(READ_LATER))
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ openAnimation: 'grow', ...settings }))
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => clipboard } })
  const pinia = createPinia()
  setActivePinia(pinia)
  vi.resetModules()
  const { default: App } = await import('../../App.vue')
  app = createApp(App)
  app.use(pinia)
  app.mount('#app')
  await wait()
  log = []
}

// 没被拦下的点击就是浏览器自己打开链接
const onUnhandledClick = (event: Event) => {
  const link = (event.target as Element).closest('a')
  const e = event as MouseEvent
  if (!event.defaultPrevented && link) {
    const keys = [e.ctrlKey && 'Ctrl', e.shiftKey && 'Shift', e.altKey && 'Alt', e.button === 1 && '中键'].filter(Boolean).join('+')
    log.push(`${keys ? `浏览器处理 ${keys}+点` : '打开'} ${link.getAttribute('href')}`)
  }
  event.preventDefault()
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T04:00:00Z') })
  boxes.clear()
  missing = false
  localStorage.clear()
  sessionStorage.clear()
  history.replaceState(null, '')
  document.body.innerHTML = '<div id="app"></div>'
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('chrome', {
    tabs: {
      query: async () => tabs,
      getCurrent: async () => ({ id: 999, windowId: 1, index: 5 }),
      update: async (id: number, p: { url?: string }) => {
        if (missing) throw new Error('No tab with id')
        log.push(p.url ? `标签页接口打开 ${p.url}` : `切到标签页 ${id}`)
      },
      create: async (p: { url: string; active: boolean }) => void log.push(`新标签页${p.active ? '' : '（后台）'} ${p.url}`),
      remove: async () => {},
    },
    windows: { update: async () => ({}) },
    history: {
      search: async ({ text }: { text: string }) =>
        HISTORY.filter((e) => (e.url + e.title).toLowerCase().includes(text.toLowerCase())).map((e) => ({ ...e, lastVisitTime: Date.now() - 1000 })),
    },
    bookmarks: { search: async () => [] },
    search: { query: async (p: { text: string; disposition: string }) => void log.push(`搜索${p.disposition === 'NEW_TAB' ? '（新标签页）' : ''} ${p.text}`) },
  })
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(['', ['trend chart'], [''], [], { 'google:suggesttype': ['QUERY'] }])))
  vi.stubGlobal('open', (url: string) => void log.push(`window.open ${url}`))
  const { origin, protocol, pathname } = globalThis.location
  vi.stubGlobal('location', {
    get href() {
      return origin + pathname
    },
    set href(url: string) {
      log.push(`打开 ${url}`)
    },
    origin,
    protocol,
    pathname,
    search: '',
    hash: '',
  })
  vi.stubGlobal('CSS', { escape: (text: string) => text })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return place(this)
  })
  Object.assign(Range.prototype, { getBoundingClientRect: () => ({ left: 0, width: 0 }) })
  Object.assign(HTMLElement.prototype, { showPopover() {}, scrollTo() {}, scrollIntoView() {} })
  Object.assign(document, { getAnimations: () => [], elementFromPoint: () => null })
  Element.prototype.animate = function (this: Element, frames: unknown) {
    const [first] = frames as Record<string, string>[]
    if (this.classList.contains('dotab-open-fly')) {
      if ('width' in first) log.push(`从 ${nameAt(first.left, first.top)} 展开`)
      if (first.transform === 'scale(1)' && 'opacity' in first) log.push('图标放大淡出')
    }
    return { cancel() {}, pause() {}, play() {}, finished: Promise.resolve(), currentTime: 0, playbackRate: 1, effect: null } as unknown as Animation
  }
  window.addEventListener('click', onUnhandledClick)
  window.addEventListener('auxclick', onUnhandledClick)
})

afterEach(() => {
  app?.unmount()
  window.removeEventListener('click', onUnhandledClick)
  window.removeEventListener('auxclick', onUnhandledClick)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

interface Mods {
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
  button?: number
}
const click = async (el: Element | null | undefined, m: Mods = {}) => {
  expect(el).toBeTruthy()
  const button = m.button ?? 0
  const init = { bubbles: true, cancelable: true, button, ctrlKey: m.ctrl, shiftKey: m.shift, altKey: m.alt }
  el!.dispatchEvent(new MouseEvent(button ? 'auxclick' : 'click', init))
  await wait(400)
}
const press = async (key: string, init: KeyboardEventInit = {}, target: EventTarget = document.activeElement ?? document.body) => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  await wait(400)
}
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector))
const byText = (selector: string, text: string) => all(selector).find((el) => el.textContent!.includes(text))
const icon = (id: string) => document.querySelector(`.shortcuts-grid [data-shortcut-id="${id}"]`)
const menuRow = async (text: string, id = 'gh') => {
  icon(id)!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
  await wait()
  return byText('.context-menu li', text)
}
const input = () => document.querySelector<HTMLInputElement>('.search-input')!
const type = async (text: string) => {
  input().focus()
  for (const data of text) {
    input().value += data
    input().setSelectionRange(input().value.length, input().value.length)
    input().dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data }))
    await wait(20)
  }
  await wait(400)
}
const suggestion = async (typed: string, text: string) => {
  await type(typed)
  return byText('.suggest-row', text)
}

// 从哪展开 → 去了哪 → 后退收回到谁
const story = () => {
  const back = JSON.parse(sessionStorage.getItem('dotab-open-return') ?? 'null') as { id: string } | null
  const home = back && SHORTCUTS.find((s) => s.id === back.id)?.name
  return [...log, ...(home ? [`后退收回到 ${home}`] : [])]
}

interface Way extends World {
  way: string
  act: () => Promise<unknown>
  before?: string[]
  now: string[]
}
const run = (ways: Way[]) =>
  it.each(ways)('$way', async ({ act, before, now, ...world }) => {
    await mount(world)
    await act()
    expect(story()).toEqual(BEFORE ? (before ?? now) : now)
  })

const NOTIFICATIONS = 'https://github.com/notifications'

describe('图标', () => {
  const grown = ['从 GitHub 图标 展开', '打开 https://github.com/', '后退收回到 GitHub']
  run([
    { way: '点', act: () => click(icon('gh')), now: grown },
    { way: '点，动画关着', settings: { openAnimation: 'off' }, act: () => click(icon('gh')), now: ['打开 https://github.com/'] },
    { way: '点，淡出模式', settings: { openAnimation: 'fade' }, act: () => click(icon('gh')), now: ['图标放大淡出', ...grown.slice(1)] },
    { way: '点，网站开着', open: [NOTIFICATIONS], act: () => click(icon('gh')), now: ['切到标签页 1'] },
    { way: '点，网站开着但设置关了', open: [NOTIFICATIONS], settings: { switchToOpenTab: false }, act: () => click(icon('gh')), now: grown },
    { way: 'Ctrl 点', open: [NOTIFICATIONS], act: () => click(icon('gh'), { ctrl: true }), now: ['浏览器处理 Ctrl+点 https://github.com/'] },
    { way: 'Shift 点', act: () => click(icon('gh'), { shift: true }), now: ['浏览器处理 Shift+点 https://github.com/'] },
    { way: 'Ctrl+Shift 点', act: () => click(icon('gh'), { ctrl: true, shift: true }), now: ['浏览器处理 Ctrl+Shift+点 https://github.com/'] },
    { way: '中键', act: () => click(icon('gh'), { button: 1 }), now: ['浏览器处理 中键+点 https://github.com/'] },
    {
      way: 'Alt 点：开着也在这一页打开',
      open: [NOTIFICATIONS],
      act: () => click(icon('gh'), { alt: true }),
      before: ['打开 https://github.com/'],
      now: grown,
    },
    {
      way: '打开别的程序的网址，这一页不走',
      act: () => click(icon('mail')),
      before: ['从 Mail 图标 展开', '打开 mailto:me@example.com', '后退收回到 Mail'],
      now: ['打开 mailto:me@example.com'],
    },
  ])
})

describe('图标上的未读角标', () => {
  const badge = () => icon('gh')!.querySelector('.unread-badge')
  run([
    {
      way: '点',
      badge: true,
      act: () => click(badge()),
      before: [`打开 ${NOTIFICATIONS}`],
      now: ['从 GitHub 图标 展开', `打开 ${NOTIFICATIONS}`, '后退收回到 GitHub'],
    },
    { way: '点，正好开着消息页', badge: true, open: ['https://github.com/', NOTIFICATIONS], act: () => click(badge()), before: [`打开 ${NOTIFICATIONS}`], now: ['切到标签页 2'] },
    { way: 'Ctrl 点', badge: true, act: () => click(badge(), { ctrl: true }), now: [`window.open ${NOTIFICATIONS}`] },
    { way: '中键', badge: true, act: () => click(badge(), { button: 1 }), now: [`window.open ${NOTIFICATIONS}`] },
  ])
})

describe('Alt+数字', () => {
  const digit = (n: number, init: KeyboardEventInit = {}) => press(String(n), { code: `Digit${n}`, altKey: true, ...init }, document.body)
  run([
    {
      way: 'Alt+2',
      act: () => digit(2),
      before: ['打开 https://www.youtube.com/'],
      now: ['从 YouTube 图标 展开', '打开 https://www.youtube.com/', '后退收回到 YouTube'],
    },
    {
      way: 'Alt+2，网站开着',
      open: ['https://www.youtube.com/watch?v=1'],
      act: () => digit(2),
      before: ['打开 https://www.youtube.com/'],
      now: ['切到标签页 1'],
    },
    {
      way: '按住 Alt+2 不放，只打开一次',
      act: async () => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', altKey: true, bubbles: true }))
        await wait(200)
        await digit(2, { repeat: true })
      },
      before: ['打开 https://www.youtube.com/', '打开 https://www.youtube.com/'],
      now: ['从 YouTube 图标 展开', '打开 https://www.youtube.com/', '后退收回到 YouTube'],
    },
    { way: 'Alt+9，没有第九个', act: () => digit(9), now: [] },
  ])
})

describe('右键菜单里的子页面', () => {
  run([
    {
      way: '点',
      act: async () => click(await menuRow('通知')),
      before: [`打开 ${NOTIFICATIONS}`],
      now: ['从 菜单“通知” 展开', `打开 ${NOTIFICATIONS}`, '后退收回到 GitHub'],
    },
    {
      way: '点，正好开着这一页',
      open: ['https://github.com/trending', `${NOTIFICATIONS}/`],
      act: async () => click(await menuRow('通知')),
      before: [`打开 ${NOTIFICATIONS}`],
      now: ['切到标签页 2'],
    },
    {
      way: '点，只开着这个网站的别的页',
      open: ['https://github.com/trending', `${NOTIFICATIONS}?query=is:unread`, 'https://github.com/notifications/beta'],
      act: async () => click(await menuRow('通知')),
      before: [`打开 ${NOTIFICATIONS}`],
      now: ['从 菜单“通知” 展开', `打开 ${NOTIFICATIONS}`, '后退收回到 GitHub'],
    },
    {
      way: '点，正好开着但设置关了',
      open: [NOTIFICATIONS],
      settings: { switchToOpenTab: false },
      act: async () => click(await menuRow('通知')),
      before: [`打开 ${NOTIFICATIONS}`],
      now: ['从 菜单“通知” 展开', `打开 ${NOTIFICATIONS}`, '后退收回到 GitHub'],
    },
    { way: 'Ctrl 点', open: [NOTIFICATIONS], act: async () => click(await menuRow('通知'), { ctrl: true }), now: [`window.open ${NOTIFICATIONS}`] },
    { way: 'Shift 点', act: async () => click(await menuRow('通知'), { shift: true }), now: [`window.open ${NOTIFICATIONS}`] },
    { way: '中键', act: async () => click(await menuRow('通知'), { button: 1 }), now: [`window.open ${NOTIFICATIONS}`] },
    { way: '开着的标签页', open: ['https://github.com/trending', NOTIFICATIONS], act: async () => click(await menuRow('页2')), now: ['切到标签页 2'] },
    {
      way: '开着的标签页，刚好关了',
      open: ['https://github.com/trending'],
      act: async () => {
        const row = await menuRow('页1')
        missing = true
        await click(row)
      },
      before: ['打开 https://github.com/trending'],
      now: ['从 菜单“页1” 展开', '打开 https://github.com/trending', '后退收回到 GitHub'],
    },
  ])
})

describe('稍后读', () => {
  const item = (text: string) => byText('.rl-link', text)
  run([
    {
      way: '点：同一个网站有图标，后退收到它',
      act: () => click(item('Issue 1')),
      before: ['打开 https://github.com/vuejs/core/issues/1'],
      now: ['从 稍后读“Issue 1” 展开', '打开 https://github.com/vuejs/core/issues/1', '后退收回到 GitHub'],
    },
    {
      way: '点：没有这个网站的图标，后退不收',
      act: () => click(item('Post')),
      before: ['打开 https://blog.example.com/post?utm_source=x&id=2'],
      now: ['从 稍后读“Post” 展开', '打开 https://blog.example.com/post?utm_source=x&id=2'],
    },
    {
      way: '点，正好开着这一页（跟踪参数不算）',
      open: ['https://blog.example.com/post?id=1', 'https://www.blog.example.com/post?id=2#comments'],
      act: () => click(item('Post')),
      before: ['打开 https://blog.example.com/post?utm_source=x&id=2'],
      now: ['切到标签页 2'],
    },
    { way: 'Ctrl 点', act: () => click(item('Issue 1'), { ctrl: true }), now: ['浏览器处理 Ctrl+点 https://github.com/vuejs/core/issues/1'] },
    { way: 'Alt 点', act: () => click(item('Issue 1'), { alt: true }), now: ['浏览器处理 Alt+点 https://github.com/vuejs/core/issues/1'] },
    { way: '中键', act: () => click(item('Issue 1'), { button: 1 }), now: ['浏览器处理 中键+点 https://github.com/vuejs/core/issues/1'] },
  ])

  it('打开和切过去都从架子上拿掉，切过去的能撤销', async () => {
    await mount({ open: [READ_LATER[0].url] })
    const store = useReadLaterStore()
    await click(item('Issue 1'))
    expect(store.items.map((i) => i.id)).toEqual(['r2'])
    if (BEFORE) return
    expect(useToastStore().current!.message).toContain('已切过去')
    useToastStore().current!.action!()
    await wait()
    expect(store.items.map((i) => i.id)).toEqual(['r1', 'r2'])
  })
})

describe('搜索框', () => {
  run([
    {
      way: '点推荐里的网页：后退收到同一个网站的图标',
      act: async () => click(await suggestion('trend', 'Trending')),
      before: ['打开 https://github.com/trending'],
      now: ['从 推荐“Trending” 展开', '打开 https://github.com/trending', '后退收回到 GitHub'],
    },
    {
      way: '点推荐里的网页：没有这个网站的图标',
      act: async () => click(await suggestion('trend', 'Trend news')),
      before: ['打开 https://news.example.com/trend'],
      now: ['从 推荐“Trend news” 展开', '打开 https://news.example.com/trend'],
    },
    {
      way: '点搜索联想',
      act: async () => click(await suggestion('trend', 'trend chart')),
      before: ['搜索 trend chart'],
      now: ['从 推荐“trend chart” 展开', '搜索 trend chart'],
    },
    { way: 'Ctrl 点推荐', act: async () => click(await suggestion('trend', 'Trending'), { ctrl: true }), now: ['新标签页（后台） https://github.com/trending'] },
    { way: '中键点推荐', act: async () => click(await suggestion('trend', 'Trending'), { button: 1 }), now: ['新标签页（后台） https://github.com/trending'] },
    {
      way: '点写着“切换到此标签页”的，设置关了也切',
      open: ['https://example.org/trend-tab'],
      settings: { switchToOpenTab: false },
      act: async () => click(await suggestion('trend', '页1')),
      now: ['切到标签页 1'],
    },
    {
      way: '要切的标签页刚好关了',
      open: ['https://example.org/trend-tab'],
      act: async () => {
        const row = await suggestion('trend', '页1')
        missing = true
        await click(row)
      },
      before: ['打开 https://example.org/trend-tab'],
      now: ['从 推荐“页1” 展开', '打开 https://example.org/trend-tab'],
    },
    {
      way: '方向键选中一行再回车',
      act: async () => {
        await type('trend')
        await press('ArrowDown')
        await press('Enter')
      },
      before: ['搜索 trend chart'],
      now: ['从 推荐“trend chart” 展开', '搜索 trend chart'],
    },
    {
      way: '打快捷方式的名字回车：从它的图标展开',
      act: async () => {
        await type('you')
        await press('Enter')
      },
      before: ['打开 https://www.youtube.com/'],
      now: ['从 YouTube 图标 展开', '打开 https://www.youtube.com/', '后退收回到 YouTube'],
    },
    {
      way: '打快捷方式的名字回车，网站开着',
      open: ['https://www.youtube.com/watch?v=1'],
      act: async () => {
        await type('you')
        await press('Enter')
      },
      before: ['打开 https://www.youtube.com/'],
      now: ['切到标签页 1'],
    },
    {
      way: '打快捷方式的名字 Alt+回车',
      open: ['https://www.youtube.com/watch?v=1'],
      act: async () => {
        await type('you')
        await press('Enter', { altKey: true })
      },
      now: ['新标签页 https://www.youtube.com/'],
    },
    {
      way: '直接回车搜索：直接跳',
      act: async () => {
        await type('hello world')
        await press('Enter')
      },
      now: ['搜索 hello world'],
    },
    {
      way: '输网址回车：直接跳',
      act: async () => {
        await type('github.com/trending')
        await press('Enter')
      },
      now: ['打开 https://github.com/trending'],
    },
    {
      way: '打开刚复制的链接',
      clipboard: 'https://github.com/clip',
      act: () => click(document.querySelector('.clip-open')),
      before: ['打开 https://github.com/clip'],
      now: ['从 打开刚复制的链接 展开', '打开 https://github.com/clip', '后退收回到 GitHub'],
    },
  ])
})

describe('别的', () => {
  run([
    {
      way: '图片里的二维码',
      act: async () => {
        const drop = new Event('drop', { bubbles: true, cancelable: true })
        const file = new File(['x'], 'a.png', { type: 'image/png' })
        Object.assign(drop, { dataTransfer: { types: ['Files'], files: [file], items: [{ kind: 'file', type: 'image/png' }], getData: () => '' } })
        window.dispatchEvent(drop)
        await wait()
        await click(byText('.toast-action', '打开链接'))
      },
      before: ['打开 https://github.com/qr'],
      now: ['从 按钮“打开链接” 展开', '打开 https://github.com/qr', '后退收回到 GitHub'],
    },
  ])

  it('展开到一半又点了别的：只去后点的那个', async () => {
    await mount()
    icon('gh')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await wait(100)
    window.dispatchEvent(new Event('pointerdown'))
    await click(icon('yt'))
    const visited = log.filter((line) => line.startsWith('打开'))
    expect(visited).toEqual(BEFORE ? ['打开 https://github.com/', '打开 https://www.youtube.com/'] : ['打开 https://www.youtube.com/'])
  })

  it('没离开这一页时留下的记录，直接跳走时会丢掉', async () => {
    await mount()
    await click(icon('gh'))
    window.dispatchEvent(new Event('pointerdown'))
    log = []
    await type('hello world')
    await press('Enter')
    expect(story()).toEqual(BEFORE ? ['搜索 hello world', '后退收回到 GitHub'] : ['搜索 hello world'])
    expect(history.state === null).toBe(!BEFORE)
  })
})
