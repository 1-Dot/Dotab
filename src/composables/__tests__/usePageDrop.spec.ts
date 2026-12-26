import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, type App } from 'vue'
import { useShortcutsStore } from '../../stores/shortcuts'
import { usePageDrop } from '../usePageDrop'
import { SHORTCUT_DRAG_TYPE } from '../useShortcutReorder'

const TEXT = { 'text/plain': '渐进模糊' }
const LINK = { 'text/uri-list': 'https://example.com/a', 'text/plain': 'https://example.com/a' }

describe('往页面上拖一段文字', () => {
  let app: App
  let drop: ReturnType<typeof usePageDrop>
  let modal = false
  const dropText = vi.fn()

  beforeEach(() => {
    localStorage.clear()
    modal = false
    dropText.mockClear()
    document.body.innerHTML = `
      <p id="blank"></p>
      <div class="search-box-wrapper"><input id="search" /><button id="lens"></button></div>
      <input id="rename" />
      <div class="read-later" id="shelf"></div>`
    const pinia = createPinia()
    setActivePinia(pinia)
    app = createApp({
      setup() {
        drop = usePageDrop({
          isModalOpen: () => modal,
          isTextField: (el) => el instanceof HTMLInputElement,
          cleanLink: (url) => url,
          dropText,
        })
        return () => null
      },
    })
    app.use(pinia)
    app.mount(document.createElement('div'))
  })
  afterEach(() => app.unmount())

  const fire = (type: string, id: string, data: Record<string, string> = TEXT) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    const dataTransfer = {
      types: Object.keys(data),
      items: [],
      files: [],
      dropEffect: 'move',
      getData: (format: string) => data[format] ?? '',
    }
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
    document.getElementById(id)!.dispatchEvent(event)
    return { taken: event.defaultPrevented, effect: dataTransfer.dropEffect }
  }

  it('空白处、稍后读架上都接得住，交给搜索框，只拿一份', () => {
    for (const id of ['blank', 'shelf']) {
      fire('dragenter', id)
      expect(fire('dragover', id)).toEqual({ taken: true, effect: 'copy' })
      expect(drop.textOver.value).toBe(true)
      expect(drop.linkOver.value).toBe(false)
      expect(drop.linkDragging.value).toBe(false)
      expect(fire('drop', id).taken).toBe(true)
      expect(drop.textOver.value).toBe(false)
    }
    expect(dropText.mock.calls).toEqual([['渐进模糊'], ['渐进模糊']])
  })

  it('停在搜索框上照样亮着，由搜索框自己接，不会放两次', () => {
    for (const id of ['search', 'lens']) {
      fire('dragover', id)
      expect(drop.textOver.value).toBe(true)
      fire('drop', id)
    }
    expect(dropText).not.toHaveBeenCalled()
  })

  it('停在别的输入框上、开着对话框时照浏览器的来', () => {
    fire('dragover', 'blank')
    expect(fire('dragover', 'rename').taken).toBe(false)
    expect(drop.textOver.value).toBe(false)
    expect(fire('drop', 'rename').taken).toBe(false)

    modal = true
    expect(fire('dragover', 'blank').taken).toBe(false)
    expect(fire('drop', 'blank').taken).toBe(false)
    expect(drop.textOver.value).toBe(false)
    expect(dropText).not.toHaveBeenCalled()
  })

  it('这一页里自己选中的字拖起来不收，拖完以后别处来的照收', () => {
    fire('dragstart', 'search')
    expect(fire('dragover', 'blank').taken).toBe(false)
    expect(drop.textOver.value).toBe(false)
    expect(fire('drop', 'blank').taken).toBe(false)
    fire('dragend', 'search')
    expect(fire('dragover', 'blank').taken).toBe(true)
  })

  it('拖出窗口就收起提示', () => {
    fire('dragenter', 'blank')
    fire('dragover', 'blank')
    fire('dragleave', 'blank')
    expect(drop.textOver.value).toBe(false)
  })

  it('链接照旧加快捷方式，快捷方式自己的拖动不管', () => {
    fire('dragover', 'blank', LINK)
    expect(drop.linkOver.value).toBe(true)
    expect(drop.textOver.value).toBe(false)
    fire('drop', 'blank', LINK)
    expect(useShortcutsStore().shortcuts.map((s) => s.url)).toContain('https://example.com/a')

    expect(fire('dragover', 'blank', { ...TEXT, [SHORTCUT_DRAG_TYPE]: 'yt' }).taken).toBe(false)
    expect(dropText).not.toHaveBeenCalled()
  })
})
