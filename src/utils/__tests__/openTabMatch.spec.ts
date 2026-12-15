import { describe, expect, it } from 'vitest'
import { pickOpenTab, tabMatchesShortcut } from '../openTabMatch'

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
