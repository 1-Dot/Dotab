import { describe, expect, it } from 'vitest'
import { fluentIcons } from '../../utils/fluentIcons'
import { SUB_LINK_ICONS, guessSubLinkIcon, subLinkIcon } from '../subLinkIcons'
import { parseSubLinks, presetSubLinks } from '../subLinks'

describe('子页面图标', () => {
  it('选择器里的每个图标都有官方 20px SVG，且不重复', () => {
    const names = SUB_LINK_ICONS.map((icon) => icon.name)
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) expect(fluentIcons[`${name}_20_regular`], name).toBeTruthy()
  })

  it('预设子页面自动配上合适的图标', () => {
    const icons = (url: string) => presetSubLinks(url).map((link) => [link.name, subLinkIcon(link)])
    expect(icons('https://github.com/1-Dot')).toEqual([
      ['通知', 'alert'],
      ['拉取请求', 'branch_request'],
      ['议题', 'record'],
      ['仓库', 'box'],
      ['星标', 'star'],
    ])
    expect(icons('https://www.youtube.com')).toEqual([
      ['订阅', 'rss'],
      ['稍后观看', 'clock'],
      ['历史记录', 'history'],
    ])
    expect(icons('https://x.com').map(([, icon]) => icon)).toEqual(['alert', 'bookmark', 'chat'])
    expect(icons('https://www.reddit.com').map(([, icon]) => icon)).toEqual(['fire', 'mail'])
    expect(guessSubLinkIcon({ name: '愿望单', url: 'https://store.steampowered.com/wishlist/' })).toBe('heart')
    expect(guessSubLinkIcon({ name: '特惠', url: 'https://store.steampowered.com/specials' })).toBe('tag')
    expect(icons('https://www.wikipedia.org').map(([, icon]) => icon)).toEqual(['globe', 'arrow_shuffle'])
  })

  it('自己加的按名称和网址猜，猜不到用“打开”；只看路径不看域名', () => {
    expect(guessSubLinkIcon({ name: 'Notifications', url: 'https://github.com/notifications' })).toBe('alert')
    expect(guessSubLinkIcon({ name: '', url: 'https://www.youtube.com/playlist?list=WL' })).toBe('clock')
    expect(guessSubLinkIcon({ name: 'Gist', url: 'https://gist.github.com/' })).toBe('code')
    expect(guessSubLinkIcon({ name: 'Music', url: 'https://music.youtube.com/' })).toBe('music_note_2')
    expect(guessSubLinkIcon({ name: 'Studio', url: 'https://studio.youtube.com/' })).toBe('open')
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
