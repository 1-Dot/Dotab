import { describe, expect, it } from 'vitest'
import { MAX_TAB_SEGMENTS, openTabsOf, pickOpenTab, tabMatchesShortcut, tabSegmentWidth } from '../openTabMatch'

describe('tabMatchesShortcut', () => {
  it('matches any page of a site when the shortcut is the home page', () => {
    expect(tabMatchesShortcut('https://www.youtube.com/', 'https://www.youtube.com/watch?v=1')).toBe(true)
    expect(tabMatchesShortcut('https://youtube.com', 'http://www.youtube.com/')).toBe(true)
    expect(tabMatchesShortcut('https://www.youtube.com/', 'https://music.youtube.com/')).toBe(false)
  })

  it('needs the same path or below it when the shortcut has a path', () => {
    const s = 'https://github.com/1-Dot/Dotab/'
    expect(tabMatchesShortcut(s, 'https://github.com/1-Dot/Dotab')).toBe(true)
    expect(tabMatchesShortcut(s, 'https://github.com/1-Dot/Dotab/issues/3')).toBe(true)
    expect(tabMatchesShortcut(s, 'https://github.com/1-Dot/Dotab2')).toBe(false)
    expect(tabMatchesShortcut(s, 'https://github.com/')).toBe(false)
  })

  it('ignores non-web urls', () => {
    expect(tabMatchesShortcut('https://a.com', 'chrome://newtab/')).toBe(false)
    expect(tabMatchesShortcut('not a url', 'https://a.com')).toBe(false)
  })
})

describe('pickOpenTab', () => {
  const tabs = [
    { id: 1, windowId: 2, url: 'https://a.com/x', lastAccessed: 300 },
    { id: 2, windowId: 1, url: 'https://a.com/y', lastAccessed: 100 },
    { id: 3, windowId: 1, url: 'https://a.com/z', lastAccessed: 200 },
    { id: 4, windowId: 1, url: 'https://b.com/', lastAccessed: 999 },
  ]
  it('prefers the own window, then the most recently used tab', () => {
    expect(pickOpenTab('https://a.com', tabs, 1)?.id).toBe(3)
    expect(pickOpenTab('https://a.com', tabs, 5)?.id).toBe(1)
    expect(pickOpenTab('https://c.com', tabs, 1)).toBeNull()
  })
})

describe('openTabsOf', () => {
  const tabs = [
    { id: 1, windowId: 2, url: 'https://a.com/x', lastAccessed: 300 },
    { id: 2, windowId: 1, url: 'https://a.com/y', lastAccessed: 100 },
    { id: 3, windowId: 1, url: 'https://a.com/z', lastAccessed: 200 },
    { id: 4, windowId: 1, url: 'https://b.com/', lastAccessed: 999 },
  ]
  it('lists every open page of the site, the one a click goes to first', () => {
    expect(openTabsOf('https://a.com', tabs, 1).map((t) => t.id)).toEqual([3, 2, 1])
    expect(openTabsOf('https://a.com', tabs, 1)[0]).toBe(pickOpenTab('https://a.com', tabs, 1))
    expect(openTabsOf('https://c.com', tabs, 1)).toEqual([])
    // 不改动传进来的列表
    expect(tabs.map((t) => t.id)).toEqual([1, 2, 3, 4])
  })
})

describe('tabSegmentWidth', () => {
  it('keeps one tab exactly as before and the whole bar on whole pixels', () => {
    const total = (n: number) => Math.min(n, MAX_TAB_SEGMENTS) * tabSegmentWidth(n) + (Math.min(n, MAX_TAB_SEGMENTS) - 1) * 2
    expect(total(1)).toBe(8)
    expect([1, 2, 3, 4, 5].map(total)).toEqual([8, 14, 16, 22, 28])
    expect(total(12)).toBe(28)
    for (const n of [1, 2, 3, 4, 5]) expect(total(n) % 2).toBe(0)
  })
})
