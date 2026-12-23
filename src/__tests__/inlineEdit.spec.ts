// 271 原地改：整页挂起来，按 F2 改快捷方式的名字，双击改问候语
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App as VueApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { SETTINGS_KEY, SHORTCUTS_KEY } from '../data/storageKeys'
import { useSettingsStore } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'

const stub = (name: string) => ({ default: defineComponent({ name, setup: (_, { expose }) => (expose({ focus() {} }), () => h('div')) }) })
vi.mock('../components/SearchBox.vue', () => stub('SearchBox'))
vi.mock('../components/PageBackdrop.vue', () => stub('PageBackdrop'))
vi.mock('../components/WallpaperCredit.vue', () => stub('WallpaperCredit'))
vi.mock('../components/ToastHost.vue', () => stub('ToastHost'))
vi.mock('../composables/usePageBackground', () => ({ usePageBackground: () => {} }))
vi.mock('../composables/useSync', () => ({ useSync: () => {} }))

const SHORTCUTS = [
  { id: 'gh', name: 'GitHub', url: 'https://github.com', customFavicon: 'data:gh', subLinks: [{ name: '通知', url: 'https://github.com/notifications' }] },
  { id: 'yt', name: 'YouTube', url: 'https://www.youtube.com', customFavicon: 'data:yt' },
]

let app: VueApp
const cell = (id: string) => document.querySelector<HTMLElement>(`.shortcuts-grid > [data-shortcut-id="${id}"]`)!
const field = () => document.querySelector<HTMLInputElement>('.inline-edit')
const settle = async () => {
  for (let i = 0; i < 4; i++) await nextTick()
}
const press = async (key: string, init: KeyboardEventInit = {}, target: EventTarget = document.activeElement ?? document.body) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  await settle()
  return event
}
// jsdom 没有真的鼠标：:hover 认的是最近一次 mouseover
const hover = (el: Element | null) => (el ?? document.body).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
const names = () => useShortcutsStore().shortcuts.map((s) => s.name)

beforeEach(async () => {
  localStorage.clear()
  document.body.innerHTML = '<div id="app"></div>'
  localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(SHORTCUTS))
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ greetingMessage: '{greeting}，1Dot' }))
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
  const pinia = createPinia()
  setActivePinia(pinia)
  const { default: App } = await import('../App.vue')
  app = createApp(App)
  app.use(pinia)
  app.mount('#app')
  await settle()
})
afterEach(() => {
  hover(null)
  app.unmount()
  vi.unstubAllGlobals()
})

describe('按 F2 改快捷方式的名字', () => {
  it('鼠标停在图标上：名字就地变成输入框并全选，回车存下，别的都不变', async () => {
    hover(cell('gh'))
    expect((await press('F2')).defaultPrevented).toBe(true)
    const input = field()!
    expect(cell('gh').contains(input)).toBe(true)
    expect(document.activeElement).toBe(input)
    expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(['GitHub', 0, 6])
    expect(cell('gh').getAttribute('draggable')).toBe('false')
    input.value = '  代码  '
    await press('Enter')
    expect(field()).toBeNull()
    expect(useShortcutsStore().shortcuts).toEqual([{ ...SHORTCUTS[0], name: '代码' }, SHORTCUTS[1]])
    expect(JSON.parse(localStorage.getItem(SHORTCUTS_KEY)!)[0].name).toBe('代码')
    expect(cell('gh').getAttribute('draggable')).toBe('true')
    // 鼠标开始的，改完焦点不留在图标上
    expect(document.activeElement).toBe(document.body)
  })

  it('输入法选字时的回车和 Esc 不算', async () => {
    hover(cell('gh'))
    await press('F2')
    field()!.value = 'dai ma'
    await press('Enter', { isComposing: true })
    await press('Escape', { isComposing: true })
    await press('Enter', { keyCode: 229 })
    expect(field()).not.toBeNull()
    expect(names()).toEqual(['GitHub', 'YouTube'])
    field()!.value = '代码'
    await press('Enter')
    expect(names()).toEqual(['代码', 'YouTube'])
  })

  it('Esc 不改，清空等于没改，点别处存下', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem')
    hover(cell('yt'))
    await press('F2')
    field()!.value = '油管'
    await press('Escape')
    await press('F2')
    field()!.value = '   '
    await press('Enter')
    await press('F2')
    await press('Enter')
    expect(names()).toEqual(['GitHub', 'YouTube'])
    expect(write).not.toHaveBeenCalled()
    write.mockRestore()

    await press('F2')
    field()!.value = '油管'
    field()!.blur()
    await settle()
    expect(field()).toBeNull()
    expect(names()).toEqual(['GitHub', '油管'])
  })

  it('键盘停在图标上时改的是它，改完焦点回去；点别处收起时不抢焦点', async () => {
    hover(cell('gh'))
    cell('yt').focus()
    await press('F2')
    expect(cell('yt').contains(field())).toBe(true)
    field()!.value = '油管'
    await press('Enter')
    expect(document.activeElement).toBe(cell('yt'))

    await press('F2')
    const other = document.querySelector<HTMLElement>('.avatar-button')!
    other.focus()
    await settle()
    expect(field()).toBeNull()
    expect(document.activeElement).toBe(other)

    // 键盘停在 yt 上，鼠标又动了：改鼠标下的那个
    cell('yt').focus()
    window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }))
    await press('F2')
    expect(cell('gh').contains(field())).toBe(true)
  })

  it('点输入框不会打开网站，按键不会带动页面', async () => {
    const opened = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener('click', opened)
    hover(cell('gh'))
    await press('F2')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    field()!.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
    expect(opened).not.toHaveBeenCalled()
    expect(useUiStore().activeShortcutId).toBeNull()
    await press('Delete')
    expect(names()).toEqual(['GitHub', 'YouTube'])
    window.removeEventListener('click', opened)
  })

  it('没停在图标上、带修饰键、对话框开着时没反应', async () => {
    await press('F2')
    hover(document.querySelector('.add-shortcut-button'))
    await press('F2')
    hover(cell('gh'))
    await press('F2', { shiftKey: true })
    expect(field()).toBeNull()
    useUiStore().isLensModalOpen = true
    await press('F2')
    expect(field()).toBeNull()
  })

  it('改到一半别处改了同一个名字，正在打的字还在', async () => {
    hover(cell('gh'))
    await press('F2')
    field()!.value = '代码'
    void useShortcutsStore().replaceAll([{ ...SHORTCUTS[0], name: 'Git' }, SHORTCUTS[1]], false)
    await settle()
    expect(field()!.value).toBe('代码')
    await press('Enter')
    expect(names()).toEqual(['代码', 'YouTube'])
  })
})

describe('双击改问候语', () => {
  const heading = () => document.querySelector<HTMLElement>('.user-greeting h1')!
  const begin = async () => {
    heading().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await settle()
  }
  const saved = () => useSettingsStore().greetingMessage

  it('改的是带占位符的那句，光标在最后；存下后照样按时段显示', async () => {
    expect(heading().textContent).not.toContain('{')
    await begin()
    expect(field()!.value).toBe('{greeting}，1Dot')
    expect(field()!.selectionStart).toBe('{greeting}，1Dot'.length)
    field()!.value = '{greeting}，点'
    await press('Enter')
    expect(saved()).toBe('{greeting}，点')
    expect(field()).toBeNull()
    expect(heading().textContent).toMatch(/^(夜深了|早上好|上午好|中午好|下午好|晚上好)，点$/)
  })

  it('Esc 不改；清空回到默认的那句', async () => {
    await begin()
    field()!.value = '别的'
    await press('Escape')
    expect(saved()).toBe('{greeting}，1Dot')
    await begin()
    field()!.value = ' '
    await press('Enter')
    expect(saved()).toBe('Hello, User')
  })
})
