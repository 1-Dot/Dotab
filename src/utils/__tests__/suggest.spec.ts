import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { engineOfResultsUrl, isSearchResultsUrl, suggestUrl, SUGGEST_ORIGINS } from '../../data/searchEngines'
import { parseSuggestions } from '../suggest/engine'
import { buildRows, findAutofill, matchQuality, rankUrls, type UrlCandidate } from '../suggest/rank'

describe('search results pages', () => {
  it('recognises the engines', () => {
    expect(engineOfResultsUrl('https://www.google.com/search?q=vue&oq=vue')).toBe('google')
    expect(engineOfResultsUrl('https://www.google.co.jp/search?q=vue')).toBe('google')
    expect(engineOfResultsUrl('https://cn.bing.com/search?q=vue')).toBe('bing')
    expect(engineOfResultsUrl('https://www.baidu.com/s?wd=天气')).toBe('baidu')
    expect(engineOfResultsUrl('https://duckduckgo.com/?q=vue&ia=web')).toBe('duckduckgo')
    expect(engineOfResultsUrl('https://search.yahoo.com/search?p=vue')).toBe('yahoo')
    expect(engineOfResultsUrl('https://yandex.ru/search/?text=vue')).toBe('yandex')
    // 不是结果页
    expect(engineOfResultsUrl('https://www.google.com/maps/place/x')).toBeNull()
    expect(engineOfResultsUrl('https://mail.google.com/mail/u/0/')).toBeNull()
    expect(engineOfResultsUrl('https://www.bing.com/search')).toBeNull()
  })

  it('hides searches on sites too, keeps normal pages', () => {
    expect(isSearchResultsUrl('https://www.youtube.com/results?search_query=lofi')).toBe(true)
    expect(isSearchResultsUrl('https://search.bilibili.com/all?keyword=初音')).toBe(true)
    expect(isSearchResultsUrl('https://github.com/search?q=dotab&type=repositories')).toBe(true)
    expect(isSearchResultsUrl('https://example.com/?s=hello')).toBe(true)
    expect(isSearchResultsUrl('https://shop.example.com/search?query=shoes')).toBe(true)
    expect(isSearchResultsUrl('https://github.com/1-Dot/Dotab')).toBe(false)
    expect(isSearchResultsUrl('https://www.youtube.com/watch?v=abc')).toBe(false)
    expect(isSearchResultsUrl('https://www.google.com/maps')).toBe(false)
    expect(isSearchResultsUrl('https://example.com/web?page=2')).toBe(false)
  })

  it('fills in suggest urls and falls back to Google', () => {
    expect(suggestUrl('bing', 'a b', 'zh-CN').url).toBe('https://www.bing.com/osjson.aspx?query=a%20b&language=zh-CN')
    expect(suggestUrl('sogou', 'x', 'en').engine).toBe('google')
  })

  it('has host permissions for every suggest endpoint', () => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/manifest.json'), 'utf8'))
    for (const origin of SUGGEST_ORIGINS) expect(manifest.host_permissions).toContain(origin)
    expect(manifest.permissions).toEqual(expect.arrayContaining(['history', 'bookmarks', 'tabs']))
  })
})

describe('engine suggestions', () => {
  it('reads Google results with types and details, drops personal ones', () => {
    const data = [
      'taylor sw',
      ['taylor swift', 'taylor swift songs', 'https://www.taylorswift.com/', 'taylor sw my old search', 'taylor sw'],
      ['', '', 'Taylor Swift | Official Site', '', ''],
      [],
      {
        'google:suggesttype': ['ENTITY', 'QUERY', 'NAVIGATION', 'PERSONALIZED_QUERY', 'QUERY'],
        'google:suggestdetail': [{ a: 'American singer-songwriter', i: 'https://encrypted-tbn0.gstatic.com/x' }, {}, {}, {}, {}],
      },
    ]
    expect(parseSuggestions(data, 'taylor sw')).toEqual([
      { kind: 'search', text: 'taylor swift', detail: 'American singer-songwriter', image: 'https://encrypted-tbn0.gstatic.com/x' },
      { kind: 'search', text: 'taylor swift songs', detail: undefined, image: undefined },
      { kind: 'url', text: 'https://www.taylorswift.com/', title: 'Taylor Swift | Official Site' },
    ])
  })

  it('reads OpenSearch lists and ignores junk', () => {
    expect(parseSuggestions(['天气', ['天气预报', '天气预报', '天气']], '天气').map((s) => s.text)).toEqual(['天气预报'])
    expect(parseSuggestions(['a', [['abc', 0], ['abd']]], 'a').map((s) => s.text)).toEqual(['abc', 'abd'])
    expect(parseSuggestions({ nope: 1 }, 'a')).toEqual([])
    expect(parseSuggestions(null, 'a')).toEqual([])
  })
})

const now = Date.UTC(2026, 11, 13)
const day = 24 * 3600 * 1000

describe('ranking', () => {
  it('matches like the address bar', () => {
    expect(matchQuality('git', 'https://github.com/', 'GitHub')).toBe(100)
    expect(matchQuality('github.com/1', 'https://github.com/1-Dot', '')).toBe(90)
    expect(matchQuality('dotab dot', 'https://github.com/1-Dot/Dotab', '1-Dot/Dotab')).toBe(60)
    expect(matchQuality('tab', 'https://github.com/1-Dot/Dotab', '1-Dot/Dotab')).toBe(30)
    expect(matchQuality('ub', 'https://github.com/', 'GitHub')).toBe(0) // 两个字母的词中间不算
    expect(matchQuality('设置', 'https://example.com/', '账号设置')).toBeGreaterThan(0)
    expect(matchQuality('vue react', 'https://vuejs.org/', 'Vue.js')).toBe(0)
  })

  it('merges the same page from several sources', () => {
    const list: UrlCandidate[] = [
      { url: 'https://github.com/', title: 'GitHub', source: 'history', visitCount: 40, typedCount: 3, lastVisit: now - day / 2 },
      { url: 'http://www.github.com', title: '', source: 'bookmark' },
      { url: 'https://github.com/', title: 'GitHub', source: 'tab', tabId: 3, windowId: 1 },
      { url: 'https://gitee.com/', title: 'Gitee', source: 'history', visitCount: 1, lastVisit: now - 90 * day },
    ]
    const rows = rankUrls('git', list, now)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ source: 'tab', tabId: 3, inHistory: true })
    expect(rows[0].score).toBeGreaterThan(rows[1].score)
  })

  it('autofills hosts you typed or visit often, never one visit', () => {
    const list: UrlCandidate[] = [
      { url: 'https://github.com/1-Dot/Dotab', title: '', source: 'history', visitCount: 2, typedCount: 1 },
      { url: 'https://gitee.com/', title: '', source: 'history', visitCount: 1 },
    ]
    expect(findAutofill('gi', list)).toEqual({ text: 'github.com', url: 'https://github.com/' })
    expect(findAutofill('gite', list)).toBeNull()
    expect(findAutofill('github.com/1', list)).toEqual({ text: 'github.com/1-Dot/Dotab', url: 'https://github.com/1-Dot/Dotab' })
    expect(findAutofill('git hub', list)).toBeNull()
    expect(findAutofill('github.com', list)).toBeNull() // 已经打全了
  })

  it('puts sure pages first, then suggestions, then the rest', () => {
    const urls = rankUrls(
      'git',
      [
        { url: 'https://github.com/', title: 'GitHub', source: 'history', visitCount: 50, typedCount: 4, lastVisit: now },
        { url: 'https://git-scm.com/docs', title: 'Git docs', source: 'history', visitCount: 1, lastVisit: now - 60 * day },
      ],
      now,
    )
    const rows = buildRows('git', urls, [
      { kind: 'search', text: 'git' },
      { kind: 'search', text: 'github' },
      { kind: 'search', text: 'gitlab' },
    ])
    expect(rows.map((r) => r.key)).toEqual(['u:github.com', 's:github', 's:gitlab', 'u:git-scm.com/docs'])
  })
})
