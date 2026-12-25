// 按住右键时快捷方式保持按下的样子：从按下到松开，中途拖到哪里、关没关菜单都一样
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App as VueApp } from 'vue'
import { useContextMenu } from '../useContextMenu'

interface Item {
  id: string
}

let app: VueApp
let menu: ReturnType<typeof useContextMenu<Item | null>>
let tile: HTMLElement
let blank: HTMLElement
const listeners = new Map<string, EventListener[]>()

// 只有真的鼠标事件才算数，测试里造不出来，所以直接把事件交给登记过的监听
const send = async (type: string, init: Partial<MouseEvent> = {}) => {
  const event = { button: 2, buttons: 2, clientX: 0, clientY: 0, isTrusted: true, target: tile, ...init }
  for (const listener of listeners.get(type) ?? []) listener(event as unknown as Event)
  await nextTick()
  await nextTick()
}

beforeEach(() => {
  listeners.clear()
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener) => {
    listeners.set(type, [...(listeners.get(type) ?? []), listener as EventListener])
  })
  // jsdom 不认测试环境里的 window，去掉 view 再造事件
  const Real = MouseEvent
  vi.stubGlobal(
    'MouseEvent',
    class extends Real {
      constructor(type: string, init: MouseEventInit = {}) {
        super(type, { ...init, view: null })
      }
    },
  )
  document.elementFromPoint = () => null
  tile = document.createElement('a')
  blank = document.createElement('div')
  document.body.append(tile, blank)
  const host = document.createElement('div')
  app = createApp(
    defineComponent(() => {
      menu = useContextMenu<Item | null>()
      return () => h('div')
    }),
  )
  app.mount(host)
  tile.addEventListener('contextmenu', (event) => menu.openContextMenu(event, { id: 'tile' }))
})

afterEach(() => {
  app.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('按住右键的快捷方式', () => {
  it('按下就记住，拖开也不变，松开才清空，菜单留着', async () => {
    await send('mousedown')
    expect(menu.heldShortcut.value?.id).toBe('tile')
    await send('mousemove', { clientX: 200, clientY: 200 })
    expect(menu.heldShortcut.value?.id).toBe('tile')
    await send('mouseup', { buttons: 0 })
    expect(menu.heldShortcut.value).toBeNull()
    expect(menu.contextMenu.visible).toBe(true)
  })

  it('按着时关掉菜单，也要等松开才清空', async () => {
    await send('mousedown')
    menu.closeContextMenu()
    expect(menu.heldShortcut.value?.id).toBe('tile')
    await send('mouseup', { buttons: 0 })
    expect(menu.heldShortcut.value).toBeNull()
  })

  it('在窗口外松开：鼠标回来时已经没按着，就清空', async () => {
    await send('mousedown')
    await send('mousemove', { buttons: 0 })
    expect(menu.heldShortcut.value).toBeNull()
  })

  it('按着时切到别的窗口就清空', async () => {
    await send('mousedown')
    await send('blur')
    expect(menu.heldShortcut.value).toBeNull()
  })

  it('左键按下，或在没有菜单的地方按右键，都不算', async () => {
    await send('mousedown', { button: 0, buttons: 1 })
    expect(menu.heldShortcut.value).toBeNull()
    await send('mousedown', { target: blank })
    expect(menu.heldShortcut.value).toBeNull()
  })
})
