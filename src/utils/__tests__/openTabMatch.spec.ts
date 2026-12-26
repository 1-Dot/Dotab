import { describe, expect, it } from 'vitest'
import { MAX_TAB_SEGMENTS, extraTabs, groupSamePages, isSamePage, openTabOfPage, openTabsOf, pickOpenTab, tabMatchesShortcut, tabSegmentWidth } from '../openTabMatch'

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

describe('正好是那一页', () => {
  const page = 'https://github.com/notifications'
  it('结尾的 /、www.、http 和 https、页内位置、跟踪参数、参数先后都不算', () => {
    for (const same of [page + '/', 'http://www.github.com/notifications', page + '#top', page + '?utm_source=x']) {
      expect(isSamePage(page, same), same).toBe(true)
    }
    expect(isSamePage('https://a.com/?b=1&a=2', 'https://a.com?a=2&b=1')).toBe(true)
  })

  it('路径、参数、端口、单页应用的路由不一样就不是', () => {
    for (const other of ['https://github.com/', page + '/beta', page + '?query=is:unread', 'https://gist.github.com/notifications']) {
      expect(isSamePage(page, other), other).toBe(false)
    }
    expect(isSamePage('http://localhost:5173/', 'http://localhost:3000/')).toBe(false)
    expect(isSamePage('https://message.bilibili.com/#/reply', 'https://message.bilibili.com/#/at')).toBe(false)
    expect(isSamePage('https://message.bilibili.com/#/reply', 'https://message.bilibili.com/#/reply/')).toBe(true)
    expect(isSamePage('chrome://settings', 'chrome://settings')).toBe(false)
  })

  it('开着好几个时，同一个窗口里的优先，再挑最近看过的', () => {
    const tabs = [
      { id: 1, windowId: 2, url: page, lastAccessed: 300 },
      { id: 2, windowId: 1, url: page, lastAccessed: 100 },
      { id: 3, windowId: 1, url: page, lastAccessed: 200 },
      { id: 4, windowId: 1, url: 'https://github.com/', lastAccessed: 999 },
    ]
    expect(openTabOfPage(page, tabs, 1)?.id).toBe(3)
    expect(openTabOfPage(page, tabs, 2)?.id).toBe(1)
    expect(openTabOfPage('https://github.com/issues', tabs, 1)).toBeNull()
  })
})

describe('同一页开了几个', () => {
  const at = (id: number, url: string, more: { pinned?: boolean; audible?: boolean } = {}) => ({ id, windowId: 1, url, lastAccessed: 0, ...more })
  const ids = (tabs: { id: number }[]) => tabs.map((t) => t.id)

  it('归到一组，先后照旧；不一样的页各是各的', () => {
    const groups = groupSamePages([
      at(1, 'https://a.com/x'),
      at(2, 'https://a.com/y'),
      at(3, 'https://www.a.com/x/#part'),
      at(4, 'https://a.com/x?p=2'),
      at(5, 'https://a.com/y?utm_source=z'),
    ])
    expect(groups.map(ids)).toEqual([[1, 3], [2, 5], [4]])
  })

  it('留排在最前的；有正在出声的留它；固定的都留着', () => {
    const page = 'https://a.com/x'
    expect(ids(extraTabs([at(1, page), at(2, page), at(3, page)]))).toEqual([2, 3])
    expect(ids(extraTabs([at(1, page), at(2, page, { audible: true }), at(3, page)]))).toEqual([1, 3])
    expect(ids(extraTabs([at(1, page), at(2, page, { pinned: true }), at(3, page, { audible: true })]))).toEqual([1, 3])
    expect(extraTabs([at(1, page, { pinned: true }), at(2, page, { pinned: true })])).toEqual([])
    expect(extraTabs([at(1, page)])).toEqual([])
    expect(extraTabs([])).toEqual([])
  })
})
