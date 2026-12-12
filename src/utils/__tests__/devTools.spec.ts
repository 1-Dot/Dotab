import { describe, expect, it } from 'vitest'
import { findDirectJump } from '../directJump'
import { decodeBase64, encodeBase64, findCodec, parseJsonInput, parseTimestamp } from '../devTools'

describe('direct jumps', () => {
  it('opens bilibili videos by BV or av number', () => {
    expect(findDirectJump('BV1GJ411x7h7')).toMatchObject({ url: 'https://www.bilibili.com/video/BV1GJ411x7h7', sure: true })
    expect(findDirectJump('av170001')).toMatchObject({ url: 'https://www.bilibili.com/video/av170001', sure: true })
    expect(findDirectJump('BV1GJ411x7h')).toBeNull() // 少一位
    expect(findDirectJump('BV1GJ411x7hO')).toBeNull() // 没有 O
    expect(findDirectJump('avocado')).toBeNull()
  })

  it('opens npm packages', () => {
    expect(findDirectJump('npm vue-router')).toMatchObject({ url: 'https://www.npmjs.com/package/vue-router', sure: true })
    expect(findDirectJump('npm @vue/compiler-sfc')?.url).toBe('https://www.npmjs.com/package/@vue/compiler-sfc')
    expect(findDirectJump('pinia', 'https://www.npmjs.com/search?q={query}')?.url).toBe('https://www.npmjs.com/package/pinia')
    expect(findDirectJump('two words', 'https://www.npmjs.com/search?q={query}')).toBeNull()
    expect(findDirectJump('pinia', 'https://www.youtube.com/results?search_query={query}')).toBeNull()
  })

  it('opens GitHub repos, careful with plain text', () => {
    expect(findDirectJump('1-Dot/Dotab')).toMatchObject({ url: 'https://github.com/1-Dot/Dotab', sure: true })
    expect(findDirectJump('vuejs/core')).toMatchObject({ sure: true })
    expect(findDirectJump('facebook/react')).toMatchObject({ sure: true })
    expect(findDirectJump('vue/ui')?.sure).toBe(false)
    expect(findDirectJump('and/or')).toBeNull()
    expect(findDirectJump('km/h')).toBeNull()
    expect(findDirectJump('24/7')).toBeNull()
    expect(findDirectJump('a/b/c')).toBeNull()
    expect(findDirectJump('你/我')).toBeNull()
  })
})

describe('JSON', () => {
  it('formats valid JSON', () => {
    const r = parseJsonInput('{"a":1,"b":[1,2]}')
    expect(r).toEqual({ ok: true, pretty: '{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}', minified: '{"a":1,"b":[1,2]}', summary: '对象 · 2 个键' })
    expect(parseJsonInput('[1,2,3]')).toMatchObject({ ok: true, summary: '数组 · 3 项' })
  })

  it('points at broken JSON, ignores ordinary brackets', () => {
    expect(parseJsonInput('{"a":1,}')).toMatchObject({ ok: false })
    expect(parseJsonInput('[公告] 标题')).toBeNull()
    expect(parseJsonInput('{foo}')).toBeNull()
    expect(parseJsonInput('hello')).toBeNull()
  })
})

describe('timestamps', () => {
  const now = Date.UTC(2026, 11, 13, 0, 0, 0)
  it('reads seconds and milliseconds', () => {
    const s = parseTimestamp('1765584000', now)!
    expect(s.unit).toBe('秒')
    expect(s.text).toMatch(/^2025-12-1[23] \d\d:\d\d:\d\d$/)
    expect(s.relative).toBe('1 年前')
    expect(parseTimestamp('1765584000000', now)?.unit).toBe('毫秒')
  })
  it('leaves other numbers alone', () => {
    expect(parseTimestamp('123456789')).toBeNull()
    expect(parseTimestamp('9999999999')).toBeNull() // 2286 年
    expect(parseTimestamp('13800138000')).toBeNull() // 11 位手机号
  })
})

describe('base64 and URL encoding', () => {
  it('round-trips UTF-8 base64', () => {
    expect(encodeBase64('你好 Dotab')).toBe('5L2g5aW9IERvdGFi')
    expect(decodeBase64('5L2g5aW9IERvdGFi')).toBe('你好 Dotab')
    expect(decodeBase64('aGVsbG8gd29ybGQ')).toBe('hello world') // 没补 =
  })

  it('decodes what looks encoded, leaves words alone', () => {
    expect(findCodec('aGVsbG8gd29ybGQ=')).toEqual({ value: 'hello world', label: 'base64 解码', explicit: false })
    expect(findCodec('%E4%BD%A0%E5%A5%BD')).toEqual({ value: '你好', label: '网址解码', explicit: false })
    expect(findCodec('password')).toBeNull()
    expect(findCodec('JavaScript')).toBeNull()
    expect(findCodec('12345678')).toBeNull()
    expect(findCodec('100%')).toBeNull()
  })

  it('encodes and decodes on request', () => {
    expect(findCodec('base64 hi')).toEqual({ value: 'aGk=', label: 'base64 编码', explicit: true })
    expect(findCodec('url a b&c')).toEqual({ value: 'a%20b%26c', label: '网址编码', explicit: true })
    expect(findCodec('b64d aGk=')).toEqual({ value: 'hi', label: 'base64 解码', explicit: true })
    expect(findCodec('urld a+b%21')).toEqual({ value: 'a b!', label: '网址解码', explicit: true })
  })
})
