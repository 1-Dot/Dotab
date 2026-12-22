/// <reference lib="dom.iterable" />
// 子页面对话框：拖每行左边的点换顺序、最上面一行改搜索网址，都是保存后才存下。
// 一行 55 高，对话框里一次看得见 300
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App as VueApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import SubLinksModal from '../SubLinksModal.vue'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useUiStore } from '../../stores/ui'
import { useToastStore } from '../../stores/toast'
import { subLinksOf } from '../../data/subLinks'

const ROW = 55
let app: VueApp
const lines = () => Array.from(document.querySelectorAll<HTMLElement>('.row > .row-line'))
const names = () => Array.from(document.querySelectorAll<HTMLInputElement>('.name-input')).map((input) => input.value)
const shifts = () => lines().map((line) => line.parentElement!.style.getPropertyValue('--shift'))
const body = () => document.querySelector<HTMLElement>('.modal-body')!

const fire = (target: EventTarget, type: string, y: number, extra: Record<string, unknown> = {}) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: y })
  Object.assign(event, { pointerType: 'mouse', ...extra })
  target.dispatchEvent(event)
}
const settle = async () => {
  await nextTick()
  await nextTick()
}
// 按住第 from 行左边的点，过了门槛以后再挪 dy
const drag = async (from: number, dy: number) => {
  const y = from * ROW + 20
  fire(document.querySelectorAll('.grip')[from], 'pointerdown', y)
  fire(window, 'pointermove', y + Math.sign(dy) * 8)
  fire(window, 'pointermove', y + Math.sign(dy) * 8 + dy)
  await settle()
}
const drop = async () => {
  fire(window, 'pointerup', 0)
  await settle()
}

const open = async (count: number) => {
  const store = useShortcutsStore()
  store.shortcuts = [
    { id: 'x', name: 'X', url: 'https://site.com', subLinks: Array.from({ length: count }, (_, i) => ({ name: `页${i}`, url: `https://site.com/p${i}` })) },
  ]
  useUiStore().subLinksShortcutId = 'x'
  app.mount('#app')
  await settle()
}

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('row-line') ? lines().indexOf(this) * ROW : 0
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.classList.contains('modal-body') ? new DOMRect(0, 0, 400, 300) : new DOMRect(0, 0, 0, 0)
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  app = createApp(SubLinksModal)
  app.use(pinia)
})
afterEach(async () => {
  // 松手后会拦掉紧跟着的一次 click，过一拍才撤；等它撤了再跑下一个
  await new Promise((resolve) => setTimeout(resolve))
  app.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('子页面对话框里换顺序', () => {
  it('拖左边的点，别的行让开；松手换好，保存才存下', async () => {
    await open(3)
    await drag(0, 60)
    expect(shifts()).toEqual(['0 60px', '0 -55px', ''])
    await drop()
    expect(names()).toEqual(['页1', '页0', '页2'])
    expect(shifts()).toEqual(['', '', ''])
    const store = useShortcutsStore()
    expect(subLinksOf(store.shortcuts[0]).map((l) => l.name)).toEqual(['页0', '页1', '页2'])
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await settle()
    expect(subLinksOf(store.shortcuts[0]).map((l) => l.name)).toEqual(['页1', '页0', '页2'])
  })

  it('Esc 只取消这次拖动，不会传给对话框', async () => {
    await open(3)
    const outer = vi.fn()
    window.addEventListener('keydown', outer)
    await drag(0, 60)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await drop()
    expect(names()).toEqual(['页0', '页1', '页2'])
    expect(outer).not.toHaveBeenCalled()
    // 没在拖时照常
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(outer).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', outer)
  })

  it('行多了拖到底边自己往下滚，滚过的也算拖过；排到底就不再滚', async () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    await open(9)
    // 拖到 295，离底边 5：每帧滚一点，最多滚到 400
    let top = 0
    Object.defineProperty(body(), 'scrollTop', { get: () => top, set: (v: number) => (top = Math.min(400, Math.max(0, v))), configurable: true })
    await drag(0, 267)
    for (let i = 0; i < 200 && frames.length; i++) frames.shift()!(0)
    await settle()
    // 最后一行离第一行 440，指针自己走了 267，剩下的靠滚
    expect(top).toBeGreaterThanOrEqual(440 - 267)
    expect(top).toBeLessThan(440 - 267 + 12)
    expect(shifts()[0]).toBe('0 440px')
    await drop()
    expect(names().at(-1)).toBe('页0')
  })

  it('只有一行时没有拖动的点；超过 6 行时说清菜单只列前 6 个', async () => {
    await open(1)
    expect(document.querySelector('.grip')).toBeNull()
    expect(document.querySelector('.hint')!.textContent).not.toContain('菜单只列')
    useShortcutsStore().shortcuts = [{ ...useShortcutsStore().shortcuts[0], id: 'y', subLinks: Array.from({ length: 7 }, (_, i) => ({ name: `页${i}`, url: `https://site.com/p${i}` })) }]
    useUiStore().subLinksShortcutId = 'y'
    await settle()
    expect(document.querySelectorAll('.grip')).toHaveLength(7)
    expect(document.querySelector('.hint')!.textContent).toContain('菜单只列前 6 个')
  })
})

describe('子页面对话框里的搜索', () => {
  const input = () => document.querySelector<HTMLInputElement>('.search-row input')!
  const button = () => document.querySelector<HTMLButtonElement>('.search-row button')!
  const type = async (text: string) => {
    input().value = text
    input().dispatchEvent(new Event('input'))
    await settle()
  }
  const save = async () => {
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await settle()
  }
  const openFor = async (url: string, search?: string) => {
    useShortcutsStore().shortcuts = [{ id: 'x', name: 'X', url, ...(search !== undefined && { search }) }]
    useUiStore().subLinksShortcutId = 'x'
    app.mount('#app')
    await settle()
  }
  const stored = () => useShortcutsStore().shortcuts[0]

  it('内置的填在里面；不动就保存，什么都不多存', async () => {
    await openFor('https://github.com')
    expect(input().value).toBe('https://github.com/search?q=%s')
    await save()
    expect(stored()).toEqual({ id: 'x', name: 'X', url: 'https://github.com' })
  })

  it('改了就存改过的；清空是不要，再点一下填回内置的', async () => {
    await openFor('https://github.com')
    await type('https://github.com/search?type=code&q=%s')
    await save()
    expect(stored().search).toBe('https://github.com/search?type=code&q={query}')
    expect(button().title).toBe('不要搜索')
    button().click()
    await settle()
    expect([input().value, button().title]).toEqual(['', '恢复默认的搜索'])
    await save()
    expect(stored().search).toBe('')
    button().click()
    await settle()
    expect(input().value).toBe('https://github.com/search?q=%s')
    await save()
    expect('search' in stored()).toBe(false)
  })

  it('没有内置的网站能加；网址不对就提示，不关也不存', async () => {
    await openFor('https://blog.example.dev')
    expect([input().value, button().classList.contains('is-hidden')]).toEqual(['', true])
    await type('https://blog.example.dev/?s=vue')
    await save()
    expect(useToastStore().current?.message).toContain('%s')
    expect('search' in stored()).toBe(false)
    await type('blog.example.dev/?s=%s')
    await save()
    expect(stored().search).toBe('https://blog.example.dev/?s={query}')
  })

  it('打开时显示存过的，关掉的是空的', async () => {
    await openFor('https://github.com', '')
    expect([input().value, input().placeholder]).toEqual(['', '不要搜索'])
    useShortcutsStore().shortcuts = [{ id: 'y', name: 'Y', url: 'https://a.com', search: 'https://a.com/?s={query}' }]
    useUiStore().subLinksShortcutId = 'y'
    await settle()
    expect(input().value).toBe('https://a.com/?s=%s')
  })
})
