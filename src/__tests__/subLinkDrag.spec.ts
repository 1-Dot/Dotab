/// <reference lib="dom.iterable" />
// 250 开着几页看得见、254 子页面拖出拖进：整页挂起来，用假的布局和指针事件走一遍手势
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App as VueApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { SHORTCUTS_KEY } from '../data/storageKeys'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { subLinksOf } from '../data/subLinks'

const stub = (name: string) => ({ default: defineComponent({ name, setup: (_, { expose }) => (expose({ focus() {} }), () => h('div')) }) })
vi.mock('../components/SearchBox.vue', () => stub('SearchBox'))
vi.mock('../components/PageBackdrop.vue', () => stub('PageBackdrop'))
vi.mock('../components/WallpaperCredit.vue', () => stub('WallpaperCredit'))
vi.mock('../components/ToastHost.vue', () => stub('ToastHost'))
vi.mock('../components/UserGreeting.vue', () => stub('UserGreeting'))
vi.mock('../composables/usePageBackground', () => ({ usePageBackground: () => {} }))
vi.mock('../composables/useSync', () => ({ useSync: () => {} }))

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
const layout: Record<string, (el: Element) => number> = {
  offsetLeft: (el) => (isCell(el) ? cellPos(el).x : isIcon(el) ? 17 : 0),
  offsetTop: (el) => (isCell(el) ? cellPos(el).y : isIcon(el) ? 14 : 0),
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
  tabs.update.mockClear()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('chrome', {
    tabs: { query: async () => tabs.list, getCurrent: async () => ({ id: 999, windowId: 1 }), update: tabs.update, remove: async () => {} },
    windows: { update: async () => ({}) },
  })
  vi.stubGlobal('CSS', { escape: (text: string) => text })
  document.elementFromPoint = () => null
  for (const [name, read] of Object.entries(layout)) {
    vi.spyOn(HTMLElement.prototype, name as 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return read(this)
    })
  }
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('shortcuts-grid')) return rect(GRID.x, GRID.y, COLS * CELL_W, CELL_H * 3)
    if (this.classList.contains('context-menu-content')) return rect(600, 0, 200, 300)
    if (isCell(this)) return rect(GRID.x + cellPos(this).x, GRID.y + cellPos(this).y, 96, 113)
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

describe('254 把快捷方式拖到同一个网站的图标上', () => {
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

describe('254 把子页面从右键菜单里拖出来', () => {
  const grab = async (name = '议题') => {
    await openMenu('gh')
    fire(menuItem(name), 'pointerdown', { x: 650, y: 100 })
    await move({ x: 640, y: 100 })
  }

  it('离开菜单后菜单关掉，拖到哪儿就插在哪儿，松手变成快捷方式，能撤销', async () => {
    await grab()
    // 还在菜单里：菜单开着，那一项变淡
    expect(menuItem('议题').classList.contains('is-dragged-out')).toBe(true)
    expect(document.querySelectorAll('.drag-ghost')).toHaveLength(1)
    expect(order()).toEqual(['gh', 'yt', 'repo', 'a', '+'])
    await move(iconCenter(1))
    expect(document.querySelector('.context-menu-content')).toBeNull()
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
    expect(menuItem('议题').classList.contains('is-dragged-out')).toBe(false)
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

describe('250 开着几页看得见', () => {
  const segments = (id: string) => el(id).querySelectorAll('.open-indicator > i.is-on').length
  it('短横按标签页数分段，菜单列出这几页，点哪个切哪个', async () => {
    const tab = (id: number, url: string, title: string, lastAccessed: number) => ({ id, windowId: 1, url, title, lastAccessed })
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
