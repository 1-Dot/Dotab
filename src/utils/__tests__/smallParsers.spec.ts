import { describe, expect, it } from 'vitest'
import { findPlace, glance } from '../timezone'
import { findLinkInText, shortLink } from '../linkText'
import { renderGreeting, hasGreetingTokens, nextPeriodChange } from '../greeting'
import { findKeyword, keywordBySpace } from '../../data/keywords'
import { presetSubLinks, subLinksOf } from '../../data/subLinks'

describe('timezone', () => {
  it('finds places', () => {
    expect(findPlace('tokyo')?.zone).toBe('Asia/Tokyo')
    expect(findPlace('东京时间')?.zone).toBe('Asia/Tokyo')
    expect(findPlace('time in new york')?.zone).toBe('America/New_York')
    expect(findPlace('PST')?.zone).toBe('America/Los_Angeles')
    expect(findPlace('伦敦几点')?.zone).toBe('Europe/London')
    expect(findPlace('la')).toBeNull()
    expect(findPlace('la time')?.zone).toBe('America/Los_Angeles')
    expect(findPlace('tokyo ramen')).toBeNull()
  })

  it('describes the difference', () => {
    const g = glance(findPlace('tokyo')!, new Date('2026-12-12T15:30:00Z'), 'Asia/Shanghai')
    expect(g).toMatchObject({ time: '00:30', day: '明天', diff: '快 1 小时' })
    const ny = glance(findPlace('nyc time')!, new Date('2026-12-12T15:30:00Z'), 'Asia/Shanghai')
    expect(ny).toMatchObject({ time: '10:30', day: '', diff: '慢 13 小时' })
    const india = glance(findPlace('mumbai')!, new Date('2026-12-12T15:30:00Z'), 'Asia/Shanghai')
    expect(india.diff).toBe('慢 2 小时 30 分')
  })
})

describe('linkText', () => {
  it('pulls a link out of a sentence', () => {
    expect(findLinkInText('看看这个 https://x.com/a/status/1 很好笑')).toBe('https://x.com/a/status/1')
    expect(findLinkInText('see https://example.com/page.')).toBe('https://example.com/page')
    expect(findLinkInText('（链接：https://zh.wikipedia.org/wiki/Foo_(bar)）')).toBe('https://zh.wikipedia.org/wiki/Foo_(bar)')
    expect(findLinkInText('www.bilibili.com/video/BV1xx，快看')).toBe('https://www.bilibili.com/video/BV1xx')
    expect(findLinkInText('no link here')).toBeNull()
    expect(shortLink('https://www.example.com/')).toBe('example.com')
  })
})

describe('greeting', () => {
  it('renders tokens by time of day', () => {
    expect(renderGreeting('{greeting}，1Dot', new Date(2026, 0, 1, 7))).toBe('早上好，1Dot')
    expect(renderGreeting('{time}好', new Date(2026, 0, 1, 20))).toBe('晚上好')
    expect(renderGreeting('{hello}, 1Dot', new Date(2026, 0, 1, 15))).toBe('Good afternoon, 1Dot')
    expect(renderGreeting('{greeting}', new Date(2026, 0, 1, 2))).toBe('夜深了')
    expect(renderGreeting('Hello, User')).toBe('Hello, User')
    expect(hasGreetingTokens('Hello')).toBe(false)
    expect(nextPeriodChange(new Date(2026, 0, 1, 23, 30)).getHours()).toBe(0)
    expect(nextPeriodChange(new Date(2026, 0, 1, 10, 30)).getHours()).toBe(11)
  })
})

describe('keywords and sub links', () => {
  it('maps keywords to sites', () => {
    expect(findKeyword('yt')?.name).toBe('YouTube')
    expect(findKeyword('B')?.name).toBe('bilibili')
    expect(findKeyword('a')).toBeNull()
    // 常用单词只能按 Tab 进入
    expect(keywordBySpace('yt')).toBe(true)
    expect(keywordBySpace('so')).toBe(false)
    expect(keywordBySpace('Pin')).toBe(false)
  })

  it('offers presets only for the main site', () => {
    expect(presetSubLinks('https://github.com').map((l) => l.name)).toEqual(['通知', '拉取请求', '议题'])
    expect(presetSubLinks('https://github.com/1-Dot').map((l) => l.name)).toContain('星标')
    expect(presetSubLinks('https://gist.github.com')).toEqual([])
    expect(presetSubLinks('https://translate.google.com')).toEqual([])
    expect(subLinksOf({ url: 'https://www.youtube.com', subLinks: [] })).toEqual([])
  })
})

import { subLinkName } from '../../data/subLinks'

describe('subLinkName', () => {
  it('uses the last path segment', () => {
    expect(subLinkName('https://github.com/notifications')).toBe('Notifications')
    expect(subLinkName('https://www.reddit.com/r/popular/')).toBe('Popular')
    expect(subLinkName('https://example.com/my-page.html')).toBe('My page')
  })
  it('falls back to the host name', () => {
    expect(subLinkName('https://t.bilibili.com/')).toBe('T')
    expect(subLinkName('https://www.zhihu.com/')).toBe('Zhihu')
  })
})

import { clipboardLink } from '../linkText'

describe('clipboardLink', () => {
  it('accepts a bare link', () => {
    expect(clipboardLink(' https://github.com/1-Dot/Dotab \n')).toBe('https://github.com/1-Dot/Dotab')
    expect(clipboardLink('www.example.com/a')).toBe('https://www.example.com/a')
  })
  it('ignores text, other schemes and hostless values', () => {
    expect(clipboardLink('see https://example.com')).toBeNull()
    expect(clipboardLink('javascript:alert(1)')).toBeNull()
    expect(clipboardLink('http://intranet')).toBeNull()
    expect(clipboardLink('hello')).toBeNull()
  })
})

import { qrMatrix, qrPath } from '../qr'

describe('qr', () => {
  it('builds a square matrix with finder patterns', () => {
    const m = qrMatrix('https://github.com/1-Dot/Dotab')
    expect(m.length).toBeGreaterThanOrEqual(21)
    expect(m.every((row) => row.length === m.length)).toBe(true)
    // 左上角定位块：7×7 外圈是深色
    expect(m[0].slice(0, 7).every(Boolean)).toBe(true)
    expect(qrPath(m)).toMatch(/^M\d+ \d+h\d+v1h-\d+z/)
  })
  it('handles non-ASCII text', () => {
    expect(qrMatrix('https://zh.wikipedia.org/wiki/二维码').length).toBeGreaterThan(21)
  })
})
