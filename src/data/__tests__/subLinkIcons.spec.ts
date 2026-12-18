import { describe, expect, it } from 'vitest'
import {
  ALL_SUB_LINK_ICONS,
  SUB_LINK_ICONS,
  guessSubLinkIcon,
  isSubLinkIcon,
  searchSubLinkIcons,
  subLinkIcon,
  subLinkIconUrl,
} from '../subLinkIcons'
import { parseSubLinks, presetSubLinks } from '../subLinks'

describe('子页面图标', () => {
  it('选择器里的每个图标都有官方 20px Color SVG，且不重复', () => {
    const names = SUB_LINK_ICONS.map((icon) => icon.name)
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) expect(subLinkIconUrl(name), name).toBeTruthy()
  })

  it('完整图标库：官方全部 196 个 20px Color 图标，常用的排最前，每个都有文件', () => {
    expect(ALL_SUB_LINK_ICONS).toHaveLength(196)
    expect(new Set(ALL_SUB_LINK_ICONS).size).toBe(196)
    expect(ALL_SUB_LINK_ICONS.slice(0, SUB_LINK_ICONS.length)).toEqual(SUB_LINK_ICONS.map((icon) => icon.name))
    for (const name of ALL_SUB_LINK_ICONS) expect(subLinkIconUrl(name), name).toBeTruthy()
    expect(isSubLinkIcon('animal_paw_print')).toBe(true)
    expect(isSubLinkIcon('open')).toBe(false)
    expect(isSubLinkIcon('text_bold')).toBe(false)
  })

  it('搜索：英文按词前缀，中文按中文名和对应表，常用的在前', () => {
    expect(searchSubLinkIcons('')).toBe(ALL_SUB_LINK_ICONS)
    expect(searchSubLinkIcons('mail')[0]).toBe('mail')
    expect(searchSubLinkIcons('邮件')).toContain('mail')
    expect(searchSubLinkIcons('仓库')[0]).toBe('book_database')
    expect(searchSubLinkIcons('paw')).toContain('animal_paw_print')
    expect(searchSubLinkIcons('稍后')[0]).toBe('clock')
    expect(searchSubLinkIcons('people team')).toContain('people_team')
    expect(searchSubLinkIcons('zzzz')).toEqual([])
  })

  it('预设子页面自动配上合适的图标', () => {
    const icons = (url: string) => presetSubLinks(url).map((link) => [link.name, subLinkIcon(link)])
    expect(icons('https://github.com/1-Dot')).toEqual([
      ['通知', 'alert'],
      ['拉取请求', 'code_block'],
      ['议题', 'comment_multiple'],
      ['仓库', 'book_database'],
      ['星标', 'star'],
    ])
    expect(icons('https://www.youtube.com')).toEqual([
      ['订阅', 'news'],
      ['稍后观看', 'clock'],
      ['历史记录', 'history'],
    ])
    expect(icons('https://x.com').map(([, icon]) => icon)).toEqual(['alert', 'bookmark', 'chat'])
    expect(icons('https://www.reddit.com').map(([, icon]) => icon)).toEqual(['arrow_trending_lines', 'mail'])
    expect(guessSubLinkIcon({ name: '愿望单', url: 'https://store.steampowered.com/wishlist/' })).toBe('heart')
    expect(guessSubLinkIcon({ name: '特惠', url: 'https://store.steampowered.com/specials' })).toBe('gift_card')
    expect(icons('https://www.wikipedia.org').map(([, icon]) => icon)).toEqual(['globe', 'arrow_sync'])
  })

  it('自己加的按名称和网址猜，猜不到用“链接”；只看路径不看域名', () => {
    expect(guessSubLinkIcon({ name: 'Notifications', url: 'https://github.com/notifications' })).toBe('alert')
    expect(guessSubLinkIcon({ name: '', url: 'https://www.youtube.com/playlist?list=WL' })).toBe('clock')
    expect(guessSubLinkIcon({ name: 'Gist', url: 'https://gist.github.com/' })).toBe('code')
    expect(guessSubLinkIcon({ name: 'Music', url: 'https://music.youtube.com/' })).toBe('headphones')
    expect(guessSubLinkIcon({ name: 'Studio', url: 'https://studio.youtube.com/' })).toBe('link')
  })

  it('自己选的图标优先；存下来的只认选择器里有的', () => {
    expect(subLinkIcon({ name: '通知', url: 'https://x.com/notifications', icon: 'heart' })).toBe('heart')
    expect(
      parseSubLinks([
        { name: 'a', url: 'https://a.com/', icon: 'star' },
        { name: 'b', url: 'https://b.com/', icon: 'not_an_icon' },
      ]),
    ).toEqual([
      { name: 'a', url: 'https://a.com/', icon: 'star' },
      { name: 'b', url: 'https://b.com/' },
    ])
  })
})
