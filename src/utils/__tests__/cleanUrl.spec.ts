import { describe, expect, it } from 'vitest'
import { stripTracking } from '../cleanUrl'

describe('stripTracking', () => {
  it('drops utm and ad click ids, keeps everything else as is', () => {
    expect(stripTracking('https://example.com/a?utm_source=x&id=3&utm_medium=y#top')).toBe('https://example.com/a?id=3#top')
    expect(stripTracking('https://example.com/?fbclid=abc')).toBe('https://example.com/')
    expect(stripTracking('https://example.com/?q=a%20b&gclid=1&msclkid=2')).toBe('https://example.com/?q=a%20b')
    expect(stripTracking('https://example.com/?q=hello+world')).toBe('https://example.com/?q=hello+world')
  })

  it('removes site-specific share params only on that site', () => {
    expect(stripTracking('https://www.bilibili.com/video/BV1GJ411x7h7/?spm_id_from=333.1007&vd_source=abc&t=30')).toBe(
      'https://www.bilibili.com/video/BV1GJ411x7h7/?t=30',
    )
    expect(stripTracking('https://youtu.be/dQw4w9WgXcQ?si=xyz&t=42')).toBe('https://youtu.be/dQw4w9WgXcQ?t=42')
    expect(stripTracking('https://x.com/user/status/1?s=20&t=abc')).toBe('https://x.com/user/status/1')
    expect(stripTracking('https://example.com/?s=search+term&t=5&si=1')).toBe('https://example.com/?s=search+term&t=5&si=1')
  })

  it('leaves non-web and unparsable links alone', () => {
    expect(stripTracking('chrome://settings/?utm_source=x')).toBe('chrome://settings/?utm_source=x')
    expect(stripTracking('not a url')).toBe('not a url')
    expect(stripTracking('https://example.com/path')).toBe('https://example.com/path')
  })
})
