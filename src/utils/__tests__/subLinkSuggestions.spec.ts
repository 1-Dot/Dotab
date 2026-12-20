import { describe, expect, it } from 'vitest'
import { rankSubLinkSuggestions, type PageVisit } from '../subLinkSuggestions'

const NOW = Date.UTC(2026, 11, 20)
const v = (url: string, visitCount: number, extra: Partial<PageVisit> = {}): PageVisit => ({
  url,
  title: '',
  visitCount,
  typedCount: 0,
  lastVisit: NOW - 30 * 86400e3,
  ...extra,
})

const gh = { url: 'https://github.com', name: 'GitHub' }

describe('rankSubLinkSuggestions', () => {
  it('ranks the site’s frequent pages and leaves out other sites', () => {
    const out = rankSubLinkSuggestions(
      gh,
      [
        v('https://github.com/notifications', 30, { title: 'Notifications · GitHub' }),
        v('https://github.com/1-Dot/Dotab', 12, { title: 'GitHub - 1-Dot/Dotab: new tab' }),
        v('https://example.com/a', 99),
        v('https://github.com/some/repo/issues/12', 1),
      ],
      [],
      { now: NOW },
    )
    expect(out.map((x) => x.name)).toEqual(['Notifications', '1-Dot/Dotab'])
  })

  it('skips the shortcut itself, existing rows, search results and sign-in pages', () => {
    const out = rankSubLinkSuggestions(
      gh,
      [
        v('https://github.com/', 50),
        v('https://github.com/pulls', 20),
        v('https://github.com/search?q=vue', 20),
        v('https://github.com/login?return_to=x', 20),
        v('https://github.com/stars', 5),
      ],
      ['https://github.com/pulls/'],
      { now: NOW },
    )
    expect(out.map((x) => x.url)).toEqual(['https://github.com/stars'])
  })

  it('merges tracking-param and hash variants and keeps open tabs', () => {
    const out = rankSubLinkSuggestions(
      { url: 'https://www.bilibili.com', name: 'B站' },
      [
        v('https://www.bilibili.com/watchlater/?spm_id_from=333', 3, { title: '稍后再看_哔哩哔哩_bilibili' }),
        v('https://www.bilibili.com/watchlater/#/list', 3),
        v('https://space.bilibili.com/123', 0, { open: true, title: '某人的个人空间_哔哩哔哩_bilibili' }),
      ],
      [],
      { now: NOW },
    )
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({ name: '稍后再看', url: 'https://www.bilibili.com/watchlater/' })
    expect(out[1]).toMatchObject({ open: true })
  })

  it('caps the count', () => {
    const visits = Array.from({ length: 20 }, (_, i) => v(`https://github.com/p${i}`, 5 + i))
    expect(rankSubLinkSuggestions(gh, visits, [], { now: NOW, max: 6 })).toHaveLength(6)
  })
})
