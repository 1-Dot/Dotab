import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SITE_SEARCH_PATTERNS } from '../../data/siteSearch'
import {
  BILI_SUGGEST_ORIGIN,
  fetchSiteSuggestions,
  parseBilibili,
  parseNpm,
  siteSuggestSource,
  siteSuggestUrl,
} from '../suggest/site'

const template = (name: string) => SITE_SEARCH_PATTERNS.find((p) => p.name === name)!.urlTemplate

describe('site suggestion sources', () => {
  it('picks the site’s own suggestions for the built-in tags', () => {
    expect(siteSuggestSource(template('bilibili'))).toEqual({ kind: 'bilibili', name: 'bilibili', origins: [BILI_SUGGEST_ORIGIN] })
    expect(siteSuggestSource(template('YouTube'))).toEqual({ kind: 'engine', engine: 'google', dataset: 'yt' })
    expect(siteSuggestSource(template('YouTube Music'))).toEqual({ kind: 'engine', engine: 'google', dataset: 'yt' })
    expect(siteSuggestSource(template('Wikipedia'))).toEqual({ kind: 'wikipedia', host: 'en.wikipedia.org' })
    expect(siteSuggestSource(template('npm'))).toEqual({ kind: 'npm' })
    expect(siteSuggestSource(template('Google'))).toEqual({ kind: 'engine', engine: 'google' })
    expect(siteSuggestSource(template('Bing'))).toEqual({ kind: 'engine', engine: 'bing' })
    expect(siteSuggestSource(template('百度'))).toEqual({ kind: 'engine', engine: 'baidu' })
    expect(siteSuggestSource(template('DuckDuckGo'))).toEqual({ kind: 'engine', engine: 'duckduckgo' })
    expect(siteSuggestSource(template('Yahoo'))).toEqual({ kind: 'engine', engine: 'yahoo' })
    expect(siteSuggestSource(template('Yandex'))).toEqual({ kind: 'engine', engine: 'yandex' })
  })

  it('falls back to the default engine elsewhere', () => {
    expect(siteSuggestSource(template('GitHub'))).toBeNull()
    expect(siteSuggestSource(template('搜狗'))).toBeNull() // 没有联想接口
    expect(siteSuggestSource(template('Google Maps'))).toBeNull()
    expect(siteSuggestSource(template('Amazon'))).toBeNull()
    expect(siteSuggestSource('')).toBeNull()
    expect(siteSuggestSource('not a url')).toBeNull()
  })

  it('follows the language edition of Wikipedia and other bilibili pages', () => {
    expect(siteSuggestSource('https://zh.wikipedia.org/w/index.php?search={query}')).toEqual({ kind: 'wikipedia', host: 'zh.wikipedia.org' })
    expect(siteSuggestSource('https://www.bilibili.com/search?keyword={query}')?.kind).toBe('bilibili')
    expect(siteSuggestSource('https://notbilibili.com/s?q={query}')).toBeNull()
  })

  it('builds the request urls', () => {
    expect(siteSuggestUrl({ kind: 'bilibili', name: 'bilibili', origins: [] }, '原神 a')).toBe(
      'https://s.search.bilibili.com/main/suggest?term=%E5%8E%9F%E7%A5%9E%20a&main_ver=v1',
    )
    expect(siteSuggestUrl({ kind: 'wikipedia', host: 'zh.wikipedia.org' }, 'vue')).toContain('https://zh.wikipedia.org/w/api.php?')
    expect(siteSuggestUrl({ kind: 'wikipedia', host: 'zh.wikipedia.org' }, 'vue')).toContain('origin=*')
    expect(siteSuggestUrl({ kind: 'npm' }, 'vue')).toBe('https://registry.npmjs.org/-/v1/search?size=8&text=vue')
  })

  it('asks for the bilibili origin only as an optional permission', () => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/manifest.json'), 'utf8'))
    expect(manifest.optional_host_permissions).toContain(BILI_SUGGEST_ORIGIN)
    expect(manifest.host_permissions).not.toContain(BILI_SUGGEST_ORIGIN)
  })
})

describe('site suggestion parsing', () => {
  it('reads bilibili tags', () => {
    const data = {
      code: 0,
      result: {
        tag: [
          { value: '原神', term: '原神', name: '<em class="suggest_high_light">原神</em>' },
          { value: '原神 4.0', term: '原神 4.0', name: '<em class="suggest_high_light">原神</em> 4.0' },
          { value: '原神 4.0', term: '原神 4.0' }, // 重复
          { term: '原神 &amp; 星铁' },
          { name: '<em class="suggest_high_light">原神</em>攻略' },
          null,
        ],
      },
    }
    expect(parseBilibili(data, '原神').map((r) => r.text)).toEqual(['原神 4.0', '原神 & 星铁', '原神攻略'])
  })

  it('treats empty bilibili results as nothing', () => {
    expect(parseBilibili({ code: 0, result: [] }, 'x')).toEqual([])
    expect(parseBilibili({ code: 0, result: {} }, 'x')).toEqual([])
    expect(parseBilibili(null, 'x')).toEqual([])
  })

  it('reads npm packages with their descriptions', () => {
    const data = {
      objects: [
        { package: { name: 'vue', description: 'The progressive JavaScript framework' } },
        { package: { name: 'vue-router', description: '' } },
        { package: {} },
      ],
    }
    expect(parseNpm(data, 'vu')).toEqual([
      { kind: 'search', text: 'vue', detail: 'The progressive JavaScript framework' },
      { kind: 'search', text: 'vue-router' },
    ])
    expect(parseNpm({}, 'vu')).toEqual([])
  })
})

describe('fetching site suggestions', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reads Wikipedia’s OpenSearch answer without cookies', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(['lin', ['Linux', 'Lincoln', 'lin'], ['', '', ''], ['u1', 'u2', 'u3']])),
    )
    vi.stubGlobal('fetch', fetchMock)
    const list = await fetchSiteSuggestions({ kind: 'wikipedia', host: 'en.wikipedia.org' }, 'lin')
    expect(list.map((r) => r.text)).toEqual(['Linux', 'Lincoln'])
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit' })
  })

  it('throws on errors so the caller keeps quiet', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 412 })))
    await expect(fetchSiteSuggestions({ kind: 'bilibili', name: 'bilibili', origins: [] }, 'zz-unique')).rejects.toThrow()
  })
})
