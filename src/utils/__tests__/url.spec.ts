import { describe, expect, it } from 'vitest'
import { resolveInput } from '../url'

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
