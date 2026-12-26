/// <reference lib="dom.iterable" />
// 开着几页看得见、子页面拖出拖进、开着的页拖出来和中键关掉、图片拖到图标上换图标：
// 整页挂起来，用假的布局和指针事件走一遍手势
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App as VueApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { SHORTCUTS_KEY } from '../data/storageKeys'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { useReadLaterStore } from '../stores/readLater'
import { useUiStore } from '../stores/ui'
import { subLinksOf } from '../data/subLinks'

const stub = (name: string) => ({ default: defineComponent({ name, setup: (_, { expose }) => (expose({ focus() {} }), () => h('div')) }) })
vi.mock('../components/SearchBox.vue', () => stub('SearchBox'))
vi.mock('../components/PageBackdrop.vue', () => stub('PageBackdrop'))
vi.mock('../components/WallpaperCredit.vue', () => stub('WallpaperCredit'))
vi.mock('../components/ToastHost.vue', () => stub('ToastHost'))
vi.mock('../components/UserGreeting.vue', () => stub('UserGreeting'))
vi.mock('../composables/usePageBackground', () => ({ usePageBackground: () => {} }))
vi.mock('../composables/useSync', () => ({ useSync: () => {} }))
vi.mock('../utils/qrScan', () => ({ scanQrCode: async () => null }))
vi.mock('../utils/imageResize', () => ({
  shrinkIcon: async (file: File) => `data:${file.name}`,
  canDisplay: async (src: string) => !src.includes('broken'),
}))

// 一行四格，每格 98×115，网格从 (100, 300) 开始；菜单占 (600, 0) 到 (800, 300)
const CELL_W = 98
const CELL_H = 115
const COLS = 4
const GRID = { x: 100, y: 300 }
const cellsOf = (grid: Element) => Array.from(grid.children).filter((c) => !c.classList.contains('shortcut-leave-active'))
const cellPos = (el: Element) => {
  const i = cellsOf(el.parentElement!).indexOf(el)
  return { x: (i % COLS) * CELL_W, y: Math.floor(i / COLS) * CELL_H }
}
const isCell = (el: Element) => !!el.parentElement?.classList.contains('shortcuts-grid')
const isIcon = (el: Element) => el.classList.contains('shortcut-icon-container')
// 菜单里的子页面一行 38 高，第一行的中心在 60
const menuRows = () => Array.from(document.querySelectorAll('.sub-link > .mi'))
const isMenuRow = (el: Element) => el.classList.contains('mi') && !!el.parentElement?.classList.contains('sub-link')
const rowCenter = (n: number) => ({ x: 650, y: 60 + n * 38 })
const layout: Record<string, (el: Element) => number> = {
  offsetLeft: (el) => (isCell(el) ? cellPos(el).x : isIcon(el) ? 17 : 0),
  offsetTop: (el) => (isCell(el) ? cellPos(el).y : isIcon(el) ? 14 : isMenuRow(el) ? 42 + menuRows().indexOf(el) * 38 : 0),
  offsetWidth: (el) => (isIcon(el) ? 62 : isCell(el) ? 96 : 0),
  offsetHeight: (el) => (isIcon(el) ? 62 : isCell(el) ? 113 : 0),
}
const rect = (x: number, y: number, w: number, h: number) => new DOMRect(x, y, w, h)

// 第 n 格图标方块的中心
const iconCenter = (n: number) => ({ x: GRID.x + (n % COLS) * CELL_W + 48, y: GRID.y + Math.floor(n / COLS) * CELL_H + 45 })
// 第 n 格左边的空白处（在这一格里，但不在图标上）
const gapOf = (n: number) => ({ x: GRID.x + (n % COLS) * CELL_W + 4, y: iconCenter(n).y })

let app: VueApp
const tabs = {
  list: [] as { id: number; windowId: number; url: string; title: string; lastAccessed: number }[],
  update: vi.fn(async () => ({})),
  // 真的 Chrome 里关掉以后会发 onRemoved；这里直接从列表里拿掉
  remove: vi.fn(async (id: number) => {
    if (!tabs.list.some((t) => t.id === id)) throw new Error('No tab with id')
    tabs.list = tabs.list.filter((t) => t.id !== id)
  }),
  create: vi.fn(async () => ({})),
}
const sessions = {
  closed: [] as { tab?: { url: string; sessionId: string }; window?: { sessionId: string; tabs: { url: string }[] } }[],
  restore: vi.fn(async () => ({})),
}

const SHORTCUTS = [
  { id: 'gh', name: 'GitHub', url: 'https://github.com', customFavicon: 'data:gh' },
  { id: 'yt', name: 'YouTube', url: 'https://www.youtube.com', customFavicon: 'data:yt' },
  { id: 'repo', name: 'Dotab', url: 'https://github.com/1-Dot/Dotab', customFavicon: 'data:repo' },
  { id: 'a', name: 'A', url: 'https://a.com', customFavicon: 'data:a' },
]

// jsdom 没有 PointerEvent 和 DragEvent：用 MouseEvent 补上用得到的字段。
// 笔走指针那条路；鼠标拖快捷方式走浏览器自带的拖动（dragstart / dragover / drop）
const fire = (target: EventTarget, type: string, p: { x: number; y: number }, extra: { button?: number; pointerType?: string; dataTransfer?: unknown } = {}) => {
  const { button = 0, ...fields } = extra
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button, clientX: p.x, clientY: p.y })
  Object.assign(event, { pointerType: 'pen', ...fields })
  target.dispatchEvent(event)
}
const el = (id: string) => document.querySelector<HTMLElement>(`.shortcuts-grid > [data-shortcut-id="${id}"]:not(.shortcut-leave-active)`)!
const order = () =>
  cellsOf(document.querySelector('.shortcuts-grid')!).map((c) => (c as HTMLElement).dataset.shortcutId ?? '+')
const settle = async () => {
  await nextTick()
  await nextTick()
}
const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms)
  await settle()
}
const move = async (p: { x: number; y: number }) => {
  fire(window, 'pointermove', p)
  await settle()
}
const openMenu = async (id: string) => {
  fire(el(id), 'contextmenu', iconCenter(0), { button: 2 })
  await settle()
}
const menuItem = (text: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('.context-menu-content li')).find((li) => li.textContent?.trim() === text)!

beforeEach(async () => {
  vi.useFakeTimers()
  localStorage.clear()
  document.body.innerHTML = '<div id="app"></div>'
  localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(SHORTCUTS))
  tabs.list = []
  sessions.closed = []
  for (const fn of [tabs.update, tabs.remove, tabs.create, sessions.restore]) fn.mockClear()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('chrome', {
    tabs: { query: async () => tabs.list, getCurrent: async () => ({ id: 999, windowId: 1 }), update: tabs.update, remove: tabs.remove, create: tabs.create },
    sessions: { getRecentlyClosed: async () => sessions.closed, restore: sessions.restore },
    windows: { update: async () => ({}) },
  })
  vi.stubGlobal('CSS', { escape: (text: string) => text })
  document.elementFromPoint = () => null
  Element.prototype.scrollTo = () => {}
  for (const [name, read] of Object.entries(layout)) {
    vi.spyOn(HTMLElement.prototype, name as 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return read(this)
    })
  }
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('shortcuts-grid')) return rect(GRID.x, GRID.y, COLS * CELL_W, CELL_H * 3)
    if (this.classList.contains('context-menu-content')) return rect(600, 0, 200, 300)
    if (isCell(this)) return rect(GRID.x + cellPos(this).x, GRID.y + cellPos(this).y, 96, 113)
    if (isIcon(this) && isCell(this.parentElement!)) {
      const cell = cellPos(this.parentElement!)
      return rect(GRID.x + cell.x + 17, GRID.y + cell.y + 14, 62, 62)
    }
    return rect(0, 0, 0, 0)
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  vi.resetModules()
  const { default: App } = await import('../App.vue')
  app = createApp(App)
  app.use(pinia)
  app.mount('#app')
  await wait(1)
})

afterEach(() => {
  app.unmount()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('把快捷方式拖到同一个网站的图标上', () => {
  // 从第 2 格（Dotab）拿起，拖到 to
  const pickUp = async (to: { x: number; y: number }) => {
    fire(el('repo'), 'pointerdown', iconCenter(2))
    await move({ x: iconCenter(2).x - 10, y: iconCenter(2).y })
    await move(to)
  }

  it('停一下就亮，松手收成子页面，能撤销', async () => {
    await pickUp(iconCenter(0))
    expect(order()).toEqual(['gh', 'yt', 'repo', 'a', '+'])
    expect(el('gh').classList.contains('is-taking-in')).toBe(false)
    await wait(320)
    expect(el('gh').classList.contains('is-taking-in')).toBe(true)
    expect(el('gh').textContent).toContain('收成子页面')
    fire(window, 'pointerup', iconCenter(0))
    await wait(1)
    const store = useShortcutsStore()
    expect(store.shortcuts.map((s) => s.id)).toEqual(['gh', 'yt', 'a'])
    expect(subLinksOf(store.shortcuts[0]).map((l) => l.name)).toEqual(['通知', '拉取请求', '议题', 'Dotab'])
    expect(el('gh').classList.contains('is-taking-in')).toBe(false)
    // 拖动当场结束，列表马上能用；副本缩进图标后收掉
    expect(document.querySelector('.shortcuts-grid')!.classList.contains('is-reordering')).toBe(false)
    expect(document.querySelectorAll('.drag-ghost.is-absorbing')).toHaveLength(1)
    await wait(400)
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(0)

    const toast = useToastStore().current!
    expect(toast.message).toBe('已把“Dotab”收成“GitHub”的子页面')
    toast.action!()
    await wait(1)
    expect(store.shortcuts).toEqual(SHORTCUTS)
  })

  it('鼠标拖（浏览器自带的拖动）也一样', async () => {
    const data = new Map<string, string>()
    const dataTransfer = {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? '',
      get types() {
        return [...data.keys()]
      },
      setDragImage() {},
    }
    fire(el('repo'), 'pointerdown', iconCenter(2), { pointerType: 'mouse' })
    fire(el('repo'), 'dragstart', iconCenter(2), { dataTransfer })
    await settle()
    fire(document.body, 'dragover', iconCenter(0), { dataTransfer })
    await wait(320)
    fire(document.body, 'dragover', iconCenter(0), { dataTransfer })
    await settle()
    expect(el('gh').classList.contains('is-taking-in')).toBe(true)
    fire(document.body, 'drop', iconCenter(0), { dataTransfer })
    await wait(1)
    expect(useShortcutsStore().shortcuts.map((s) => s.id)).toEqual(['gh', 'yt', 'a'])
  })

  it('没停够就松手，照旧排到那个位置', async () => {
    await pickUp(iconCenter(0))
    fire(window, 'pointerup', iconCenter(0))
    await wait(1)
    expect(useShortcutsStore().shortcuts.map((s) => s.id)).toEqual(['repo', 'gh', 'yt', 'a'])
  })

  it('停在两个图标之间照旧让位；手还在动时先不让，免得图标跑掉', async () => {
    await pickUp(gapOf(0))
    expect(order()[0]).toBe('gh')
    for (let i = 0; i < 6; i++) {
      await wait(100)
      await move({ x: gapOf(0).x + (i % 2 ? 0 : 6), y: gapOf(0).y })
    }
    expect(order()[0]).toBe('gh')
    await wait(200)
    expect(order()).toEqual(['repo', 'gh', 'yt', 'a', '+'])
  })

  it('别的网站的图标一碰就让位，停多久都不收', async () => {
    await pickUp(iconCenter(1))
    expect(order()).toEqual(['gh', 'repo', 'yt', 'a', '+'])
    await wait(1000)
    expect(document.querySelector('.is-taking-in')).toBeNull()
  })

  it('亮了以后挪开就灭，按 Esc 什么都不变', async () => {
    await pickUp(iconCenter(0))
    await wait(320)
    await move(iconCenter(1))
    expect(document.querySelector('.is-taking-in')).toBeNull()
    await move(iconCenter(0))
    await wait(320)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await wait(1)
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
    expect(document.querySelector('.is-taking-in')).toBeNull()
  })
})

describe('把子页面从右键菜单里拖出来', () => {
  const grab = async (name = '议题') => {
    await openMenu('gh')
    fire(menuItem(name), 'pointerdown', { x: 650, y: 100 })
    await move({ x: 640, y: 100 })
  }

  it('离开菜单后菜单关掉，拖到哪儿就插在哪儿，松手变成快捷方式，能撤销', async () => {
    await grab()
    // 还在菜单里：菜单开着，那一行被拿起来，还不是快捷方式
    expect(menuItem('议题').classList.contains('is-sorting')).toBe(true)
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(0)
    // 往旁边歪一点还算在菜单里
    await move({ x: 592, y: 100 })
    expect(document.querySelector('.context-menu-content')).not.toBeNull()
    expect(order()).toEqual(['gh', 'yt', 'repo', 'a', '+'])
    await move(iconCenter(1))
    expect(document.querySelector('.context-menu-content')).toBeNull()
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(1)
    expect(order()).toHaveLength(6)
    expect(order()[1]).not.toBe('yt')
    fire(window, 'pointerup', iconCenter(1))
    await wait(1)
    const store = useShortcutsStore()
    expect(store.shortcuts.map((s) => s.name)).toEqual(['GitHub', '议题', 'YouTube', 'Dotab', 'A'])
    expect(store.shortcuts[1]).toMatchObject({ url: 'https://github.com/issues', customFavicon: 'data:gh' })
    expect(subLinksOf(store.shortcuts[0]).map((l) => l.name)).toEqual(['通知', '拉取请求'])
    // 存下来的和显示的一样
    expect(JSON.parse(localStorage.getItem(SHORTCUTS_KEY)!).map((s: { name: string }) => s.name)).toEqual(['GitHub', '议题', 'YouTube', 'Dotab', 'A'])
    await wait(500)
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(0)
    const toast = useToastStore().current!
    expect(toast.message).toBe('已把“议题”变成快捷方式')
    toast.action!()
    await wait(1)
    expect(store.shortcuts).toEqual(SHORTCUTS)
  })

  it('拖到最后一个图标后面的空处放到最后', async () => {
    await grab()
    await move({ x: GRID.x + CELL_W * 2.5, y: GRID.y + CELL_H * 1.5 })
    fire(window, 'pointerup', { x: GRID.x + CELL_W * 2.5, y: GRID.y + CELL_H * 1.5 })
    await wait(1)
    expect(useShortcutsStore().shortcuts.map((s) => s.name).at(-1)).toBe('议题')
  })

  it('在菜单里就松手、拖到网格外面、按 Esc，都什么也不变', async () => {
    await grab()
    fire(window, 'pointerup', { x: 640, y: 100 })
    await wait(1)
    expect(document.querySelector('.context-menu-content')).not.toBeNull()
    expect(menuItem('议题').classList.contains('is-sorting')).toBe(false)
    await wait(500)
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(0)

    fire(menuItem('议题'), 'pointerdown', { x: 650, y: 100 })
    await move({ x: 640, y: 100 })
    await move(iconCenter(1))
    expect(order()).toHaveLength(6)
    await move({ x: 20, y: 20 })
    expect(order()).toEqual(['gh', 'yt', 'repo', 'a', '+'])
    fire(window, 'pointerup', { x: 20, y: 20 })
    await wait(500)

    await grab()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await wait(500)
    expect(document.querySelector('.context-menu-content')).toBeNull()
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(0)
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
    expect(useToastStore().current).toBeNull()
  })

  it('停回原来的图标上写着放回去，松手不变；停到同一个网站的另一个图标上就挪过去', async () => {
    await grab()
    await move(iconCenter(0))
    await wait(320)
    expect(el('gh').textContent).toContain('放回去')
    fire(window, 'pointerup', iconCenter(0))
    await wait(500)
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)

    await grab()
    await move(iconCenter(2))
    await wait(320)
    expect(el('repo').textContent).toContain('收成子页面')
    fire(window, 'pointerup', iconCenter(2))
    await wait(1)
    const store = useShortcutsStore()
    expect(subLinksOf(store.shortcuts[0]).map((l) => l.name)).toEqual(['通知', '拉取请求'])
    expect(store.shortcuts.map((s) => s.id)).toEqual(['gh', 'yt', 'repo', 'a'])
  })

  it('网格里已经有这个网址时不重复加', async () => {
    const store = useShortcutsStore()
    await store.addShortcut({ name: '我的议题', url: 'https://github.com/issues' })
    await grab()
    await move(iconCenter(1))
    fire(window, 'pointerup', iconCenter(1))
    await wait(1)
    expect(store.shortcuts.map((s) => s.name)).toEqual(['GitHub', 'YouTube', 'Dotab', 'A', '我的议题'])
    expect(subLinksOf(store.shortcuts[0])).toHaveLength(3)
    expect(useToastStore().current!.message).toBe('“我的议题”已经在这里了')
  })
})

describe('子页面在右键菜单里上下拖着换顺序', () => {
  const names = () => menuRows().map((row) => row.textContent?.trim())
  const shifts = () => menuRows().map((row) => (row.parentElement as HTMLElement).style.getPropertyValue('--shift'))
  const saved = () => subLinksOf(useShortcutsStore().shortcuts[0]).map((l) => l.name)
  // 按住第 from 行，过了门槛以后再往下（上）挪 dy
  const drag = async (from: number, dy: number) => {
    const p = rowCenter(from)
    fire(menuRows()[from], 'pointerdown', p)
    const y = p.y + Math.sign(dy) * 8
    await move({ x: p.x, y })
    await move({ x: p.x, y: y + dy })
    return { x: p.x, y: y + dy }
  }

  it('经过的行当场让开，松手存下，菜单还开着能接着排', async () => {
    await openMenu('gh')
    expect(names()).toEqual(['通知', '拉取请求', '议题'])
    const opened = vi.fn()
    window.addEventListener('click', opened)
    const at = await drag(0, 45)
    // 拿起来的跟着指针，过了一半的那行让上来，数据还没动
    expect(shifts()).toEqual(['0 45px', '0 -38px', ''])
    expect(names()).toEqual(['通知', '拉取请求', '议题'])
    expect(saved()).toEqual(['通知', '拉取请求', '议题'])
    fire(window, 'pointerup', at)
    // 浏览器补发的那次点击不会打开网页
    fire(menuRows()[1], 'click', at)
    await wait(1)
    expect(opened).not.toHaveBeenCalled()
    window.removeEventListener('click', opened)
    expect(names()).toEqual(['拉取请求', '通知', '议题'])
    expect(shifts()).toEqual(['', '', ''])
    expect(saved()).toEqual(['拉取请求', '通知', '议题'])
    expect(menuRows()[1].parentElement!.classList.contains('is-raised')).toBe(true)
    await wait(300)
    expect(document.querySelector('.is-raised')).toBeNull()

    // 接着把最后一行拖过头，冲到菜单上沿外面一点：最多到第一行。换回和预设一样时不单独存
    fire(window, 'pointerup', await drag(2, -160))
    await wait(1)
    expect(names()).toEqual(['议题', '拉取请求', '通知'])
    fire(window, 'pointerup', await drag(0, 150))
    await wait(1)
    fire(window, 'pointerup', await drag(1, -30))
    await wait(1)
    expect(names()).toEqual(['通知', '拉取请求', '议题'])
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
    // 和拖图标排序一样，不出提示
    expect(useToastStore().current).toBeNull()
  })

  it('没拖过一半、按 Esc 都不变；轻轻一抖还是点击', async () => {
    await openMenu('gh')
    fire(window, 'pointerup', await drag(0, 15))
    await wait(300)
    expect(saved()).toEqual(['通知', '拉取请求', '议题'])

    fire(menuRows()[0], 'pointerdown', rowCenter(0))
    await move({ x: rowCenter(0).x + 3, y: rowCenter(0).y + 4 })
    expect(document.querySelector('.is-sorting')).toBeNull()
    fire(window, 'pointerup', rowCenter(0))

    await drag(0, 45)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await wait(1)
    fire(window, 'pointerup', rowCenter(1))
    await wait(1)
    expect(saved()).toEqual(['通知', '拉取请求', '议题'])
  })

  it('菜单里列不下的留在原来的位置；开着的标签页不会重新列一遍', async () => {
    const store = useShortcutsStore()
    const many = Array.from({ length: 8 }, (_, i) => ({ name: `页${i}`, url: `https://github.com/p${i}` }))
    await store.setSubLinks('gh', many)
    tabs.list = [{ id: 1, windowId: 1, url: 'https://github.com/x', title: 'X', lastAccessed: 1 }]
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(200)
    await openMenu('gh')
    tabs.list = []
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(200)
    fire(window, 'pointerup', await drag(5, -45))
    await wait(1)
    expect(saved()).toEqual(['页0', '页1', '页2', '页3', '页5', '页4', '页6', '页7'])
    expect(document.querySelectorAll('.open-tab')).toHaveLength(1)
  })

  it('没存下时顺序退回去，菜单里也跟着退', async () => {
    await openMenu('gh')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    fire(window, 'pointerup', await drag(0, 45))
    await wait(1)
    expect(names()).toEqual(['通知', '拉取请求', '议题'])
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
  })
})

describe('开着几页看得见', () => {
  const segments = (id: string) => el(id).querySelectorAll('.open-indicator > i.is-on').length
  it('短横按标签页数分段，菜单列出这几页，点哪个切哪个', async () => {
    tabs.list = [
      tab(1, 'https://github.com/1-Dot/Dotab/issues', 'Issues · 1-Dot/Dotab', 10),
      tab(2, 'https://github.com/notifications', '(2) Notifications · GitHub', 30),
      tab(3, 'https://www.youtube.com/', 'YouTube', 20),
    ]
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(200)
    expect([segments('gh'), segments('repo'), segments('yt'), segments('a')]).toEqual([2, 1, 1, 0])
    expect(el('gh').querySelector<HTMLElement>('.open-indicator')!.style.getPropertyValue('--segment')).toBe('6px')

    await openMenu('gh')
    const rows = Array.from(document.querySelectorAll<HTMLElement>('.open-tab'))
    expect(rows.map((r) => r.textContent?.trim())).toEqual(['Notifications', 'Issues · 1-Dot/Dotab'])
    // 搜索、子页面在前，三个图标在最后，标签页夹在中间
    expect(Array.from(document.querySelectorAll('.context-menu-content > ul')).map((u) => u.className)).toEqual(['', 'tab-list', 'action-row'])
    rows[1].click()
    await wait(1)
    expect(tabs.update).toHaveBeenCalledWith(1, { active: true })
    expect(document.querySelector('.context-menu-content')).toBeNull()

    // 没有搜索和子页面的网站：标签页在上，三个带文字的操作照旧
    tabs.list = [tab(4, 'https://a.com/x', 'X', 1)]
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(200)
    await openMenu('a')
    expect(Array.from(document.querySelectorAll('.context-menu-content li')).map((li) => li.textContent?.trim())).toEqual(['X', '编辑', '子页面', '删除'])
  })
})

const tab = (id: number, url: string, title: string, lastAccessed = 0) => ({ id, windowId: 1, url, title, lastAccessed })
const openWith = async (list: ReturnType<typeof tab>[], id = 'gh') => {
  tabs.list = list
  document.dispatchEvent(new Event('visibilitychange'))
  await wait(200)
  await openMenu(id)
}
const rows = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.open-tab:not(.tab-row-leave-active)')).map((r) => r.textContent?.trim())

describe('把开着的标签页从右键菜单里拖出来', () => {
  const ISSUE = tab(1, 'https://github.com/vuejs/core/issues/1?utm_source=x', 'Slots are slow · Issue #1 · vuejs/core · GitHub', 3)
  const HOME = tab(2, 'https://github.com/', 'GitHub', 2)
  const grab = async (list = [ISSUE], name = 'Slots are slow') => {
    await openWith(list)
    const row = Array.from(document.querySelectorAll<HTMLElement>('.open-tab')).find((r) => r.textContent?.includes(name))!
    fire(row, 'pointerdown', { x: 650, y: 100 })
    await move({ x: 640, y: 100 })
    return row
  }
  const shelf = () => document.querySelector<HTMLElement>('.read-later')
  // 假装 y ≥ 900 的地方是稍后读架子
  const withShelf = () => {
    document.elementFromPoint = (_x, y) => (y >= 900 ? shelf() : null)
  }

  it('拖到网格上变成快捷方式，标签页还开着，能撤销', async () => {
    const row = await grab()
    expect(row.classList.contains('is-dragged-out')).toBe(true)
    // 还在菜单里：稍后读架子先不出来
    expect(shelf()).toBeNull()
    await move(iconCenter(1))
    expect(document.querySelector('.context-menu-content')).toBeNull()
    expect(shelf()?.textContent).toContain('放到这里，稍后读')
    expect(order()).toHaveLength(6)
    fire(window, 'pointerup', iconCenter(1))
    await wait(1)
    const store = useShortcutsStore()
    // 名字是网页标题（不超过 16 个字），网址去掉跟踪参数，同一个网站沿用原来的图标
    expect(store.shortcuts[1]).toMatchObject({ name: 'Slots are slow', url: 'https://github.com/vuejs/core/issues/1', customFavicon: 'data:gh' })
    expect(store.shortcuts.map((s) => s.name)).toEqual(['GitHub', 'Slots are slow', 'YouTube', 'Dotab', 'A'])
    expect(subLinksOf(store.shortcuts[0])).toHaveLength(3)
    expect(tabs.remove).not.toHaveBeenCalled()
    const toast = useToastStore().current!
    expect(toast.message).toBe('已添加“Slots are slow”')
    toast.action!()
    await wait(500)
    expect(store.shortcuts).toEqual(SHORTCUTS)
    expect(shelf()).toBeNull()
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(0)
  })

  it('放到底部的稍后读架子上，记下整个标题，能撤销', async () => {
    withShelf()
    await grab()
    await move(iconCenter(1))
    expect(order()).toHaveLength(6)
    await move({ x: 300, y: 950 })
    expect(order()).toEqual(['gh', 'yt', 'repo', 'a', '+'])
    expect(shelf()!.classList.contains('is-over')).toBe(true)
    await wait(50)
    expect(document.querySelector('.drag-ghost')!.classList.contains('is-taken')).toBe(true)
    fire(window, 'pointerup', { x: 300, y: 950 })
    await wait(1)
    const later = useReadLaterStore()
    expect(later.items).toMatchObject([{ url: 'https://github.com/vuejs/core/issues/1', title: ISSUE.title }])
    expect(shelf()!.classList.contains('is-dragging')).toBe(false)
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
    await wait(500)
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(0)
    const toast = useToastStore().current!
    expect(toast.message).toContain('已放进稍后读')
    toast.action!()
    await wait(1)
    expect(later.items).toEqual([])
  })

  it('子页面拖出来时没有稍后读架子', async () => {
    withShelf()
    await openMenu('gh')
    fire(menuItem('议题'), 'pointerdown', { x: 650, y: 100 })
    await move({ x: 640, y: 100 })
    await move(iconCenter(1))
    expect(shelf()).toBeNull()
  })

  it('停在同一个网站的图标上写着加成子页面，松手就加上，能撤销', async () => {
    await grab()
    await move(iconCenter(0))
    await wait(320)
    expect(el('gh').textContent).toContain('加成子页面')
    fire(window, 'pointerup', iconCenter(0))
    await wait(1)
    const store = useShortcutsStore()
    expect(subLinksOf(store.shortcuts[0]).map((l) => l.name)).toEqual(['通知', '拉取请求', '议题', 'Slots are slow'])
    useToastStore().current!.action!()
    await wait(1)
    expect(store.shortcuts).toEqual(SHORTCUTS)
  })

  it('已经有这个快捷方式时不重复加；已经是子页面的图标不再收', async () => {
    await grab([HOME], 'GitHub')
    await move(iconCenter(1))
    fire(window, 'pointerup', iconCenter(1))
    await wait(1)
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
    expect(useToastStore().current!.message).toBe('“GitHub”已经在这里了')
    await wait(500)

    await grab([tab(3, 'https://github.com/notifications', 'Notifications · GitHub')], 'Notifications')
    await move(iconCenter(0))
    await wait(500)
    expect(document.querySelector('.is-taking-in')).toBeNull()
    expect(order()).toHaveLength(6)
  })

  it('在菜单里松手、拖到空白处、按 Esc 都什么也不变，也不会切过去', async () => {
    const row = await grab()
    fire(window, 'pointerup', { x: 640, y: 100 })
    row.click()
    await wait(1)
    expect(tabs.update).not.toHaveBeenCalled()
    expect(document.querySelector('.context-menu-content')).not.toBeNull()
    await wait(500)

    await grab()
    await move({ x: 20, y: 20 })
    fire(window, 'pointerup', { x: 20, y: 20 })
    await wait(500)
    await grab()
    await move(iconCenter(1))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await wait(500)
    expect(shelf()).toBeNull()
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(0)
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
    expect(useToastStore().current).toBeNull()
  })
})

describe('在右键菜单里用中键关掉标签页', () => {
  const LIST = [tab(1, 'https://github.com/a', 'Alpha', 3), tab(2, 'https://github.com/b', 'Beta', 2), tab(3, 'https://github.com/c', 'Gamma', 1)]
  const middle = async (name: string) => {
    const row = Array.from(document.querySelectorAll<HTMLElement>('.open-tab')).find((r) => r.textContent?.trim() === name)!
    const down = new MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true })
    row.dispatchEvent(down)
    fire(row, 'auxclick', { x: 650, y: 100 }, { button: 1 })
    await wait(1)
    return down.defaultPrevented
  }

  it('关掉的那行收走，菜单还开着能接着关，不会切过去；撤销从 Chrome 最近关掉的里恢复', async () => {
    await openWith(LIST)
    // 按下中键时拦住，列表能滚动时不会变成自动滚屏
    expect(await middle('Beta')).toBe(true)
    expect(tabs.remove).toHaveBeenCalledWith(2)
    expect(rows()).toEqual(['Alpha', 'Gamma'])
    expect(document.querySelector('.context-menu-content')).not.toBeNull()
    expect(tabs.update).not.toHaveBeenCalled()

    sessions.closed = [{ tab: { url: 'https://other.com/', sessionId: 's0' } }, { tab: { url: 'https://github.com/b', sessionId: 's2' } }]
    const toast = useToastStore().current!
    expect(toast.message).toBe('已关掉“Beta”')
    toast.action!()
    await wait(1)
    expect(sessions.restore).toHaveBeenCalledWith('s2')
    expect(tabs.create).not.toHaveBeenCalled()

    await middle('Alpha')
    await middle('Gamma')
    // 关完了：这一段连同分隔线一起没了，其余照旧
    expect(Array.from(document.querySelectorAll('.context-menu-content > ul')).map((u) => u.className)).toEqual(['', 'action-row'])
    // 那一页是窗口里最后一页：恢复整个窗口
    sessions.closed = [{ window: { sessionId: 'w1', tabs: [{ url: 'https://github.com/c' }] } }]
    useToastStore().current!.action!()
    await wait(1)
    expect(sessions.restore).toHaveBeenLastCalledWith('w1')
  })

  it('最近关掉的里找不到时在后台重新打开', async () => {
    await openWith(LIST)
    await middle('Alpha')
    useToastStore().current!.action!()
    await wait(1)
    expect(sessions.restore).not.toHaveBeenCalled()
    expect(tabs.create).toHaveBeenCalledWith({ url: 'https://github.com/a', active: false })
  })

  it('没关成的留着，早就不在了的收走，都不出提示', async () => {
    await openWith(LIST)
    tabs.remove.mockRejectedValueOnce(new Error('Tabs cannot be edited right now'))
    await middle('Alpha')
    expect(rows()).toEqual(['Alpha', 'Beta', 'Gamma'])
    // 在别处关掉了：菜单开着时不自己减，中键点它才收走
    tabs.list = LIST.slice(1)
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(200)
    expect(rows()).toHaveLength(3)
    await middle('Alpha')
    expect(rows()).toEqual(['Beta', 'Gamma'])
    expect(useToastStore().current).toBeNull()
  })
})

describe('图片拖到图标上换图标', () => {
  const image = (name: string, type = 'image/png') => {
    const file = new File(['x'], name, { type })
    return { types: ['Files'], items: [{ kind: 'file', type }], files: [file] }
  }
  const over = async (target: Element, p: { x: number; y: number }, dataTransfer: unknown) => {
    fire(target, 'dragenter', p, { dataTransfer })
    fire(target, 'dragover', p, { dataTransfer })
    await settle()
  }
  const drop = async (target: Element, p: { x: number; y: number }, dataTransfer: unknown) => {
    fire(target, 'drop', p, { dataTransfer })
    await wait(1)
  }
  let lens: ReturnType<typeof vi.fn>
  beforeEach(() => {
    lens = vi.fn()
    vi.spyOn(useUiStore(), 'openLensWithImage').mockImplementation(lens as never)
  })

  it('停在图标上描边亮起来，松手换成它的图标，别的都不动，能撤销', async () => {
    const dt = image('new.png')
    await over(el('yt'), iconCenter(1), dt)
    expect(el('yt').classList.contains('is-taking-in')).toBe(true)
    expect(el('yt').textContent).toContain('换成这张图')
    expect(document.querySelectorAll('.is-taking-in')).toHaveLength(1)
    await drop(el('yt'), iconCenter(1), dt)
    const store = useShortcutsStore()
    expect(store.shortcuts).toEqual(SHORTCUTS.map((s) => (s.id === 'yt' ? { ...s, customFavicon: 'data:new.png' } : s)))
    expect(JSON.parse(localStorage.getItem(SHORTCUTS_KEY)!)[1].customFavicon).toBe('data:new.png')
    expect(document.querySelector('.is-taking-in')).toBeNull()
    expect(lens).not.toHaveBeenCalled()
    const toast = useToastStore().current!
    expect(toast.message).toBe('已给“YouTube”换了图标')
    toast.action!()
    await wait(1)
    expect(store.shortcuts).toEqual(SHORTCUTS)
  })

  it('原来是自动取的图标，撤销后还是自动取', async () => {
    const store = useShortcutsStore()
    await store.setIcon('a', undefined)
    const before = store.shortcuts[3]
    expect('customFavicon' in before).toBe(false)
    await drop(el('a'), iconCenter(3), image('new.png'))
    expect(store.shortcuts[3].customFavicon).toBe('data:new.png')
    useToastStore().current!.action!()
    await wait(1)
    expect(store.shortcuts[3]).toEqual(before)
  })

  it('停在名字上、两个图标之间、空白处都不亮，松手照旧识图', async () => {
    const dt = image('photo.png')
    const name = { x: iconCenter(1).x, y: iconCenter(1).y + 50 }
    for (const [target, p] of [[el('yt'), name], [el('yt'), gapOf(1)], [document.body, { x: 20, y: 20 }]] as const) {
      await over(target, p, dt)
      expect(document.querySelector('.is-taking-in')).toBeNull()
      lens.mockClear()
      await drop(target, p, dt)
      expect(lens).toHaveBeenCalledTimes(1)
    }
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
  })

  it('拖出窗口就灭；拖的不是图片不亮；打不开的图不换', async () => {
    const dt = image('new.png')
    await over(el('yt'), iconCenter(1), dt)
    fire(el('yt'), 'dragleave', iconCenter(1), { dataTransfer: dt })
    await settle()
    expect(document.querySelector('.is-taking-in')).toBeNull()

    await over(el('yt'), iconCenter(1), image('a.zip', 'application/zip'))
    expect(document.querySelector('.is-taking-in')).toBeNull()

    await drop(el('yt'), iconCenter(1), image('broken.heic', 'image/heic'))
    expect(useShortcutsStore().shortcuts).toEqual(SHORTCUTS)
    expect(useToastStore().current!.message).toBe('这张图打不开，图标没换')
  })
})

describe('快捷方式自己的搜索网址', () => {
  const CODE = 'https://github.com/search?type=code&q={query}'
  const setSearch = async (id: string, search: string | undefined) => {
    await useShortcutsStore().setMenu(id, undefined, search)
    await settle()
  }

  it('菜单里的搜索用改过的，关掉的不列，没有内置的加上就有', async () => {
    await setSearch('gh', CODE)
    await openMenu('gh')
    menuItem('搜索').click()
    await settle()
    expect(useUiStore().siteSearches).toEqual([{ name: 'GitHub', urlTemplate: CODE }])

    await openMenu('a')
    expect(menuItem('搜索')).toBeUndefined()
    await setSearch('a', 'https://a.com/?s={query}')
    await openMenu('a')
    expect(menuItem('搜索')).toBeDefined()

    await setSearch('yt', '')
    await openMenu('yt')
    expect(menuItem('搜索')).toBeUndefined()
  })

  it('图标拖到搜索框上变成的标签也用改过的，关掉的飞回去', async () => {
    const box = document.createElement('div')
    box.className = 'search-box-wrapper'
    document.body.append(box)
    const dropOnBox = async (id: string, n: number) => {
      fire(el(id), 'pointerdown', iconCenter(n))
      document.elementFromPoint = () => box
      await move({ x: 300, y: 100 })
      fire(window, 'pointerup', { x: 300, y: 100 })
      await wait(600)
      document.elementFromPoint = () => null
    }
    await setSearch('gh', CODE)
    await dropOnBox('gh', 0)
    expect(useUiStore().siteSearches.map((s) => s.urlTemplate)).toEqual([CODE])
    await setSearch('yt', '')
    await dropOnBox('yt', 1)
    expect(useUiStore().siteSearches).toHaveLength(1)
    expect(order()).toEqual(['gh', 'yt', 'repo', 'a', '+'])
  })
})

describe('同一页开了几个', () => {
  const PAGE = 'https://github.com/a'
  const LIST = [
    tab(1, PAGE, 'Alpha', 5),
    tab(2, 'https://github.com/b', 'Beta', 4),
    tab(3, PAGE + '#top', 'Alpha', 3),
    tab(4, PAGE, 'Alpha', 2),
  ]
  const closeAll = () => document.querySelector<HTMLElement>('.tab-extra li')
  const middle = async () => {
    fire(document.querySelector('.open-tab')!, 'auxclick', { x: 650, y: 100 }, { button: 1 })
    await wait(1)
  }

  it('合成一行写着 ×几，点了切到最近看过的那个；没有重复时没有“关掉多余的”', async () => {
    await openWith(LIST)
    expect(rows()).toEqual(['Alpha×3', 'Beta'])
    expect(closeAll()?.textContent?.trim()).toBe('关掉多余的 2 页')
    document.querySelector<HTMLElement>('.open-tab')!.click()
    await wait(1)
    expect(tabs.update).toHaveBeenCalledWith(1, { active: true })

    await openWith([LIST[0], LIST[1]])
    expect(rows()).toEqual(['Alpha', 'Beta'])
    expect(closeAll()).toBeNull()
  })

  it('一次关掉多余的，菜单收起；撤销从最后关的开始找回来，最后回到这个新标签页', async () => {
    await openWith(LIST)
    closeAll()!.click()
    await wait(1)
    expect(document.querySelector('.context-menu-content')).toBeNull()
    expect(tabs.remove.mock.calls).toEqual([[3], [4]])
    const toast = useToastStore().current!
    expect(toast.message).toBe('已关掉多余的 2 页')

    sessions.closed = [
      { tab: { url: PAGE, sessionId: 's4' } },
      { tab: { url: PAGE + '#top', sessionId: 's3' } },
    ]
    sessions.restore.mockImplementation(async (...args: unknown[]) => {
      sessions.closed = sessions.closed.filter((c) => c.tab?.sessionId !== args[0])
      return {}
    })
    toast.action!()
    await wait(1)
    expect(sessions.restore.mock.calls).toEqual([['s4'], ['s3']])
    expect(tabs.create).not.toHaveBeenCalled()
    expect(tabs.update).toHaveBeenLastCalledWith(999, { active: true })
  })

  it('菜单开着时去了别的网址的不关；要留的那个已经关了，就从剩下的里留一个', async () => {
    await openWith(LIST)
    tabs.list = [LIST[1], LIST[2], { ...LIST[3], url: 'https://github.com/elsewhere' }]
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(200)
    closeAll()!.click()
    await wait(1)
    expect(tabs.remove).not.toHaveBeenCalled()
    expect(useToastStore().current).toBeNull()
  })

  it('中键一次关一个，先关多余的，剩一个时和平常一样', async () => {
    await openWith(LIST)
    await middle()
    expect(tabs.remove).toHaveBeenLastCalledWith(4)
    expect(rows()).toEqual(['Alpha×2', 'Beta'])
    await middle()
    expect(tabs.remove).toHaveBeenLastCalledWith(3)
    expect(rows()).toEqual(['Alpha', 'Beta'])
    expect(closeAll()).toBeNull()
    await middle()
    expect(tabs.remove).toHaveBeenLastCalledWith(1)
    expect(rows()).toEqual(['Beta'])
  })
})
