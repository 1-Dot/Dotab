import { describe, expect, it } from 'vitest'
import {
  fillTemplate, findSiteSearchPattern, matchDomain, parseSearch, preferCustomSearch, readSearchInput, showTemplate, SITE_SEARCH_PATTERNS, siteSearchOf,
} from '../siteSearch'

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

describe('每个快捷方式自己的搜索网址', () => {
  const GH = 'https://github.com'
  const GH_BUILT_IN = 'https://github.com/search?q={query}'
  const CODE = 'https://github.com/search?type=code&q={query}'
  const saved = (input: string, url = GH) => {
    const result = readSearchInput(input, url)
    return result.ok ? result.search : result.error
  }

  it('填的 %s 存成 {query}，看的时候换回 %s', () => {
    expect(saved('https://github.com/search?type=code&q=%s')).toBe(CODE)
    expect(showTemplate(CODE)).toBe('https://github.com/search?type=code&q=%s')
    expect(fillTemplate(CODE, 'a b&c$&')).toBe('https://github.com/search?type=code&q=a%20b%26c%24%26')
    expect(fillTemplate('https://a.com/{query}?q={query}', '初')).toBe('https://a.com/%E5%88%9D?q=%E5%88%9D')
  })

  it('和内置的一样就不单独存；清空是不要，本来就没有的不用记', () => {
    expect(saved(showTemplate(GH_BUILT_IN))).toBeUndefined()
    expect(saved('  ')).toBe('')
    expect(saved('', 'https://blog.example.dev')).toBeUndefined()
  })

  it('没写协议的补上，局域网地址补 http', () => {
    expect(saved('github.com/search?type=code&q=%s')).toBe(CODE)
    expect(saved('localhost:8080/s?q=%s')).toBe('http://localhost:8080/s?q={query}')
    expect(saved('http://nas/find/%s')).toBe('http://nas/find/{query}')
  })

  it('少了 %s 和不对的网址不收', () => {
    expect(saved('https://github.com/search?q=vue')).toContain('要有 %s')
    for (const bad of [
      'javascript:alert(%s)', 'data:text/html,%s', 'chrome://history/?q=%s', 'file:///C:/%s', 'mailto:a@b.com?subject=%s', 'ftp://a.com/%s',
      'https://%s', 'https://%s.example.com/', 'https://example.com%s', 'https://github.com@evil.com/%s', 'https://a.com/a b?q=%s', '%s', '搜 %s',
    ]) {
      expect(saved(bad), bad).toBe('搜索网址不对')
    }
  })

  it('内置的每一条都能照样填回去', () => {
    for (const { urlTemplate } of SITE_SEARCH_PATTERNS) {
      expect(saved(showTemplate(urlTemplate), 'https://blog.example.dev'), urlTemplate).toBe(urlTemplate)
    }
  })

  it('存着的不对就当没设过', () => {
    expect(parseSearch(CODE)).toBe(CODE)
    expect(parseSearch('')).toBe('')
    for (const bad of [undefined, null, 1, {}, 'https://a.com/', 'javascript:{query}', 'https://{query}.com/']) expect(parseSearch(bad)).toBeUndefined()
  })

  it('没设过用内置的，空的不要，自己填的用快捷方式的名字', () => {
    expect(siteSearchOf({ name: 'GitHub', url: GH })?.urlTemplate).toBe(GH_BUILT_IN)
    expect(siteSearchOf({ name: 'GitHub', url: GH, search: '' })).toBeNull()
    expect(siteSearchOf({ name: '搜代码', url: GH, search: CODE })).toEqual({ name: '搜代码', urlTemplate: CODE })
    expect(siteSearchOf({ name: '博客', url: 'https://blog.example.dev' })).toBeNull()
    expect(siteSearchOf({ name: '博客', url: 'https://blog.example.dev', search: 'https://blog.example.dev/?s={query}' })?.name).toBe('博客')
  })

  it('不经过快捷方式找到的内置网站，也用它的快捷方式改过的；只是关掉的不影响', () => {
    const github = findSiteSearchPattern(GH)!
    expect(preferCustomSearch(github, [{ name: 'G', url: GH }, { name: 'C', url: GH + '/x', search: CODE }]).urlTemplate).toBe(CODE)
    expect(preferCustomSearch(github, [{ name: 'G', url: GH, search: '' }])).toBe(github)
    expect(preferCustomSearch(github, [{ name: 'Y', url: 'https://youtube.com', search: CODE }])).toBe(github)
  })
})
