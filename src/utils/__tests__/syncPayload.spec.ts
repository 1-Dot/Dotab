import { describe, expect, it } from 'vitest'
import { buildPayload, mergePayload, splitChunks } from '../syncPayload'
import { parseSettings } from '../../stores/settings'

const settings = parseSettings({
  greetingMessage: '{time}好，1Dot',
  avatarUrl: 'data:image/png;base64,AAA',
  backgroundLight: { type: 'image', value: 'data:image/jpeg;base64,BBB' },
  backgroundDark: { type: 'color', value: '#202124' },
  accent: 'teal',
})

describe('sync payload', () => {
  it('leaves local images out', () => {
    const payload = buildPayload(settings, [
      { id: 'a', name: 'GitHub', url: 'https://github.com', customFavicon: 'data:image/png;base64,CCC' },
      { id: 'b', name: 'X', url: 'https://x.com', customFavicon: 'https://x.com/icon.png' },
    ])
    expect(payload.settings.avatarUrl).toBeUndefined()
    expect(payload.settings.backgroundLight).toBeUndefined()
    expect(payload.settings.backgroundDark).toEqual({ type: 'color', value: '#202124' })
    expect(payload.shortcuts[0].customFavicon).toBeUndefined()
    expect(payload.shortcuts[1].customFavicon).toBe('https://x.com/icon.png')
  })

  it('每个快捷方式的搜索网址跟着同步，不对的当没设过', () => {
    const list = [
      { id: 'a', name: 'GitHub', url: 'https://github.com', search: 'https://github.com/search?type=code&q={query}' },
      { id: 'b', name: 'X', url: 'https://x.com', search: '' },
      { id: 'c', name: 'A', url: 'https://a.com', search: 'javascript:alert({query})' },
      { id: 'd', name: 'B', url: 'https://b.com' },
    ]
    const remote = JSON.parse(JSON.stringify(buildPayload(settings, list)))
    const { search: _bad, ...clean } = list[2]
    expect(mergePayload(remote, settings, []).shortcuts).toEqual([list[0], list[1], clean, list[3]])
  })

  it('keeps this computer images when merging', () => {
    const remote = buildPayload({ ...settings, accent: 'sakura' }, [
      { id: 'a', name: 'GitHub', url: 'https://github.com' },
      { id: 'c', name: 'New', url: 'https://example.com' },
    ])
    const merged = mergePayload(remote, settings, [
      { id: 'a', name: 'GitHub', url: 'https://github.com', customFavicon: 'data:image/png;base64,CCC' },
    ])
    expect(merged.settings.accent).toBe('sakura')
    expect(merged.settings.avatarUrl).toBe('data:image/png;base64,AAA')
    expect(merged.settings.backgroundLight.value).toBe('data:image/jpeg;base64,BBB')
    expect(merged.shortcuts.map((s) => s.id)).toEqual(['a', 'c'])
    expect(merged.shortcuts[0].customFavicon).toBe('data:image/png;base64,CCC')
  })

  it('syncs the read-later shelf and keeps local when the remote has none', () => {
    const item = { id: 'r1', url: 'https://example.com/a', title: 'A', addedAt: 1 }
    const local = { id: 'r2', url: 'https://example.com/b', title: 'B', addedAt: 2 }
    const remote = buildPayload(settings, [], [item])
    expect(remote.readLater).toEqual([item])
    expect(mergePayload(remote, settings, [], [local]).readLater).toEqual([item])
    const empty = buildPayload(settings, [], [])
    expect(mergePayload(empty, settings, [], [local]).readLater).toEqual([])
    const old = { v: 1 as const, settings: {}, shortcuts: [] }
    expect(mergePayload(old, settings, [], [local]).readLater).toEqual([local])
  })

  it('splits and joins chunks', () => {
    const text = 'x'.repeat(5000)
    const chunks = splitChunks(text, 2400)
    expect(chunks.length).toBe(3)
    expect(chunks.join('')).toBe(text)
  })
})
