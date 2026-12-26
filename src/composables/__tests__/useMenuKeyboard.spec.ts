// 右键菜单的键盘操作：整个菜单挂起来，用按键走一遍
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type { Shortcut } from '../../stores/shortcuts'
import ContextMenu from '../../components/ContextMenu.vue'
import { useContextMenu } from '../useContextMenu'

const SITE = {
  id: 'site',
  name: 'Site',
  url: 'https://site.example/',
  search: 'https://site.example/?q={query}',
  subLinks: [
    { name: '动态', url: 'https://site.example/feed' },
    { name: '稍后再看', url: 'https://site.example/later' },
    { name: 'Releases', url: 'https://site.example/releases' },
  ],
} as Shortcut
const PLAIN = { id: 'plain', name: 'Plain', url: 'https://plain.example/', subLinks: [] } as unknown as Shortcut

let app: App
let menu: ReturnType<typeof useContextMenu<Shortcut | null>>
let tile: HTMLButtonElement
let log: string[]

const settle = async () => {
  for (let i = 0; i < 6; i++) await nextTick()
}
const press = async (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  ;(document.activeElement ?? document.body).dispatchEvent(event)
  await settle()
  return event
}
const keys = async (...list: string[]) => {
  for (const key of list) await press(key)
}
const root = () => document.querySelector<HTMLElement>('.context-menu')
const nameOf = (el: Element | null) => el?.getAttribute('aria-label') ?? el?.textContent?.trim()
// 键盘选中的那一项；没有就是 null
const lit = () => (root()?.classList.contains('is-key-nav') ? nameOf(document.activeElement) : null)
const row = (name: string) => Array.from(root()!.querySelectorAll<HTMLElement>('li')).find((li) => nameOf(li) === name)!
const open = async (shortcut: Shortcut | null) => {
  menu.openContextMenu(new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), shortcut)
  await settle()
}
// 鼠标停在哪一项上。jsdom 里没有 :hover
const hover = (el: Element | null) => {
  const find = Element.prototype.querySelector
  vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (this: Element, selector: string) {
    return selector.includes(':hover') ? el : find.call(this, selector)
  })
}

beforeEach(() => {
  log = []
  document.body.innerHTML = '<div id="app"></div>'
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const pinia = createPinia()
  setActivePinia(pinia)
  app = createApp(
    defineComponent(() => {
      menu = useContextMenu<Shortcut | null>()
      const { contextMenu, closeContextMenu } = menu
      const act = (name: string) => (...args: unknown[]) => {
        log.push([name, ...args.filter((arg) => typeof arg === 'string' || typeof arg === 'boolean')].join(' '))
        if (name === 'search') document.querySelector<HTMLElement>('input')!.focus()
        closeContextMenu()
      }
      return () => [
        h('button', { id: 'tile' }),
        h('input'),
        contextMenu.visible &&
          h(ContextMenu, {
            ...contextMenu,
            shortcut: contextMenu.shortcut as Shortcut | null,
            onOpen: act('open'),
            onSearch: act('search'),
            onEdit: act('edit'),
            onDelete: act('delete'),
            onSubLinks: act('subLinks'),
            onAdd: act('add'),
            onSettings: act('settings'),
          }),
      ]
    }),
  )
  app.use(pinia)
  app.mount('#app')
  tile = document.querySelector('#tile')!
  tile.focus()
})
afterEach(() => {
  app.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('右键菜单的键盘操作', () => {
  it('没碰键盘时焦点不动，也没有哪一项亮着', async () => {
    await open(SITE)
    expect(document.activeElement).toBe(tile)
    expect(lit()).toBeNull()
  })

  it('上下键一项一项走，图标排算一站，到头绕回去', async () => {
    await open(SITE)
    const seen: unknown[] = []
    for (let i = 0; i < 6; i++) {
      await press('ArrowDown')
      seen.push(lit())
    }
    expect(seen).toEqual(['搜索', '动态', '稍后再看', 'Releases', '编辑', '搜索'])
    await press('ArrowUp')
    expect(lit()).toBe('编辑')
    await press('ArrowUp')
    expect(lit()).toBe('Releases')
  })

  it('一上来按上键到最后一站；左右键在图标排里走，从中间按上下键也出得来', async () => {
    await open(SITE)
    await press('ArrowUp')
    expect(lit()).toBe('编辑')
    await press('ArrowRight')
    expect(lit()).toBe('子页面')
    await press('ArrowUp')
    expect(lit()).toBe('Releases')
    await keys('ArrowDown', 'ArrowLeft')
    expect(lit()).toBe('删除')
    await press('ArrowDown')
    expect(lit()).toBe('搜索')
    // 竖着的项上左右键没有用
    await press('ArrowRight')
    expect(lit()).toBe('搜索')
    await press('End')
    expect(lit()).toBe('删除')
    await press('Home')
    expect(lit()).toBe('搜索')
  })

  it('回车选中：菜单关掉，焦点还给原来的地方；Ctrl 跟着一起按就在新标签页打开', async () => {
    await open(SITE)
    await keys('ArrowDown', 'ArrowDown', 'Enter')
    expect(log).toEqual(['open https://site.example/feed false'])
    expect(root()).toBeNull()
    expect(document.activeElement).toBe(tile)

    await open(SITE)
    await keys('ArrowDown', 'ArrowDown')
    await press('Enter', { ctrlKey: true })
    expect(log.at(-1)).toBe('open https://site.example/feed true')
  })

  it('选了要去搜索框的，焦点留在搜索框', async () => {
    await open(SITE)
    await keys('ArrowDown', ' ')
    expect(log).toEqual(['search'])
    expect(document.activeElement?.tagName).toBe('INPUT')
  })

  it('什么都没选中时回车不做事，也不会落到后面的图标上；按着不放的回车不算', async () => {
    await open(SITE)
    expect((await press('Enter')).defaultPrevented).toBe(true)
    await press('ArrowDown')
    await press('Enter', { repeat: true })
    expect(log).toEqual([])
    expect(root()).not.toBeNull()
  })

  it('Esc 关掉菜单，焦点还回去', async () => {
    await open(SITE)
    await keys('ArrowDown', 'Escape')
    expect(root()).toBeNull()
    expect(document.activeElement).toBe(tile)
  })

  it('字母跳到首字母，汉字按拼音；同一个字母连着按往下找，接着敲别的就缩小范围', async () => {
    vi.useFakeTimers()
    await open(SITE)
    await press('s')
    expect(lit()).toBe('搜索')
    await press('s')
    expect(lit()).toBe('稍后再看')
    await press('S', { shiftKey: true })
    expect(lit()).toBe('删除')
    vi.advanceTimersByTime(1000)
    await keys('s', 'h', 'z')
    expect(lit()).toBe('稍后再看')
    vi.advanceTimersByTime(1000)
    await press('r')
    expect(lit()).toBe('Releases')
    // 没有这个字母的：不动，也不传给页面
    expect((await press('q')).defaultPrevented).toBe(true)
    expect(lit()).toBe('Releases')
    expect(log).toEqual([])
    vi.useRealTimers()
  })

  it('浏览器的快捷键不拦', async () => {
    await open(SITE)
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect((await press('t', init)).defaultPrevented).toBe(false)
    }
    expect((await press('F5')).defaultPrevented).toBe(false)
    expect(lit()).toBeNull()
  })

  it('接着鼠标下面那一项走；鼠标在菜单里一动就换回鼠标，排版变了补发的不算', async () => {
    await open(SITE)
    hover(row('动态'))
    await press('ArrowDown')
    expect(lit()).toBe('稍后再看')

    const move = async (target: Element, movementX: number) => {
      const event = new MouseEvent('mousemove', { bubbles: true })
      Object.assign(event, { movementX, movementY: 0 })
      target.dispatchEvent(event)
      await settle()
    }
    await move(row('动态'), 0)
    await move(tile, 5)
    expect(lit()).toBe('稍后再看')
    await move(row('动态'), 5)
    expect(lit()).toBeNull()
    await press('Enter')
    expect(log).toEqual(['open https://site.example/feed false'])
  })

  it('用菜单键或 Shift+F10 打开的直接选中第一项，用鼠标打开的不选', async () => {
    await press('ContextMenu')
    await open(PLAIN)
    expect(lit()).toBe('编辑')
    await press('Escape')
    expect(document.activeElement).toBe(tile)

    await press('F10', { shiftKey: true })
    await open(null)
    expect(lit()).toBe('添加快捷方式')
    await press('Escape')

    await press('ContextMenu')
    window.dispatchEvent(new MouseEvent('mousedown', { button: 2 }))
    await open(PLAIN)
    expect(lit()).toBeNull()
  })

  it('用鼠标点别处关掉时，已经去了别处的焦点不抢回来', async () => {
    await open(SITE)
    await press('ArrowDown')
    const input = document.querySelector<HTMLElement>('input')!
    input.focus()
    menu.closeContextMenu()
    await settle()
    expect(document.activeElement).toBe(input)
  })
})
