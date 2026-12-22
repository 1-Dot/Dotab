import { describe, expect, it } from 'vitest'
import { moveSubLink, revertMove, shortcutFromSubLink, takeInShortcut, takeOutSubLink } from '../subLinkMoves'
import { presetSubLinks, subLinksOf } from '../../data/subLinks'
import type { Shortcut } from '../shortcuts'

const gh: Shortcut = { id: 'gh', name: 'GitHub', url: 'https://github.com', customFavicon: 'data:gh' }
const repo: Shortcut = { id: 'repo', name: 'Dotab', url: 'https://github.com/1-Dot/Dotab', customFavicon: 'data:repo' }
const yt: Shortcut = { id: 'yt', name: 'YouTube', url: 'https://www.youtube.com' }
const list = [gh, repo, yt]
const names = (s: Shortcut | undefined) => subLinksOf(s!).map((l) => l.name)
const find = (all: Shortcut[], id: string) => all.find((s) => s.id === id)
const link = presetSubLinks(gh.url)[0]

describe('shortcutFromSubLink', () => {
  it('keeps the name and, on the same host, the icon', () => {
    expect(shortcutFromSubLink(gh, link, 'new')).toEqual({ id: 'new', name: '通知', url: link.url, customFavicon: 'data:gh' })
    const google: Shortcut = { id: 'g', name: 'Google', url: 'https://www.google.com', customFavicon: 'data:g' }
    expect(shortcutFromSubLink(google, { name: '文档', url: 'https://docs.google.com/' }, 'new').customFavicon).toBeUndefined()
  })
})

describe('takeOutSubLink', () => {
  const made = shortcutFromSubLink(gh, link, 'new')
  it('puts the new shortcut where it was dropped and takes the page out of the menu', () => {
    const next = takeOutSubLink(list, 'gh', link, made, ['gh', 'repo', 'new', 'yt'])
    expect(next.map((s) => s.id)).toEqual(['gh', 'repo', 'new', 'yt'])
    expect(names(find(next, 'gh'))).toEqual(['拉取请求', '议题'])
    expect(takeOutSubLink(list, 'gh', link, made, ['gh', 'repo', 'yt', 'new']).map((s) => s.id)).toEqual(['gh', 'repo', 'yt', 'new'])
  })
  it('keeps shortcuts that appeared or left while dragging', () => {
    const extra: Shortcut = { id: 'z', name: 'Z', url: 'https://z.com' }
    const next = takeOutSubLink([gh, yt, extra], 'gh', link, made, ['gh', 'repo', 'new', 'yt'])
    expect(next.map((s) => s.id)).toEqual(['gh', 'new', 'yt', 'z'])
  })
  it('leaves an empty list, not the presets, after the last one goes', () => {
    const one: Shortcut = { ...gh, subLinks: [link] }
    expect(find(takeOutSubLink([one], 'gh', link, made, ['gh', 'new']), 'gh')!.subLinks).toEqual([])
  })
})

describe('takeInShortcut', () => {
  it('appends after the presets and removes the icon', () => {
    const next = takeInShortcut(list, 'gh', 'repo')
    expect(next.map((s) => s.id)).toEqual(['gh', 'yt'])
    expect(names(find(next, 'gh'))).toEqual(['通知', '拉取请求', '议题', 'Dotab'])
    expect(find(next, 'gh')!.customFavicon).toBe('data:gh')
  })
  it('brings along sub-pages the shortcut had of its own, without repeats', () => {
    const own: Shortcut = { ...repo, subLinks: [{ name: '议题', url: 'https://github.com/issues' }, { name: 'Actions', url: 'https://github.com/1-Dot/Dotab/actions' }] }
    expect(names(find(takeInShortcut([gh, own], 'gh', 'repo'), 'gh'))).toEqual(['通知', '拉取请求', '议题', 'Dotab', 'Actions'])
  })
  it('does not add a page twice, and goes back to the presets when they match', () => {
    const without = takeOutSubLink([gh], 'gh', { name: '议题', url: 'https://github.com/issues' }, { id: 'i', name: '议题', url: 'https://github.com/issues' }, ['gh', 'i'])
    const back = takeInShortcut(without, 'gh', 'i')
    expect(back).toHaveLength(1)
    expect(back[0].subLinks).toBeUndefined()
    const dup: Shortcut = { id: 'n', name: '通知', url: 'https://github.com/notifications/' }
    expect(names(takeInShortcut([gh, dup], 'gh', 'n')[0])).toEqual(['通知', '拉取请求', '议题'])
  })
})

describe('moveSubLink', () => {
  it('moves a page between two icons of a site', () => {
    const next = moveSubLink([gh, { ...repo, subLinks: [] }], 'gh', 'repo', link)
    expect(names(find(next, 'gh'))).toEqual(['拉取请求', '议题'])
    expect(names(find(next, 'repo'))).toEqual(['通知'])
  })
})

describe('revertMove', () => {
  it('brings a taken-in icon back to its place with its own icon', () => {
    const after = takeInShortcut(list, 'gh', 'repo')
    expect(revertMove(after, list, ['gh', 'repo'])).toEqual(list)
  })
  it('removes a dragged-out shortcut and puts the page back', () => {
    const made = shortcutFromSubLink(gh, link, 'new')
    const after = takeOutSubLink(list, 'gh', link, made, ['new', 'gh', 'repo', 'yt'])
    expect(revertMove(after, list, ['gh', 'new'])).toEqual(list)
  })
  it('keeps other changes made in between', () => {
    const after = takeInShortcut(list, 'gh', 'repo')
    const later = after.map((s) => (s.id === 'yt' ? { ...s, name: 'YT' } : s))
    expect(revertMove(later, list, ['gh', 'repo']).map((s) => s.name)).toEqual(['GitHub', 'Dotab', 'YT'])
  })
})
