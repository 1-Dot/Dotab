import { describe, expect, it } from 'vitest'
import { canTakeIn, findSiteShortcuts, pageLinkName, pageRelation, siteDomain, siteMatchLevel, tabLabel, withSubLink } from '../siteMatch'

const s = (id: string, url: string, name = id, subLinks?: { name: string; url: string }[]) => ({ id, name, url, subLinks })

describe('siteDomain', () => {
  it('takes the registrable part', () => {
    expect(siteDomain('space.bilibili.com')).toBe('bilibili.com')
    expect(siteDomain('www.bbc.co.uk')).toBe('bbc.co.uk')
    expect(siteDomain('news.example.com.cn')).toBe('example.com.cn')
    expect(siteDomain('github.com')).toBe('github.com')
  })
  it('keeps per-user hosting subdomains apart', () => {
    expect(siteDomain('alice.github.io')).toBe('alice.github.io')
    expect(siteDomain('docs.alice.github.io')).toBe('alice.github.io')
  })
  it('leaves IPs and localhost alone', () => {
    expect(siteDomain('192.168.1.1')).toBe('192.168.1.1')
    expect(siteDomain('localhost')).toBe('localhost')
  })
})

describe('siteMatchLevel', () => {
  it('ranks path, host and subdomain matches', () => {
    expect(siteMatchLevel('https://github.com', 'https://github.com/notifications')).toBe(3)
    expect(siteMatchLevel('https://www.github.com/', 'http://github.com/x')).toBe(3)
    expect(siteMatchLevel('https://github.com/1-Dot/Dotab', 'https://github.com/1-Dot/Dotab/issues')).toBe(3)
    expect(siteMatchLevel('https://github.com/1-Dot/Dotab', 'https://github.com/notifications')).toBe(2)
    expect(siteMatchLevel('https://www.bilibili.com/', 'https://space.bilibili.com/1')).toBe(1)
  })
  it('does not spread from a specific subdomain', () => {
    expect(siteMatchLevel('https://docs.google.com', 'https://mail.google.com/')).toBe(0)
    expect(siteMatchLevel('https://alice.github.io', 'https://bob.github.io')).toBe(0)
    expect(siteMatchLevel('https://github.com', 'chrome://settings')).toBe(0)
  })
})

describe('findSiteShortcuts', () => {
  const list = [s('gh', 'https://github.com'), s('repo', 'https://github.com/1-Dot/Dotab'), s('bili', 'https://www.bilibili.com')]
  it('prefers the most specific path', () => {
    expect(findSiteShortcuts(list, 'https://github.com/1-Dot/Dotab/pulls').map((x) => x.id)).toEqual(['repo', 'gh'])
    expect(findSiteShortcuts(list, 'https://github.com/notifications').map((x) => x.id)).toEqual(['gh'])
  })
  it('falls back to subdomains of the same site', () => {
    expect(findSiteShortcuts(list, 'https://t.bilibili.com/').map((x) => x.id)).toEqual(['bili'])
    expect(findSiteShortcuts(list, 'https://example.com/')).toEqual([])
  })
})

describe('pageRelation and withSubLink', () => {
  it('knows the shortcut itself and existing sub-links, presets included', () => {
    const gh = s('gh', 'https://github.com/')
    expect(pageRelation(gh, 'https://github.com')).toBe('self')
    expect(pageRelation(gh, 'https://github.com/notifications#x')).toBe('subLink')
    expect(pageRelation(gh, 'https://github.com/1-Dot')).toBe('none')
    expect(withSubLink(gh, { name: 'Dotab', url: 'https://github.com/1-Dot/Dotab' }).map((l) => l.name)).toEqual([
      '通知',
      '拉取请求',
      '议题',
      'Dotab',
    ])
  })
  it('appends to custom sub-links', () => {
    const own = s('x', 'https://x.com', 'X', [{ name: '书签', url: 'https://x.com/i/bookmarks' }])
    expect(withSubLink(own, { name: '列表', url: 'https://x.com/i/lists' })).toHaveLength(2)
  })
})

describe('pageLinkName', () => {
  it('drops the site name from the title', () => {
    expect(pageLinkName('https://www.youtube.com/feed/subscriptions', '订阅内容 - YouTube', ['YouTube'])).toBe('订阅内容')
    expect(pageLinkName('https://github.com/notifications', 'Notifications · GitHub', ['GitHub'])).toBe('Notifications')
    expect(pageLinkName('https://www.bilibili.com/history', '历史记录_哔哩哔哩_bilibili', ['B站'])).toBe('历史记录')
    expect(pageLinkName('https://x.com/i/bookmarks', '(3) 书签 / X', ['X'])).toBe('书签')
  })
  it('takes the part before a colon for long repo titles', () => {
    expect(pageLinkName('https://github.com/1-Dot/Dotab', 'GitHub - 1-Dot/Dotab: A minimalist new tab page', ['GitHub'])).toBe(
      '1-Dot/Dotab',
    )
  })
  it('falls back to the URL or a shortened title', () => {
    expect(pageLinkName('https://github.com/pulls', '', ['GitHub'])).toBe('Pulls')
    const long = pageLinkName('https://www.bilibili.com/video/BV1xx411c7mD', '一个非常非常非常非常非常非常长的视频标题_哔哩哔哩_bilibili', ['B站'])
    expect(long.endsWith('…')).toBe(true)
    expect([...long].length).toBe(16)
  })
})

describe('pageLinkName hyphen tails', () => {
  it('drops a site name glued on with a hyphen', () => {
    expect(pageLinkName('https://t.bilibili.com/', '动态首页-哔哩哔哩', ['B站'])).toBe('动态首页')
    expect(pageLinkName('https://github.com/1-Dot', '1-Dot', ['GitHub'])).toBe('1-Dot')
  })
})

describe('canTakeIn', () => {
  const at = (id: string, url: string) => ({ id, name: id, url })
  it('takes pages of the same site, subdomains included', () => {
    expect(canTakeIn(at('gh', 'https://github.com'), at('repo', 'https://github.com/1-Dot/Dotab'))).toBe(true)
    expect(canTakeIn(at('bili', 'https://www.bilibili.com'), at('t', 'https://t.bilibili.com/'))).toBe(true)
    expect(canTakeIn(at('a', 'https://github.com/1-Dot/Dotab'), at('b', 'https://github.com/1-Dot/1Bot'))).toBe(true)
  })
  it('refuses other sites, the same page, itself, and a site into one of its own pages', () => {
    expect(canTakeIn(at('gh', 'https://github.com'), at('yt', 'https://www.youtube.com'))).toBe(false)
    expect(canTakeIn(at('gh', 'https://github.com'), at('gh2', 'https://github.com/'))).toBe(false)
    expect(canTakeIn(at('gh', 'https://github.com'), at('gh', 'https://github.com/x'))).toBe(false)
    expect(canTakeIn(at('repo', 'https://github.com/1-Dot/Dotab'), at('gh', 'https://github.com'))).toBe(false)
    expect(canTakeIn(at('t', 'https://t.bilibili.com/'), at('bili', 'https://www.bilibili.com'))).toBe(false)
  })
})

describe('tabLabel', () => {
  it('drops unread counts and the site name at either end', () => {
    expect(tabLabel('https://www.youtube.com/watch?v=1', '(3) Some video - YouTube', ['YouTube'])).toBe('Some video')
    expect(tabLabel('https://www.bilibili.com/video/BV1', '一个视频_哔哩哔哩_bilibili', ['B站'])).toBe('一个视频')
    expect(tabLabel('https://t.bilibili.com/', '动态首页-哔哩哔哩', ['bilibili'])).toBe('动态首页')
    expect(tabLabel('https://github.com/1-Dot/Dotab', 'GitHub - 1-Dot/Dotab: A minimalist new tab page', ['GitHub'])).toBe(
      '1-Dot/Dotab: A minimalist new tab page',
    )
    expect(tabLabel('https://x.com/home', '(1) Home / X', ['X'])).toBe('Home')
  })
  it('leaves titles alone when the site is only mentioned', () => {
    expect(tabLabel('https://github.com/a/b', 'Learn GitHub Actions - part 2', ['GitHub'])).toBe('Learn GitHub Actions - part 2')
    expect(tabLabel('https://github.com/1-Dot/Dotab', '1-Dot/Dotab', ['Dotab'])).toBe('1-Dot/Dotab')
    expect(tabLabel('https://www.youtube.com/', 'YouTube', ['YouTube'])).toBe('YouTube')
  })
  it('shows the address while there is no title yet', () => {
    expect(tabLabel('https://www.youtube.com/watch?v=1', '')).toBe('youtube.com/watch?v=1')
  })
})
