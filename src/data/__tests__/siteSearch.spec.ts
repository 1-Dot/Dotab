import { describe, expect, it } from 'vitest'
import { findSiteSearchPattern, matchDomain } from '../siteSearch'

const nameFor = (url: string) => findSiteSearchPattern(url)?.name ?? null

describe('findSiteSearchPattern', () => {
  it('matches a domain and its subdomains', () => {
    expect(nameFor('https://www.google.com')).toBe('Google')
    expect(nameFor('https://github.com/1-Dot/Dotab')).toBe('GitHub')
    expect(nameFor('https://zh.wikipedia.org/wiki/Vue')).toBe('Wikipedia')
  })

  it('does not match other domains that merely contain the pattern', () => {
    expect(nameFor('https://www.linux.com')).toBeNull()
    expect(nameFor('https://www.dropbox.com')).toBeNull()
    expect(nameFor('https://notgoogle.com')).toBeNull()
    expect(nameFor('https://google.com.evil.example')).toBeNull()
  })

  it('prefers the longest matching pattern', () => {
    expect(nameFor('https://translate.google.com')).toBe('Google Translate')
    expect(nameFor('https://music.youtube.com')).toBe('YouTube Music')
    expect(nameFor('https://tieba.baidu.com')).toBe('贴吧')
    expect(nameFor('https://map.baidu.com')).toBe('百度地图')
    expect(nameFor('https://www.baidu.com')).toBe('百度')
    expect(nameFor('https://news.ycombinator.com')).toBe('Hacker News')
  })

  it('matches Google sub-sites on any country domain', () => {
    expect(nameFor('https://translate.google.co.jp')).toBe('Google Translate')
    expect(nameFor('https://scholar.google.com.hk')).toBe('Google Scholar')
    expect(nameFor('https://translate.google.evil.example')).toBeNull()
  })

  it('maps twitter.com and x.com to X', () => {
    expect(nameFor('https://twitter.com/home')).toBe('X')
    expect(nameFor('https://x.com')).toBe('X')
  })

  it('returns null for invalid URLs', () => {
    expect(nameFor('not a url')).toBeNull()
  })
})

describe('matchDomain', () => {
  it('ignores case and a trailing dot', () => {
    expect(matchDomain('WWW.GitHub.com.', 'github.com')).toBe('github.com'.length)
  })
})
