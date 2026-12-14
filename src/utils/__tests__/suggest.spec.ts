import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { engineOfResultsUrl, isSearchResultsUrl, suggestUrl, SUGGEST_ORIGINS } from '../../data/searchEngines'
import { parseSuggestions, plainText } from '../suggest/engine'
import { buildRows, deviceRows, findAutofill, frecency, matchQuality, rankUrls, visitScore, type UrlCandidate } from '../suggest/rank'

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
      { kind: 'search', text: 'taylor swift songs' },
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

describe('rich suggestions', () => {
  it('reads entity details, tails, answers and skips calculator rows', () => {
    const data = [
      'weather sing',
      ['tom hanks', 'how to make the best fried rice at home', '1+1', 'weather singapore'],
      [],
      [],
      {
        'google:suggesttype': ['ENTITY', 'TAIL', 'CALCULATOR', 'QUERY'],
        'google:suggestdetail': [
          { a: 'American actor &amp; <b>filmmaker</b>', i: 'data:image/jpeg;base64,AAAA', dc: '#424242' },
          { mp: '… ', t: 'fried rice at home' },
          {},
          {
            ansb: '8',
            ansa: { l: [{ il: { t: [{ t: 'weather singapore', tt: 8 }] } }, { il: { t: [{ t: '31°C', tt: 13 }, { t: 'Partly cloudy' }], i: { d: '//ssl.gstatic.com/w.png' } } }] },
          },
        ],
      },
    ]
    expect(parseSuggestions(data, 'weather sing')).toEqual([
      { kind: 'search', text: 'tom hanks', detail: 'American actor & filmmaker', image: 'data:image/jpeg;base64,AAAA', color: '#424242' },
      { kind: 'search', text: 'how to make the best fried rice at home', shown: 'fried rice at home', prefix: '…' },
      { kind: 'search', text: 'weather singapore', detail: '31°C Partly cloudy', answer: true, image: 'https://ssl.gstatic.com/w.png' },
    ])
  })

  it('never uses scripts or plain-http images', () => {
    const data = ['x', ['x1', 'x2'], [], [], { 'google:suggestdetail': [{ i: 'http://a/x.png', dc: 'red;}' }, { i: 'javascript:alert(1)' }] }]
    expect(parseSuggestions(data, 'x')).toEqual([
      { kind: 'search', text: 'x1' },
      { kind: 'search', text: 'x2' },
    ])
    expect(plainText('a&#39;b &lt;c&gt;')).toBe("a'b <c>")
  })
})

describe('frecency', () => {
  const now = Date.UTC(2026, 11, 13)
  const day = 24 * 3600 * 1000
  const score = (visitCount: number, typedCount: number, ageDays: number, ...sources: UrlCandidate['source'][]) =>
    frecency({ visitCount, typedCount, lastVisit: now - ageDays * day, sources: new Set(sources) }, now)

  it('weighs typed visits far above clicked ones', () => {
    expect(score(3, 3, 1)).toBeGreaterThan(score(30, 0, 1))
  })

  it('lets old favourites fade without disappearing', () => {
    expect(score(20, 2, 1)).toBeGreaterThan(score(20, 2, 60))
    expect(score(20, 2, 365)).toBeGreaterThan(score(20, 2, 1) * 0.35)
  })

  it('does not let a huge visit count drown everything', () => {
    expect(score(5000, 0, 1)).toBeLessThan(score(20, 0, 1) * 3)
  })

  it('keeps an open tab in the list even when other pages are visited more', () => {
    const list: UrlCandidate[] = [
      ...['a', 'b', 'c', 'd', 'e'].map((x) => ({
        url: `https://github.com/${x}`,
        title: 'GitHub ' + x,
        source: 'history' as const,
        visitCount: 6,
        lastVisit: now - 3 * day,
      })),
      { url: 'https://github.com/1-Dot/Dotab/pulls', title: 'Pull requests', source: 'tab', tabId: 9, windowId: 1 },
    ]
    const rows = buildRows('git', rankUrls('git', list, now), [{ kind: 'search', text: 'github' }])
    expect(rows.some((r) => r.kind === 'url' && r.source === 'tab')).toBe(true)
  })

  it('marks a bookmarked open tab with both', () => {
    const list: UrlCandidate[] = [
      { url: 'https://vuejs.org/', title: 'Vue', source: 'bookmark' },
      { url: 'https://vuejs.org', title: 'Vue.js', source: 'tab', tabId: 1, windowId: 1 },
      { url: 'http://www.vuejs.org/', title: 'Vue.js', source: 'history', visitCount: 3 },
    ]
    const rows = rankUrls('vue', list, now)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ source: 'tab', bookmarked: true, inHistory: true, title: 'Vue' })
  })
})

describe('other devices (184)', () => {
  const list: UrlCandidate[] = [
    { url: 'https://a.com/1', title: 'A1', source: 'device', device: 'Pixel', lastVisit: 100 },
    { url: 'https://a.com/2', title: 'A2', source: 'device', device: 'Pixel', lastVisit: 100 },
    { url: 'https://b.com/', title: 'B', source: 'device', device: 'Laptop', lastVisit: 500 },
    { url: 'https://b.com', title: 'B again', source: 'device', device: 'Pixel', lastVisit: 100 },
  ]
  it('groups by device, newest device first, no repeats', () => {
    const rows = deviceRows(list)
    expect(rows.map((r) => [r.device, r.title])).toEqual([
      ['Laptop', 'B'],
      ['Pixel', 'A1'],
      ['Pixel', 'A2'],
    ])
  })
  it('skips pages already open here', () => {
    expect(deviceRows(list, { skip: new Set(['u:b.com']) }).map((r) => r.title)).toEqual(['A1', 'A2'])
  })
  it('labels typed matches with the device unless open here', () => {
    expect(rankUrls('a.com', list)[0].device).toBe('Pixel')
    const both = rankUrls('b.com', [...list, { url: 'https://b.com/', title: 'B', source: 'tab', tabId: 3, windowId: 1 }])
    expect(both[0].source).toBe('tab')
    expect(both[0].device).toBeUndefined()
  })
})

describe('first-letter autofill like the omnibox', () => {
  const now = Date.UTC(2026, 11, 14)
  const day = 86400e3
  it('completes a site you keep revisiting from one letter, even if you never opened its home page', () => {
    const list: UrlCandidate[] = [
      { url: 'https://www.bilibili.com/video/BV1', title: 'a', source: 'history', visitCount: 3, lastVisit: now - day },
      { url: 'https://www.bilibili.com/video/BV2', title: 'b', source: 'history', visitCount: 3, lastVisit: now - day },
      { url: 'https://baidu.com/', title: 'Baidu', source: 'history', visitCount: 2, lastVisit: now - 40 * day },
    ]
    expect(findAutofill('b', list, () => 0, now)).toEqual({ text: 'bilibili.com', url: 'https://www.bilibili.com/' })
  })
  it('a site you type beats one you only click into', () => {
    const list: UrlCandidate[] = [
      { url: 'https://github.com/', title: 'GitHub', source: 'history', visitCount: 6, typedCount: 4, lastVisit: now - day },
      { url: 'https://gitee.com/x', title: 'Gitee', source: 'history', visitCount: 30, lastVisit: now - day },
    ]
    expect(findAutofill('g', list, () => 0, now)?.text).toBe('github.com')
  })
  it('uses per-visit history when it has it', () => {
    const typed = visitScore([{ time: now - day, typed: true }, { time: now - 2 * day, typed: true }], 2, now)
    const clicked = visitScore([{ time: now - day, typed: false }, { time: now - 2 * day, typed: false }], 2, now)
    const old = visitScore([{ time: now - 200 * day, typed: true }], 1, now)
    expect(typed).toBeGreaterThan(clicked * 10)
    expect(old).toBeLessThan(typed / 5)
    const list: UrlCandidate[] = [
      { url: 'https://news.ycombinator.com/', title: 'HN', source: 'history', visitCount: 5, typedCount: 0, lastVisit: now, visitScore: typed * 3 },
      { url: 'https://netflix.com/', title: 'Netflix', source: 'history', visitCount: 9, typedCount: 1, lastVisit: now - 60 * day },
    ]
    expect(findAutofill('n', list, () => 0, now)?.text).toBe('news.ycombinator.com')
  })
  it('does not complete one-off visits', () => {
    const list: UrlCandidate[] = [{ url: 'https://zhihu.com/q/1', title: '', source: 'history', visitCount: 1, lastVisit: now }]
    expect(findAutofill('z', list, () => 0, now)).toBeNull()
  })
})
