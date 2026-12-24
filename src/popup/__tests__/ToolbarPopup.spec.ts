import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import ToolbarPopup from '../ToolbarPopup.vue'

const flush = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

let store: Record<string, unknown>
let tab: { url: string; title: string }
let app: App | null = null
let root: HTMLElement

const mount = async () => {
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(ToolbarPopup)
  app.mount(root)
  await flush()
}

beforeEach(() => {
  store = {}
  tab = { url: 'https://github.com/1-Dot/Dotab', title: 'GitHub - 1-Dot/Dotab: A minimalist new tab page' }
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
        set: async (obj: Record<string, unknown>) => void Object.assign(store, obj),
      },
    },
    tabs: { query: async () => [tab] },
    runtime: { id: 'test', getURL: (p: string) => `chrome-extension://test${p}` },
  })
  vi.spyOn(window, 'close').mockImplementation(() => {})
})

afterEach(() => {
  app?.unmount()
  root?.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const labels = () => Array.from(root.querySelectorAll('button')).map((b) => b.textContent?.trim())

describe('工具栏小菜单', () => {
  it('网站在 Micatab 里：可以加成子页面，加上后子页面从预设往后排', async () => {
    store['dotab-shortcuts'] = [{ id: 'gh', name: 'GitHub', url: 'https://github.com', extra: 1 }]
    await mount()
    expect(root.querySelector('.head-name')?.textContent).toBe('GitHub')
    expect(labels()).toEqual(['加成子页面', '放进稍后读'])
    root.querySelector('button')!.click()
    await flush()
    const saved = (store['dotab-shortcuts'] as { subLinks: { name: string; url: string }[]; extra: number }[])[0]
    expect(saved.extra).toBe(1)
    expect(saved.subLinks.map((l) => l.name)).toEqual(['通知', '拉取请求', '议题', '1-Dot/Dotab'])
    expect(saved.subLinks.at(-1)!.url).toBe('https://github.com/1-Dot/Dotab')
    expect(labels()[0]).toBe('已加成子页面')
  })

  it('已经是子页面、已在稍后读时两项都是灰的', async () => {
    tab = { url: 'https://github.com/notifications', title: 'Notifications · GitHub' }
    store['dotab-shortcuts'] = [{ id: 'gh', name: 'GitHub', url: 'https://github.com' }]
    store['dotab-read-later'] = [{ id: 'a', url: 'https://github.com/notifications', title: 'n', addedAt: 1 }]
    await mount()
    expect(labels()).toEqual(['已是子页面', '已在稍后读'])
    expect(Array.from(root.querySelectorAll('button')).every((b) => b.disabled)).toBe(true)
  })

  it('两个快捷方式都对得上时各给一项', async () => {
    tab = { url: 'https://github.com/1-Dot/Dotab/issues', title: 'Issues · 1-Dot/Dotab' }
    store['dotab-shortcuts'] = [
      { id: 'gh', name: 'GitHub', url: 'https://github.com' },
      { id: 'repo', name: 'Dotab 仓库', url: 'https://github.com/1-Dot/Dotab' },
    ]
    await mount()
    expect(labels()).toEqual(['加成“Dotab 仓库”的子页面', '加成“GitHub”的子页面', '放进稍后读'])
  })

  it('放进稍后读', async () => {
    store['dotab-shortcuts'] = [{ id: 'gh', name: 'GitHub', url: 'https://github.com' }]
    await mount()
    ;Array.from(root.querySelectorAll('button'))[1].click()
    await flush()
    expect((store['dotab-read-later'] as { url: string }[])[0].url).toBe('https://github.com/1-Dot/Dotab')
    expect(labels()[1]).toBe('已放进稍后读')
  })

  it('网站不在 Micatab 里就直接关掉', async () => {
    store['dotab-shortcuts'] = [{ id: 'bili', name: 'B站', url: 'https://www.bilibili.com' }]
    await mount()
    expect(window.close).toHaveBeenCalled()
    expect(root.querySelector('button')).toBeNull()
  })
})
