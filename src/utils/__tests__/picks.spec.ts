import { describe, expect, it } from 'vitest'
import { forgetPicks, parsePicks, pickBoost, pickCandidates, recordPick } from '../suggest/picks'
import { buildRows, findAutofill, rankUrls, type UrlCandidate } from '../suggest/rank'

const now = Date.UTC(2026, 11, 13)
const day = 24 * 3600 * 1000

describe('remembered picks', () => {
  it('records what you picked for what you typed, counting repeats', () => {
    let list = recordPick([], 'GH ', 'https://github.com/', 'GitHub', now)
    list = recordPick(list, 'gh', 'https://github.com', '', now + 1)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ text: 'gh', hits: 2, title: 'GitHub', last: now + 1 })
    expect(recordPick(list, '', 'https://x.com/', '', now)).toBe(list)
    expect(recordPick(list, 'x', 'chrome://settings', '', now)).toBe(list)
    expect(recordPick(list, 'a'.repeat(80), 'https://x.com/', '', now)).toBe(list)
  })

  it('boosts a page when what you type starts what you typed before', () => {
    const list = recordPick([], 'gh', 'https://github.com/', 'GitHub', now)
    expect(pickBoost(list, 'g', 'https://github.com/', now)).toBeGreaterThan(0)
    expect(pickBoost(list, 'gh', 'https://github.com/', now)).toBeGreaterThan(pickBoost(list, 'g', 'https://github.com/', now))
    expect(pickBoost(list, 'gx', 'https://github.com/', now)).toBe(0)
    expect(pickBoost(list, 'gh', 'https://gitlab.com/', now)).toBe(0)
    expect(pickBoost(list, 'gh', 'https://github.com/', now + 300 * day)).toBeLessThan(pickBoost(list, 'gh', 'https://github.com/', now))
  })

  it('puts the picked page first even when gh is not in its title or address', () => {
    const picks = recordPick([], 'gh', 'https://github.com/', 'GitHub', now)
    const list: UrlCandidate[] = [
      { url: 'https://ghost.org/', title: 'Ghost', source: 'history', visitCount: 30, typedCount: 2, lastVisit: now },
      ...pickCandidates(picks, 'gh'),
    ]
    const boost = (url: string) => pickBoost(picks, 'gh', url, now)
    const rows = buildRows('gh', rankUrls('gh', list, now, boost), [{ kind: 'search', text: 'ghibli' }])
    expect(rows[0]).toMatchObject({ kind: 'url', url: 'https://github.com/', picked: true })
  })

  it('autofills the picked page over a busier one', () => {
    const picks = recordPick([], 'git', 'https://gitlab.com/1-Dot', '', now)
    const list: UrlCandidate[] = [
      { url: 'https://github.com/', title: 'GitHub', source: 'history', visitCount: 40, typedCount: 3 },
      { url: 'https://gitlab.com/1-Dot', title: '', source: 'pick' },
    ]
    expect(findAutofill('gi', list, (url) => pickBoost(picks, 'gi', url, now))).toEqual({
      text: 'gitlab.com/1-Dot',
      url: 'https://gitlab.com/1-Dot',
    })
  })

  it('forgets a page and ignores junk when loading', () => {
    const list = recordPick(recordPick([], 'gh', 'https://github.com/', '', now), 'gl', 'https://gitlab.com/', '', now)
    expect(forgetPicks(list, 'http://www.github.com').map((e) => e.text)).toEqual(['gl'])
    expect(parsePicks([{ text: 'a', url: 'javascript:1' }, { text: 'B', url: 'https://b.com/', hits: -3 }, 5, null])).toEqual([
      { text: 'b', url: 'https://b.com/', title: '', hits: 1, last: 0 },
    ])
  })
})
