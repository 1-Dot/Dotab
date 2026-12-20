import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { loadSettings, parseSettings, STORAGE_KEY as SETTINGS_KEY, useSettingsStore } from '../settings'
import { loadShortcuts, moveItem, STORAGE_KEY as SHORTCUTS_KEY, useShortcutsStore } from '../shortcuts'
import { useToastStore } from '../toast'

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  setActivePinia(createPinia())
})

const quotaExceeded = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })

describe('loading saved settings', () => {
  it('uses defaults when nothing is saved', () => {
    expect(loadSettings()).toEqual({
      greetingMessage: 'Hello, User',
      avatarUrl: '/images/avatar.png',
      backgroundLight: { type: 'default', value: '' },
      backgroundDark: { type: 'default', value: '' },
      backgroundOverlay: true,
      overlayAdaptive: true,
      overlayStrength: 100,
      overlayBlur: 64,
      wallpaperEntrance: true,
      wallpaperCredit: true,
      wallpaperFavoritesOnly: false,
      themeMode: 'system',
      accent: 'default',
      entranceAnimation: true,
      openAnimation: 'off',
      placeholderFade: true,
      focusSearchOnOpen: false,
      switchToOpenTab: true,
      suggest: { engine: true, source: 'auto', tabs: true, devices: true, bookmarks: true, history: true, autofill: true, learnPicks: true, stripTracking: true },
    })
  })

  it('keeps valid suggestion switches and drops unknown engines', () => {
    const s = parseSettings({ suggest: { history: false, source: 'altavista', tabs: 'yes' } })
    expect(s.suggest).toEqual({ engine: true, source: 'auto', tabs: true, devices: true, bookmarks: true, history: false, autofill: true, learnPicks: true, stripTracking: true })
    expect(parseSettings({ suggest: { source: 'bing' } }).suggest.source).toBe('bing')
  })

  it('drops unknown theme modes and accents', () => {
    const s = parseSettings({ themeMode: 'sepia', accent: 'neon' })
    expect(s.themeMode).toBe('system')
    expect(s.accent).toBe('default')
    expect(parseSettings({ themeMode: 'dark', accent: 'teal' })).toMatchObject({ themeMode: 'dark', accent: 'teal' })
  })

  it('keeps valid fields from older saves and fills in missing ones', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ greetingMessage: 'Hi', avatarUrl: 'data:x' }))
    const s = loadSettings()
    expect(s.greetingMessage).toBe('Hi')
    expect(s.avatarUrl).toBe('data:x')
    expect(s.backgroundLight).toEqual({ type: 'default', value: '' })
  })

  it('drops invalid backgrounds and survives corrupt JSON', () => {
    expect(parseSettings({ backgroundDark: { type: 'video', value: 'x' } }).backgroundDark).toEqual({
      type: 'default',
      value: '',
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem(SETTINGS_KEY, '{not json')
    expect(loadSettings().greetingMessage).toBe('Hello, User')
  })
})

describe('loading saved shortcuts', () => {
  it('keeps well-formed shortcuts and skips broken entries', () => {
    localStorage.setItem(
      SHORTCUTS_KEY,
      JSON.stringify([{ id: 'a', name: 'A', url: 'https://a.com' }, null, { id: 1 }]),
    )
    expect(loadShortcuts()).toEqual([{ id: 'a', name: 'A', url: 'https://a.com' }])
  })

  it('treats corrupt data as an empty list', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem(SHORTCUTS_KEY, '[oops')
    expect(loadShortcuts()).toEqual([])
  })
})

describe('when storage is full', () => {
  it('keeps the previous settings and tells the user', async () => {
    const settings = useSettingsStore()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    quotaExceeded()
    expect(await settings.applySettings({ greetingMessage: 'New' })).toBe(false)
    expect(settings.greetingMessage).toBe('Hello, User')
    expect(useToastStore().current?.message).toContain('设置没能保存')
  })

  it('keeps the previous shortcuts and tells the user', async () => {
    const shortcuts = useShortcutsStore()
    await shortcuts.addShortcut({ name: 'A', url: 'https://a.com' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    quotaExceeded()
    expect(await shortcuts.addShortcut({ name: 'B', url: 'https://b.com', customFavicon: 'data:big' })).toBe(false)
    expect(shortcuts.shortcuts.map((s) => s.name)).toEqual(['A'])
    expect(useToastStore().current?.message).toContain('快捷方式没能保存')
  })
})

describe('shortcuts store', () => {
  it('restores a deleted shortcut at its old position', async () => {
    const store = useShortcutsStore()
    for (const name of ['A', 'B', 'C']) await store.addShortcut({ name, url: `https://${name}.com` })
    const removed = store.deleteShortcut(store.shortcuts[1].id)
    expect(store.shortcuts.map((s) => s.name)).toEqual(['A', 'C'])
    await store.restoreShortcut(removed!.shortcut, removed!.index)
    expect(store.shortcuts.map((s) => s.name)).toEqual(['A', 'B', 'C'])
    expect(JSON.parse(localStorage.getItem(SHORTCUTS_KEY)!).map((s: { name: string }) => s.name)).toEqual([
      'A',
      'B',
      'C',
    ])
  })

  it('reorders by id and saves the new order', async () => {
    const store = useShortcutsStore()
    await store.addShortcuts(['A', 'B', 'C'].map((name) => ({ name, url: `https://${name}.com` })))
    const [a, b, c] = store.shortcuts.map((s) => s.id)
    await store.reorderShortcuts([c, a, b])
    expect(store.shortcuts.map((s) => s.name)).toEqual(['C', 'A', 'B'])
    expect(JSON.parse(localStorage.getItem(SHORTCUTS_KEY)!)[0].name).toBe('C')
  })
})

describe('moveItem', () => {
  it('moves an item forwards and backwards', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('ignores out-of-range indexes', () => {
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b'])
  })
})
