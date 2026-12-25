// 样张页整个跑一遍：真的组件、示例数据。
// 这里只看“每一格都拍到了”和“没碰到用户的数据”，好不好看要在浏览器里看。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CATALOG } from '../catalog'

vi.setConfig({ testTimeout: 60_000 })

// jsdom 没有的：对话框、浮层、动画、观察器
const fillIn = () => {
  const toggle = (el: HTMLElement, open: boolean) => {
    const event = new Event('toggle')
    Object.assign(event, { newState: open ? 'open' : 'closed' })
    setTimeout(() => el.dispatchEvent(event))
  }
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true
    },
    close(this: HTMLDialogElement) {
      this.open = false
    },
  })
  Object.assign(HTMLElement.prototype, {
    showPopover(this: HTMLElement) {
      toggle(this, true)
    },
    hidePopover(this: HTMLElement) {
      toggle(this, false)
    },
  })
  Object.assign(Element.prototype, { scrollIntoView() {}, scrollTo() {} })
  const matches = Element.prototype.matches
  Object.assign(Element.prototype, {
    matches(this: Element, selector: string) {
      return selector === ':popover-open' ? false : matches.call(this, selector)
    },
  })
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal('PointerEvent', class extends MouseEvent {})
  URL.createObjectURL = () => 'blob:sample'
  URL.revokeObjectURL = () => {}
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Object.assign(CSSStyleSheet.prototype, {
    replaceSync(this: { rules?: CSSRuleList }, css: string) {
      const style = document.createElement('style')
      style.textContent = css
      document.head.append(style)
      Object.defineProperty(this, 'cssRules', { value: style.sheet!.cssRules })
      style.remove()
    },
  })
}

// 用户自己的扩展接口和 localStorage：碰一下就记下来
const userData = () => {
  const touched: string[] = []
  const spy = (path: string): unknown =>
    new Proxy(() => undefined, {
      get: (_, key) => (typeof key === 'string' ? spy(`${path}.${key}`) : undefined),
      apply: () => {
        touched.push(path)
        return Promise.resolve({})
      },
    })
  vi.stubGlobal('chrome', spy('chrome'))
  vi.stubGlobal('fetch', (url: string) => {
    touched.push(`fetch ${url}`)
    return Promise.reject(new Error('no'))
  })
  localStorage.setItem('dotab-settings', '{"greetingMessage":"我自己的"}')
  return { touched, storage: localStorage, chrome: globalThis.chrome }
}

describe('控件样张页', () => {
  let mine: ReturnType<typeof userData>

  beforeEach(() => {
    fillIn()
    mine = userData()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('每一格都拍到了，也没碰到用户的数据', async () => {
    const { enterSandbox } = await import('../sandbox')
    const { sampleStorage } = await import('../samples')
    expect(enterSandbox(sampleStorage('dark', 'ice'))).toEqual([])
    const { buildSheet } = await import('../sheet')
    const { page, problems } = await buildSheet({ theme: 'dark', accent: 'ice', auto: null })

    expect(problems).toEqual([])
    const drawn = Array.from(page.querySelectorAll<HTMLElement>('.sheet-row'))
    expect(drawn.map((row) => row.dataset.row)).toEqual(CATALOG.flatMap((s) => s.rows.map((r) => r.id)))
    for (const row of drawn) {
      expect(row.querySelectorAll('.sheet-cell').length, row.dataset.row).toBeGreaterThan(0)
      expect(row.querySelector('.sheet-missing'), row.dataset.row).toBeNull()
    }

    expect(mine.touched).toEqual([])
    expect(mine.storage.length).toBe(1)
    expect(mine.storage.getItem('dotab-settings')).toContain('我自己的')
  })
})
