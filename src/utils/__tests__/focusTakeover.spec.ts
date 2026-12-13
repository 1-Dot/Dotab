import { afterEach, describe, expect, it, vi } from 'vitest'

const tab = { id: 7, index: 3, windowId: 1, active: true, pinned: false, groupId: 5, url: 'chrome://newtab/' }

const mockChrome = (current = tab) => {
  const api = {
    runtime: { getURL: (path: string) => `chrome-extension://abc/${path}` },
    tabs: {
      getCurrent: vi.fn(async () => current),
      create: vi.fn(async () => ({ ...current, id: 8 })),
      remove: vi.fn(async () => undefined),
      group: vi.fn(async () => 5),
    },
  }
  ;(globalThis as { chrome?: unknown }).chrome = api
  return api
}

const page = globalThis as unknown as {
  location: { search: string }
  history: { replaceState(data: unknown, unused: string, url?: string): void }
}

const load = async () => {
  vi.resetModules()
  return import('../focusTakeover')
}

afterEach(() => {
  delete (globalThis as { chrome?: unknown }).chrome
  sessionStorage.clear()
  page.history.replaceState(null, '', '/')
})

describe('takeFocusFromOmnibox', () => {
  it('does nothing when the setting is off', async () => {
    const api = mockChrome()
    const { takeFocusFromOmnibox, focusRequested } = await load()
    expect(await takeFocusFromOmnibox(false)).toBe(false)
    expect(api.tabs.create).not.toHaveBeenCalled()
    expect(focusRequested()).toBe(false)
  })

  it('swaps the new tab for one that takes focus, in the same place and group', async () => {
    const api = mockChrome()
    const { takeFocusFromOmnibox } = await load()
    expect(await takeFocusFromOmnibox(true)).toBe(true)
    expect(api.tabs.create).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'chrome-extension://abc/index.html?focus', index: 3, windowId: 1, active: true }),
    )
    expect(api.tabs.group).toHaveBeenCalledWith({ groupId: 5, tabIds: 8 })
    expect(api.tabs.remove).toHaveBeenCalledWith(7)
  })

  it('leaves background tabs and other pages alone', async () => {
    const api = mockChrome({ ...tab, active: false })
    const { takeFocusFromOmnibox } = await load()
    expect(await takeFocusFromOmnibox(true)).toBe(false)
    mockChrome({ ...tab, url: 'chrome-extension://abc/index.html' })
    expect(await takeFocusFromOmnibox(true)).toBe(false)
    expect(api.tabs.create).not.toHaveBeenCalled()
  })

  it('focuses on the swapped page, cleans the address and does not swap again on reload', async () => {
    const api = mockChrome()
    page.history.replaceState(null, '', '/index.html?focus')
    const first = await load()
    expect(await first.takeFocusFromOmnibox(true)).toBe(false)
    expect(first.focusRequested()).toBe(true)
    expect(page.location.search).toBe('')
    const reload = await load()
    expect(await reload.takeFocusFromOmnibox(true)).toBe(false)
    expect(reload.focusRequested()).toBe(false)
    expect(api.tabs.create).not.toHaveBeenCalled()
  })
})
