import { describe as group, expect, it } from 'vitest'
import {
  badgeText,
  combine,
  describe,
  isBiliUrl,
  messageCenterUrl,
  parseDm,
  parseFeed,
  parseStored,
  totalOf,
  unreadSections,
} from '../../model/biliUnread'

// 和 B站网页版接口现在返回的样子一样（字段多出来的不影响）
const feedOk = {
  code: 0,
  message: '0',
  ttl: 1,
  data: { at: 1, chat: 0, coin: 0, danmu: 0, favorite: 0, like: 3, recv_like: 3, recv_reply: 2, reply: 2, sys_msg: 1, sys_msg_style: 1, up: 0 },
}
const dmOk = {
  code: 0,
  msg: '0',
  message: '0',
  data: { unfollow_unread: 7, follow_unread: 4, unfollow_push_msg: 0, dustbin_push_msg: 0, dustbin_unread: 0, biz_msg_unfollow_unread: 0, biz_msg_follow_unread: 0, custom_unread: 0 },
}
const loggedOut = { code: -101, message: '账号未登录', ttl: 1 }

group('B站未读', () => {
  it('读出消息中心和私信的数字，陌生人私信不算', () => {
    const feed = parseFeed(feedOk)
    const dm = parseDm(dmOk)
    expect(feed).toEqual({ kind: 'ok', counts: { reply: 2, at: 1, like: 3, system: 1, up: 0 } })
    expect(dm).toEqual({ kind: 'ok', dm: 4 })
    const result = combine(feed, dm, null, 1000)
    expect(result).toEqual({ counts: { reply: 2, at: 1, like: 3, system: 1, up: 0, dm: 4 }, total: 11, checkedAt: 1000 })
  })

  it('没登录时不显示', () => {
    expect(parseFeed(loggedOut)).toEqual({ kind: 'loggedOut' })
    expect(parseDm(loggedOut)).toEqual({ kind: 'loggedOut' })
    expect(combine({ kind: 'loggedOut' }, { kind: 'loggedOut' }, null, 0)).toBeNull()
  })

  it('接口改了样子或者出错时保持原样，不编数字', () => {
    expect(parseFeed({ code: 0, data: { total: 5 } })).toEqual({ kind: 'error' })
    expect(parseFeed({ code: -412, message: '请求被拦截' })).toEqual({ kind: 'error' })
    expect(parseFeed('<html>')).toEqual({ kind: 'error' })
    expect(parseFeed(null)).toEqual({ kind: 'error' })
    expect(parseDm({ code: 0, data: { something: 1 } })).toEqual({ kind: 'error' })
    expect(combine({ kind: 'error' }, { kind: 'ok', dm: 1 }, null, 0)).toBe('keep')
  })

  it('奇怪的值当 0', () => {
    const feed = parseFeed({ code: 0, data: { reply: '5', at: -1, like: NaN, sys_msg: 2.7, up: null } })
    expect(feed).toEqual({ kind: 'ok', counts: { reply: 0, at: 0, like: 0, system: 2, up: 0 } })
  })

  it('只有私信接口出错时沿用上一次的私信数', () => {
    const previous = combine(parseFeed(feedOk), parseDm(dmOk), null, 0)
    if (!previous || previous === 'keep') throw new Error('unexpected')
    const next = combine(parseFeed(feedOk), { kind: 'error' }, previous, 1)
    expect(next !== 'keep' && next?.counts.dm).toBe(4)
  })

  it('存下来的数字读回来时重新算总数', () => {
    expect(parseStored({ counts: { reply: 1, dm: 2 }, total: 999, checkedAt: 5 })).toEqual({
      counts: { reply: 1, at: 0, like: 0, system: 0, up: 0, dm: 2 },
      total: 3,
      checkedAt: 5,
    })
    expect(parseStored(null)).toBeNull()
    expect(parseStored({ total: 3 })).toBeNull()
  })

  it('认得出 B站的快捷方式', () => {
    expect(isBiliUrl('https://www.bilibili.com/')).toBe(true)
    expect(isBiliUrl('https://bilibili.com')).toBe(true)
    expect(isBiliUrl('https://space.bilibili.com/123')).toBe(true)
    expect(isBiliUrl('https://notbilibili.com/')).toBe(false)
    expect(isBiliUrl('https://bilibili.com.evil.example/')).toBe(false)
    expect(isBiliUrl('chrome://newtab')).toBe(false)
    expect(isBiliUrl('')).toBe(false)
  })

  it('数字和去处', () => {
    expect(badgeText(7)).toBe('7')
    expect(badgeText(100)).toBe('99+')
    const zero = { reply: 0, at: 0, like: 0, system: 0, up: 0, dm: 0 }
    expect(totalOf(zero)).toBe(0)
    expect(messageCenterUrl({ ...zero, reply: 1, dm: 3 })).toBe('https://message.bilibili.com/#/reply')
    expect(messageCenterUrl({ ...zero, dm: 3, like: 2 })).toBe('https://message.bilibili.com/#/whisper')
    expect(messageCenterUrl({ ...zero, like: 2 })).toBe('https://message.bilibili.com/#/love')
    expect(messageCenterUrl({ ...zero, system: 1 })).toBe('https://message.bilibili.com/#/system')
    expect(describe({ ...zero, reply: 2, dm: 1 })).toBe('B站未读：回复 2 · 私信 1。点这里打开消息中心')
    expect(describe(zero)).toBe('')
  })
})

group('B站未读分成几类', () => {
  const none = { reply: 0, at: 0, like: 0, system: 0, up: 0, dm: 0 }
  const listed = (counts: Partial<typeof none>) => unreadSections({ ...none, ...counts }).map((s) => `${s.name} ${s.count} ${s.url.split('#')[1]}`)

  it('只列有未读的，各去各的一栏', () => {
    expect(listed({})).toEqual([])
    expect(listed({ reply: 3, dm: 1 })).toEqual(['回复 3 /reply', '私信 1 /whisper'])
    expect(listed({ reply: 1, at: 2, dm: 3, like: 4, system: 5, up: 6 })).toEqual([
      '回复 1 /reply',
      '@我的 2 /at',
      '私信 3 /whisper',
      '赞 4 /love',
      '系统通知 5 /system',
      'UP主小助手 6 /whisper',
    ])
  })

  it('点图标上的数字还是去最该看的那一栏', () => {
    const goes = (counts: Partial<typeof none>) => messageCenterUrl({ ...none, ...counts }).split('/').at(-1)
    expect(goes({ like: 1, up: 1 })).toBe('whisper')
    expect(goes({ system: 1, like: 1 })).toBe('love')
    expect(goes({ at: 1, dm: 9 })).toBe('at')
    expect(goes({})).toBe('')
  })
})
