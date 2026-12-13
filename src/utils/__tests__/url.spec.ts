import { describe, expect, it } from 'vitest'
import { resolveInput, urlWithTld } from '../url'

const url = (input: string) => {
  const r = resolveInput(input)
  return r.kind === 'url' ? r.url : null
}

describe('resolveInput', () => {
  it('opens inputs with an explicit scheme as is', () => {
    expect(url('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(url('http://foo.bar')).toBe('http://foo.bar')
  })

  it('opens domains with a known top-level domain over https', () => {
    expect(url('github.com')).toBe('https://github.com')
    expect(url('www.bilibili.com/video/BV1xx')).toBe('https://www.bilibili.com/video/BV1xx')
    expect(url('example.co.jp')).toBe('https://example.co.jp')
    expect(url('x.com')).toBe('https://x.com')
    expect(url('nuxt.dev')).toBe('https://nuxt.dev')
    expect(url('Example.COM')).toBe('https://Example.COM')
    expect(url('例子.中国')).toBe('https://例子.中国')
  })

  it('opens localhost, IP addresses and local hostnames over http', () => {
    expect(url('localhost:5173')).toBe('http://localhost:5173')
    expect(url('localhost')).toBe('http://localhost')
    expect(url('127.0.0.1')).toBe('http://127.0.0.1')
    expect(url('192.168.1.1:8080/admin')).toBe('http://192.168.1.1:8080/admin')
    expect(url('[::1]:3000')).toBe('http://[::1]:3000')
    expect(url('nas.local')).toBe('http://nas.local')
  })

  it('searches for things that only look like domains', () => {
    expect(url('vue.js')).toBeNull()
    expect(url('node.js')).toBeNull()
    expect(url('1.5')).toBeNull()
    expect(url('3.14159')).toBeNull()
    expect(url('256.1.1.1')).toBeNull()
    expect(url('e.g')).toBeNull()
  })

  it('searches for sentences, single words and email addresses', () => {
    expect(url('what is vue.js')).toBeNull()
    expect(url('hello')).toBeNull()
    expect(url('someone@example.com')).toBeNull()
    expect(url('example.com:abc')).toBeNull()
    expect(url('')).toBeNull()
  })

  it('returns the trimmed query for searches', () => {
    expect(resolveInput('  vue.js  ')).toEqual({ kind: 'search', query: 'vue.js' })
  })
})

describe('resolveInput, omnibox rules', () => {
  it('always searches when the input starts with ?', () => {
    expect(resolveInput('?github.com')).toEqual({ kind: 'search', query: 'github.com' })
    expect(resolveInput('？ localhost')).toEqual({ kind: 'search', query: 'localhost' })
  })

  it('treats single words with a port or a trailing slash as local machines', () => {
    expect(url('nas:5000')).toBe('http://nas:5000')
    expect(url('router:8080/admin')).toBe('http://router:8080/admin')
    expect(url('intranet/')).toBe('http://intranet/')
    expect(url('localhost:3000/api?x=1')).toBe('http://localhost:3000/api?x=1')
    expect(url('foo/bar')).toBeNull()
    expect(url('2024:10')).toBeNull()
    expect(url('hello')).toBeNull()
  })

  it('opens browser pages only when asked to', () => {
    expect(url('chrome://settings')).toBeNull()
    expect(resolveInput('chrome://settings', { browserSchemes: true })).toEqual({ kind: 'url', url: 'chrome://settings' })
    expect(resolveInput('about:blank', { browserSchemes: true })).toEqual({ kind: 'url', url: 'about:blank' })
    expect(resolveInput('file:///C:/Users', { browserSchemes: true })).toEqual({ kind: 'url', url: 'file:///C:/Users' })
    expect(resolveInput('chrome:', { browserSchemes: true }).kind).toBe('search')
  })

  it('opens mailto links and never javascript:', () => {
    expect(url('mailto:someone@example.com')).toBe('mailto:someone@example.com')
    expect(url('javascript:alert(1)')).toBeNull()
    expect(resolveInput('javascript:alert(1)', { browserSchemes: true }).kind).toBe('search')
  })
})

describe('urlWithTld', () => {
  it('adds www. and .com like Ctrl+Enter in the address bar', () => {
    expect(urlWithTld('bilibili')).toBe('https://www.bilibili.com')
    expect(urlWithTld('github/1-Dot')).toBe('https://www.github.com/1-Dot')
    expect(urlWithTld('https://example')).toBe('https://www.example.com')
    expect(urlWithTld('news.bbc')).toBe('https://news.bbc.com')
    expect(urlWithTld('github.com')).toBe('https://github.com')
    expect(urlWithTld('two words')).toBeNull()
    expect(urlWithTld('1.5')).toBeNull()
  })
})
