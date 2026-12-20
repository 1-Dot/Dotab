import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  PRESET_FAVORITES,
  SPOTLIGHT_ORIGINS,
  cleanLink,
  creditOf,
  marketOf,
  parseBing,
  parseEntry,
  parseFavorites,
  parseSpotlight,
  spotlightApiUrl,
  toFavorite,
} from '../../model/wallpaper'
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
      location: '',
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

  it('聚焦：悬停文字第一行是地点', () => {
    const ad = {
      landscapeImage: { asset: 'https://res.public.onecdn.static.microsoft/creativeservice/x_3840x2160.jpg' },
      title: 'The fjord that got bored',
      copyright: '© Khairil Azhar Junos / Shutterstock',
      iconHoverText: 'Héðinsfjörður, Iceland\r\n© Khairil Azhar Junos / Shutterstock\r\nRight-click to learn more',
    }
    const [img] = parseSpotlight({ batchrsp: { items: [{ item: JSON.stringify({ ad }) }] } })
    expect(img.location).toBe('Héðinsfjörður, Iceland')
    expect(img.title).toBe('The fjord that got bored')
  })

  it('地点和出处：必应从版权一行里拆，聚焦用单独的地点', () => {
    expect(
      creditOf({ title: '班夫的美景', copyright: '梦莲湖，班夫国家公园，加拿大 (© sara_winter/Getty Images)', location: '' }),
    ).toEqual({ place: '梦莲湖，班夫国家公园，加拿大', title: '班夫的美景', credit: '© sara_winter/Getty Images' })
    expect(creditOf({ title: 'A', copyright: 'Lake Louise, Canada（© Someone/Getty）', location: '' }).credit).toBe(
      '© Someone/Getty',
    )
    expect(
      creditOf({ title: 'The fjord', copyright: '© K / Shutterstock', location: 'Héðinsfjörður, Iceland' }),
    ).toEqual({ place: 'Héðinsfjörður, Iceland', title: 'The fjord', credit: '© K / Shutterstock' })
    // 没有地点：用标题当地点，标题不重复
    expect(creditOf({ title: '湖边的灯塔', copyright: '© 某摄影师', location: '' })).toEqual({
      place: '湖边的灯塔',
      title: '',
      credit: '© 某摄影师',
    })
  })

  it('收藏：没存过时是预置的两张，存过空的就是空的，坏的去掉', () => {
    expect(parseFavorites(undefined).map((f) => f.location)).toEqual(['Wylie Bay, Australia', 'White Sands, New Mexico'])
    expect(PRESET_FAVORITES.every((f) => f.remote === f.id && f.remote.startsWith('https://res.public.onecdn'))).toBe(true)
    expect(parseFavorites([])).toEqual([])
    const ok = { source: 'bing', id: 'a', remote: 'https://www.bing.com/a.jpg', title: 't' }
    const list = parseFavorites([ok, ok, { ...ok, id: 'b', remote: 'http://x' }, { source: 'x', id: 'c' }])
    expect(list.map((f) => f.id)).toEqual(['a'])
  })

  it('收藏现在这张：缓存里的图也记下原图地址', () => {
    const entry = parseEntry({ source: 'bing', id: 'https://www.bing.com/th?id=X_UHD.jpg', cached: true, remote: '' })!
    expect(toFavorite(entry, 5)?.remote).toBe('https://www.bing.com/th?id=X_UHD.jpg')
    expect(toFavorite({ ...entry, id: 'not-a-url' })).toBeNull()
  })
})
