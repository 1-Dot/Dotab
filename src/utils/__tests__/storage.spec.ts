import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initStorage, onExternalChange, readJson, resetStorageForTests, writeJson } from '../storage'

type Listener = (changes: Record<string, { newValue?: unknown }>, area: string) => void

// 一个最小的 chrome.storage.local 替身
function fakeChrome(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial }
  const listeners: Listener[] = []
  const local = {
    get: vi.fn(async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]))),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(data, items)
    }),
  }
  const api = { storage: { local, onChanged: { addListener: (l: Listener) => listeners.push(l) } } }
  ;(globalThis as { chrome?: unknown }).chrome = api
  return { data, local, emit: (key: string, value: unknown) => listeners.forEach((l) => l({ [key]: { newValue: value } }, 'local')) }
}

beforeEach(() => {
  localStorage.clear()
  resetStorageForTests()
})

afterEach(() => {
  delete (globalThis as { chrome?: unknown }).chrome
  resetStorageForTests()
})

describe('chrome.storage backend', () => {
  it('moves old localStorage data over once and removes the old copy', async () => {
    localStorage.setItem('k', JSON.stringify([1, 2]))
    const chrome = fakeChrome()
    await initStorage(['k'])
    expect(readJson('k')).toEqual([1, 2])
    expect(chrome.data.k).toEqual([1, 2])
    expect(localStorage.getItem('k')).toBeNull()
  })

  it('prefers what is already in chrome.storage', async () => {
    localStorage.setItem('k', JSON.stringify('old'))
    fakeChrome({ k: 'new' })
    await initStorage(['k'])
    expect(readJson('k')).toBe('new')
  })

  it('writes to chrome.storage and reports failures', async () => {
    const chrome = fakeChrome()
    await initStorage(['k'])
    expect(await writeJson('k', { a: 1 })).toBe(true)
    expect(chrome.data.k).toEqual({ a: 1 })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    chrome.local.set.mockRejectedValueOnce(new Error('quota'))
    expect(await writeJson('k', { a: 2 })).toBe(false)
    expect(readJson('k')).toEqual({ a: 1 })
  })

  it('hands back copies so callers cannot change the cache', async () => {
    fakeChrome({ k: { a: 1 } })
    await initStorage(['k'])
    ;(readJson('k') as { a: number }).a = 9
    expect(readJson('k')).toEqual({ a: 1 })
  })

  it('tells listeners about changes made in other tabs, but not repeats', async () => {
    const chrome = fakeChrome({ k: 1 })
    await initStorage(['k'])
    const seen: unknown[] = []
    onExternalChange((key, value) => seen.push([key, value]))
    chrome.emit('k', 1)
    chrome.emit('k', 2)
    chrome.emit('other', 3)
    expect(seen).toEqual([['k', 2]])
    expect(readJson('k')).toBe(2)
  })
})

describe('localStorage fallback', () => {
  it('reads and writes JSON', async () => {
    expect(await writeJson('k', { a: 1 })).toBe(true)
    expect(readJson('k')).toEqual({ a: 1 })
  })
})
