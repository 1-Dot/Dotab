// B站 的右键菜单把未读按类别列出来
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive, type App } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { BILI_NOTIFY_KEY, BILI_UNREAD_KEY } from '../../data/storageKeys'
import type { Shortcut } from '../../stores/shortcuts'

const NONE = { reply: 0, at: 0, like: 0, system: 0, up: 0, dm: 0 }
const BILI = { id: 'bili', name: 'B站', url: 'https://www.bilibili.com/' } as Shortcut
const GITHUB = { id: 'gh', name: 'GitHub', url: 'https://github.com/' } as Shortcut

let app: App
let changed: (changes: Record<string, { newValue: unknown }>, area: string) => void
const opened = vi.fn()

const settle = async () => {
  for (let i = 0; i < 8; i++) await nextTick()
}
const mount = async (shortcut: Shortcut, counts: Partial<typeof NONE>, enabled = true) => {
  const stored = { [BILI_NOTIFY_KEY]: enabled, [BILI_UNREAD_KEY]: { counts: { ...NONE, ...counts }, checkedAt: 1 } }
  vi.stubGlobal('chrome', {
    storage: { local: { get: async () => stored }, onChanged: { addListener: (fn: typeof changed) => (changed = fn) } },
  })
  vi.resetModules()
  const { useUnreadBadges } = await import('../../composables/useUnreadBadges')
  useUnreadBadges()
  await settle()
  const { default: ContextMenu } = await import('../ContextMenu.vue')
  const props = reactive({ visible: true, x: 0, y: 0, shortcut, flipUp: false })
  app = createApp(defineComponent(() => () => h(ContextMenu, { ...props, onOpen: opened })))
  app.use(createPinia())
  app.mount('#app')
  await settle()
  return props
}
const sections = () => Array.from(document.querySelectorAll<HTMLElement>('.unread-section'))
const names = () => sections().map((li) => li.textContent!.trim())

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  document.body.innerHTML = '<div id="app"></div>'
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  opened.mockClear()
})
afterEach(() => {
  app.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('有未读的才列，点哪个去哪一栏，按着 Ctrl 或中键在新标签页打开', async () => {
  await mount(BILI, { reply: 3, dm: 120 })
  expect(names()).toEqual(['回复3', '私信99+'])
  const [reply, dm] = sections()
  reply.click()
  expect(opened).toHaveBeenLastCalledWith('https://message.bilibili.com/#/reply', false, reply)
  dm.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))
  expect(opened).toHaveBeenLastCalledWith('https://message.bilibili.com/#/whisper', true, dm)
  reply.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 }))
  expect(opened).toHaveBeenLastCalledWith('https://message.bilibili.com/#/reply', true, reply)
})

it('菜单开着时只有数字跟着变，行不增不减；读完的不再写数字', async () => {
  await mount(BILI, { reply: 3, dm: 1 })
  changed({ [BILI_UNREAD_KEY]: { newValue: { counts: { ...NONE, dm: 2, like: 5 }, checkedAt: 2 } } }, 'local')
  await settle()
  expect(names()).toEqual(['回复', '私信2'])
})

it('往上翻开时顺序倒过来，搜索和子页面还是离鼠标最近', async () => {
  const props = await mount(BILI, { reply: 3 })
  const order = () => Array.from(document.querySelectorAll('.context-menu > ul')).map((ul) => ul.querySelector('li')!.className || 'list')
  const before = order()
  props.flipUp = true
  await settle()
  expect(order()).toEqual([...before].reverse())
})

it('没有未读、没打开这个开关、别的网站，都和以前一样', async () => {
  await mount(BILI, {})
  expect(sections()).toHaveLength(0)
  app.unmount()
  await mount(BILI, { reply: 3 }, false)
  expect(sections()).toHaveLength(0)
  app.unmount()
  await mount(GITHUB, { reply: 3 })
  expect(sections()).toHaveLength(0)
})
