import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SPOTLIGHT_ORIGINS, cleanLink, marketOf, parseBing, parseEntry, parseSpotlight, spotlightApiUrl } from '../../model/wallpaper'
import { parseSettings } from '../../model/settings'

describe('在线壁纸', () => {
  it('地区：浏览器语言没写地区时补一个', () => {
    expect(marketOf('zh-CN')).toBe('zh-CN')
    expect(marketOf('zh')).toBe('zh-CN')
    expect(marketOf('zh-Hant-TW')).toBe('zh-TW')
    expect(marketOf('en')).toBe('en-US')
    expect(marketOf('en-sg')).toBe('en-SG')
    expect(marketOf(undefined)).toBe('en-US')
    expect(spotlightApiUrl('zh-CN')).toContain('country=CN&locale=zh-CN')
  })

  it('必应：先试 4K 再用 1080p，只认 www.bing.com 的图', () => {
    const image = parseBing({
      images: [
        {
          startdate: '20261217',
          url: '/th?id=OHR.Snow_ZH-CN123_1920x1080.jpg&rf=LaDigue_1920x1080.jpg',
          urlbase: '/th?id=OHR.Snow_ZH-CN123',
          title: '雪中的森林',
          copyright: '某地 (© 某摄影师/Getty Images)',
          copyrightlink: 'https://www.bing.com/search?q=snow',
        },
      ],
    })
    expect(image?.urls[0]).toBe('https://www.bing.com/th?id=OHR.Snow_ZH-CN123_UHD.jpg')
    expect(image?.urls[1]).toContain('1920x1080')
    expect(image?.day).toBe('20261217')
    expect(image?.link).toBe('https://www.bing.com/search?q=snow')
    expect(parseBing({ images: [{ url: 'https://evil.example/x.jpg' }] })).toBeNull()
    expect(parseBing({})).toBeNull()
  })

  it('聚焦：item 是一段 JSON 字符串，链接去掉 microsoft-edge: 前缀', () => {
    const ad = {
      landscapeImage: { asset: 'https://img-s-msn-com.akamaized.net/tenant/amp/entityid/AA1.img' },
      portraitImage: { asset: 'https://img-s-msn-com.akamaized.net/tenant/amp/entityid/AA2.img' },
      title: '湖边的灯塔',
      copyright: '© 某摄影师',
      ctaUri: 'microsoft-edge:https://www.bing.com/search?q=lighthouse',
    }
    const raw = { batchrsp: { items: [{ item: JSON.stringify({ ad }) }, { item: '{"ad":{}}' }, { item: 'not json' }] } }
    const list = parseSpotlight(raw)
    expect(list).toHaveLength(1)
    expect(list[0]).toEqual({
      url: 'https://img-s-msn-com.akamaized.net/tenant/amp/entityid/AA1.img',
      title: '湖边的灯塔',
      copyright: '© 某摄影师',
      link: 'https://www.bing.com/search?q=lighthouse',
    })
    expect(parseSpotlight(null)).toEqual([])
  })

  it('链接只留 https', () => {
    expect(cleanLink('javascript:alert(1)')).toBe('')
    expect(cleanLink('http://example.com')).toBe('')
    expect(cleanLink('https://example.com/a')).toBe('https://example.com/a')
  })

  it('存着的条目坏了就当没有', () => {
    expect(parseEntry({ source: 'bing', id: 'x', cached: false, remote: 'javascript:1' })).toBeNull()
    expect(parseEntry({ source: 'other', id: 'x', cached: true })).toBeNull()
    expect(parseEntry({ source: 'spotlight', id: 'x', cached: true, remote: '' })?.source).toBe('spotlight')
  })

  it('设置能存在线壁纸这两种背景', () => {
    const s = parseSettings({ backgroundLight: { type: 'bing', value: '' }, backgroundDark: { type: 'spotlight', value: '' } })
    expect(s.backgroundLight.type).toBe('bing')
    expect(s.backgroundDark.type).toBe('spotlight')
  })

  it('聚焦：现在图片所在的地址也在要的权限里，清单里也声明了', () => {
    expect(SPOTLIGHT_ORIGINS).toContain('https://res.public.onecdn.static.microsoft/*')
    const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../../public/manifest.json'), 'utf8'))
    for (const origin of SPOTLIGHT_ORIGINS) expect(manifest.optional_host_permissions).toContain(origin)
  })
})
