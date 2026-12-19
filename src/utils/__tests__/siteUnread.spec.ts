import { describe, expect, it } from 'vitest'
import { authorization, parseUnseen, sapisidHash } from '@/model/youtubeUnread'
import { isLoginRedirect, parseIndicator, parseUnreadPage } from '@/model/githubUnread'
import { SITES, hasUnread, parseStoredSite, siteOf } from '@/model/siteUnread'

describe('YouTube 新通知数', () => {
  it('签名和网页版一样：时间 空格 SAPISID 空格 来源，再 SHA-1', async () => {
    expect(await sapisidHash('abc/DEF', 1700000000)).toBe('1700000000_5fd5d7d359feeca62c40f4787443c839988983b5')
  })

  it('三段签名都带上；没有 SAPISID 就是没登录', async () => {
    const header = await authorization({ sapisid: 'a', firstParty: 'b', thirdParty: 'c' }, 1)
    expect(header).toMatch(/^SAPISIDHASH 1_[0-9a-f]{40} SAPISID1PHASH 1_[0-9a-f]{40} SAPISID3PHASH 1_[0-9a-f]{40}$/)
    expect(await authorization({}, 1)).toBeNull()
    // 只有 3P 的也能用
    expect(await authorization({ thirdParty: 'c' }, 1)).toMatch(/^SAPISIDHASH 1_\w+ SAPISID3PHASH 1_\w+$/)
  })

  it('数字在最外层或者 actions 里都认', () => {
    expect(parseUnseen({ unseenCount: 4 })).toEqual({ kind: 'ok', count: 4 })
    expect(parseUnseen({ actions: [{ foo: 1 }, { updateNotificationsUnseenCountAction: { unseenCount: 7 } }] })).toEqual({
      kind: 'ok',
      count: 7,
    })
    expect(parseUnseen({ unseenCount: 0 })).toEqual({ kind: 'ok', count: 0 })
    expect(parseUnseen({ responseContext: {} })).toEqual({ kind: 'error' })
    expect(parseUnseen('<html>')).toEqual({ kind: 'error' })
  })
})

describe('GitHub 未读通知', () => {
  it('铃铛接口：JSON 里的数字、真假或者一段 HTML 都认', () => {
    expect(parseIndicator('{"unread_count":3}')).toEqual({ kind: 'ok', unread: true, count: 3 })
    expect(parseIndicator('{"has_unread":false}')).toEqual({ kind: 'ok', unread: false, count: null })
    expect(parseIndicator('{"html":"<span data-has-unread=\\"true\\"></span>"}')).toEqual({
      kind: 'ok',
      unread: true,
      count: null,
    })
    expect(parseIndicator('<a aria-label="You have no unread notifications"></a>')).toMatchObject({ unread: false })
    expect(parseIndicator('<span class="mail-status unread"></span>')).toMatchObject({ unread: true })
    expect(parseIndicator('<span class="mail-status"></span>')).toMatchObject({ unread: false })
    expect(parseIndicator('<html><body>Sign in</body></html>')).toEqual({ kind: 'error' })
  })

  it('未读页：优先认翻页处的总数，没有就数条目，认不出是 null', () => {
    expect(parseUnreadPage('<div>1-25 of 1,132</div>')).toBe(1132)
    const items = '<li class="notifications-list-item js-notifications-list-item"></li>'.repeat(3)
    expect(parseUnreadPage(`<ul>${items}</ul>`)).toBe(3)
    expect(parseUnreadPage('<p>All caught up!</p>')).toBeNull()
  })

  it('被送去登录页算没登录', () => {
    expect(isLoginRedirect({ redirected: true, url: 'https://github.com/login?return_to=%2Fnotifications' })).toBe(true)
    expect(isLoginRedirect({ redirected: false, url: 'https://github.com/login' })).toBe(false)
    expect(isLoginRedirect({ redirected: true, url: 'https://github.com/notifications' })).toBe(false)
  })
})

describe('哪个快捷方式挂哪个数字', () => {
  it('按网址认网站', () => {
    expect(siteOf('https://www.youtube.com/feed/subscriptions')).toBe('youtube')
    expect(siteOf('https://m.youtube.com/')).toBe('youtube')
    expect(siteOf('https://music.youtube.com/')).toBeNull()
    expect(siteOf('https://github.com/1-Dot/Dotab')).toBe('github')
    expect(siteOf('https://gist.github.com/')).toBe('github')
    expect(siteOf('https://docs.github.com/')).toBeNull()
    expect(siteOf('https://notyoutube.com/')).toBeNull()
    expect(siteOf('chrome://settings')).toBeNull()
    expect(siteOf(undefined)).toBeNull()
  })

  it('存着的数字：坏数据变 0，点和数字都算有未读', () => {
    expect(parseStoredSite({ count: -1, dot: 'yes' })).toEqual({ count: 0, dot: false, checkedAt: 0 })
    expect(hasUnread(parseStoredSite({ count: 0, dot: true }))).toBe(true)
    expect(hasUnread(parseStoredSite({ count: 0 }))).toBe(false)
    expect(SITES.github.describe({ count: 0, dot: true, checkedAt: 0 })).toContain('有未读通知')
    expect(SITES.youtube.describe({ count: 2, dot: false, checkedAt: 0 })).toContain('2 条新通知')
  })
})

describe('子链接上的数字', () => {
  it('认得出消息中心、稍后再看和 GitHub 通知页', async () => {
    const { isBiliMessageUrl, isBiliWatchlaterUrl, parseToview } = await import('@/model/biliUnread')
    expect(isBiliMessageUrl('https://message.bilibili.com/#/reply')).toBe(true)
    expect(isBiliMessageUrl('https://www.bilibili.com/')).toBe(false)
    expect(isBiliWatchlaterUrl('https://www.bilibili.com/watchlater/#/list')).toBe(true)
    expect(isBiliWatchlaterUrl('https://www.bilibili.com/watchlater')).toBe(true)
    expect(isBiliWatchlaterUrl('https://www.bilibili.com/watchlaterx')).toBe(false)
    expect(parseToview({ code: 0, data: { count: 12, list: [] } })).toEqual({ kind: 'ok', count: 12 })
    expect(parseToview({ code: 0, data: { count: 0 } })).toEqual({ kind: 'ok', count: 0 })
    expect(parseToview({ code: -101 })).toEqual({ kind: 'loggedOut' })
    expect(parseToview({ code: 0, data: { list: [] } })).toEqual({ kind: 'error' })
  })
})
