import { describe, expect, it } from 'vitest'
import type { SuggestionRow } from '../../utils/suggest/rank'
import { keyCommand, submitCommand, type BoxView } from '../boxKeys'

const base: BoxView = {
  text: '', sites: 0, composing: false, listOpen: false, rows: [], selected: -1, fill: null, fillUntouched: false, ghost: '',
  completion: null, shortcut: null, keywordSite: null, extraSite: null, smart: null, pick: { color: 0, char: 1, media: 0 }, jump: null,
  clipOpen: false, qrTarget: null, qrOpen: false,
}
// 按键写成 Ctrl+Enter 这样
const press = (keys: string, view: Partial<BoxView> = {}) => {
  const parts = keys.split('+')
  const key = parts.pop()!
  const [ctrl, shift, alt, meta] = ['Ctrl', 'Shift', 'Alt', 'Meta'].map((m) => parts.includes(m))
  return keyCommand({ key, ctrl, shift, alt, meta }, { ...base, ...view })
}

const search: SuggestionRow = { kind: 'search', key: 's:a', text: 'a' }
const page: SuggestionRow = {
  kind: 'url', key: 'u:b', url: 'https://b.com/', title: 'B', source: 'history', inHistory: true, picked: false, bookmarked: false, score: 1,
}
const fill = { typed: 'gi', full: 'github.com', url: 'https://github.com/' }
const shortcut = { id: 'yt', name: 'YouTube', url: 'https://youtube.com/' }
const jump = { url: 'https://github.com/a/b', label: 'GitHub 仓库', target: 'a/b', sure: true }
const link = { kind: 'link', href: 'https://x.com/', short: 'x.com', onlyLink: false } as const
const site = { name: 'YouTube', urlTemplate: 'https://y/{query}' }

describe('回车：从上到下第一条说了算', () => {
  // 什么都占着的时候，按优先级一层层拿掉，看轮到谁
  const all: Partial<BoxView> = {
    text: 'a/b', listOpen: true, rows: [search, page], selected: 1, fill, jump, smart: { kind: 'calc', value: '7' }, shortcut,
  }
  it.each([
    ['选中的推荐', {}, { do: 'row', row: page, newTab: false, foreground: false }],
    ['补出来的网址', { selected: -1 }, { do: 'go', url: fill.url, newTab: false, typed: 'gi' }],
    ['编号直达', { selected: -1, fill: null }, { do: 'row', row: { kind: 'jump', key: '', url: jump.url, label: '', target: '' }, newTab: false, foreground: false }],
    ['智能提示', { selected: -1, fill: null, jump: null }, { do: 'smart', action: { type: 'copy', text: '7' }, newTab: false }],
    ['快捷方式', { selected: -1, fill: null, jump: null, smart: null }, { do: 'shortcut', shortcut, newTab: false }],
    ['搜索', { selected: -1, fill: null, jump: null, smart: null, shortcut: null }, { do: 'web', query: 'a/b', newTab: false }],
  ] as const)('%s', (_name, less, command) => {
    expect(press('Enter', { ...all, ...less })).toEqual(command)
  })

  it('Ctrl+回车补成网址，只算你打的字；有标签时不补', () => {
    expect(press('Ctrl+Enter', { text: 'github.com', fill })).toEqual({ do: 'go', url: 'https://www.gi.com', newTab: false })
    expect(press('Ctrl+Shift+Enter', { text: 'gi' })).toEqual({ do: 'go', url: 'https://www.gi.com', newTab: true })
    expect(press('Ctrl+Enter', { text: 'gi', sites: 1 })).toEqual({ do: 'sites', query: 'gi', newTab: false })
  })

  it('选中的推荐：Shift 在后台，Alt 和 ⌘ 在前台', () => {
    const view = { text: 'a', rows: [search], selected: 0 }
    expect(press('Shift+Enter', view)).toMatchObject({ newTab: true, foreground: false })
    expect(press('Alt+Enter', view)).toMatchObject({ newTab: true, foreground: true })
    expect(press('Meta+Enter', view)).toMatchObject({ newTab: true, foreground: true })
  })

  it('Shift+回车：不直达、不开链接，就搜这些字', () => {
    expect(press('Shift+Enter', { text: 'a/b', jump })).toEqual({ do: 'web', query: 'a/b', newTab: false })
    expect(press('Shift+Enter', { text: '看 x.com', smart: link })).toEqual({ do: 'web', query: '看 x.com', newTab: false })
    expect(press('Enter', { text: '看 x.com', smart: link })).toMatchObject({ do: 'smart', action: { type: 'open' } })
  })

  it('没把握的编号照常搜索', () => {
    expect(press('Enter', { text: 'a/b', jump: { ...jump, sure: false } })).toEqual({ do: 'web', query: 'a/b', newTab: false })
  })

  it('空框：有刚复制的链接就打开，没有就什么也不做', () => {
    expect(press('Enter', { clipOpen: true })).toEqual({ do: 'clip', newTab: false })
    expect(press('Enter')).toEqual({ do: 'nothing' })
    expect(press('Enter', { text: '?' })).toEqual({ do: 'nothing' })
  })

  it('点搜索按钮走同一条路，只是不看选中的推荐和编号', () => {
    const plain = { newTab: false, asText: false }
    expect(submitCommand({ ...base, text: 'github.com', fill }, plain)).toMatchObject({ do: 'go', url: fill.url })
    expect(submitCommand({ ...base, text: 'example.com' }, plain)).toEqual({ do: 'go', url: 'https://example.com', newTab: false, typed: 'example.com' })
  })
})

describe('Tab：从上到下第一条说了算', () => {
  const all: Partial<BoxView> = {
    text: 'yt', smart: { kind: 'calc', value: '7' }, keywordSite: site, extraSite: { ...site, name: '别的' },
    completion: { shortcut: null, rest: '', site: { pattern: 'r', name: 'Reddit', urlTemplate: 'https://r/{query}' } }, qrTarget: 'https://a.com/',
  }
  it.each([
    ['智能提示', {}, { do: 'smart', action: { type: 'fill', text: '7' }, newTab: false }],
    ['关键词', { smart: null }, { do: 'addSite', site, clear: false }],
    ['再加一个标签', { smart: null, keywordSite: null }, { do: 'addSite', site: { ...site, name: '别的' }, clear: true }],
    ['补全到的站', { smart: null, keywordSite: null, extraSite: null }, { do: 'addSite', site: { name: 'Reddit', urlTemplate: 'https://r/{query}' }, clear: false }],
    ['二维码', { smart: null, keywordSite: null, extraSite: null, completion: null }, { do: 'qr', open: true }],
    ['照常移走焦点', { smart: null, keywordSite: null, extraSite: null, completion: null, qrTarget: null }, null],
  ] as const)('%s', (_name, less, command) => {
    expect(press('Tab', { ...all, ...less })).toEqual(command)
  })

  it('Shift+Tab、Ctrl+Tab 不管；会打开快捷方式时不出二维码', () => {
    expect(press('Shift+Tab', all)).toBe(null)
    expect(press('Ctrl+Tab', all)).toBe(null)
    expect(press('Tab', { text: 'a.com', qrTarget: 'https://a.com/', shortcut })).toBe(null)
  })
})

describe('Esc 一次退一步', () => {
  const all: Partial<BoxView> = { text: 'yt', rows: [search], selected: 0, fillUntouched: true, qrOpen: true, ghost: 'x', sites: 1 }
  it.each([
    [{}, { do: 'preview', index: -1 }],
    [{ selected: -1 }, { do: 'dropFill' }],
    [{ selected: -1, fillUntouched: false }, { do: 'qr', open: false }],
    [{ selected: -1, fillUntouched: false, qrOpen: false }, { do: 'dismiss' }],
    [{ selected: -1, fillUntouched: false, qrOpen: false, ghost: '' }, { do: 'clearSites' }],
    [{ selected: -1, fillUntouched: false, qrOpen: false, ghost: '', sites: 0 }, { do: 'set', text: '' }],
    [{ selected: -1, fillUntouched: false, qrOpen: false, ghost: '', sites: 0, text: '' }, { do: 'blur' }],
  ] as const)('%j', (less, command) => {
    expect(press('Escape', { ...all, ...less })).toEqual(command)
  })
})

describe('推荐列表', () => {
  const list = { text: 'x', listOpen: true, rows: [search, page] }

  it('↑↓ 绕圈，中间经过你打的字；预览时 Tab 也一样', () => {
    const go = (key: string, selected: number) => press(key, { ...list, selected })
    expect([-1, 0, 1].map((i) => go('ArrowDown', i))).toEqual([0, 1, -1].map((index) => ({ do: 'preview', index })))
    expect([-1, 1, 0].map((i) => go('ArrowUp', i))).toEqual([1, 0, -1].map((index) => ({ do: 'preview', index })))
    expect([go('Tab', 0), go('Shift+Tab', 0)]).toEqual([1, -1].map((index) => ({ do: 'preview', index })))
    expect([go('Tab', -1), go('Ctrl+ArrowDown', -1)]).toEqual([null, null])
  })

  it('Shift+Delete 只删得掉浏览记录和选过的', () => {
    expect(press('Shift+Delete', { ...list, selected: 1 })).toEqual({ do: 'remove', row: page })
    expect(press('Shift+Delete', { ...list, selected: 0 })).toBe(null)
    expect(press('Delete', { ...list, selected: 1 })).toBe(null)
  })
})

describe('其他键', () => {
  it('灰字：→ 收下，退格和 Delete 先收起', () => {
    const view = { text: 'yo', ghost: 'uTube', shortcut }
    expect(press('ArrowRight', view)).toEqual({ do: 'set', text: 'YouTube' })
    expect(press('Shift+ArrowRight', view)).toBe(null)
    expect(press('Backspace', view)).toEqual({ do: 'dismiss' })
    expect(press('Delete', view)).toEqual({ do: 'dismiss' })
  })

  it('空框退格去掉最后一个标签；空框 ↓ 去快捷方式', () => {
    expect(press('Backspace', { sites: 1 })).toEqual({ do: 'popSite' })
    expect(press('Backspace', { sites: 1, text: 'a' })).toBe(null)
    expect(press('Backspace')).toBe(null)
    expect(press('ArrowDown')).toEqual({ do: 'grid' })
    expect(press('ArrowDown', { sites: 1 })).toBe(null)
  })

  it('组字中什么键都不管', () => {
    for (const key of ['Enter', 'Escape', 'Tab', 'ArrowDown', 'Backspace']) expect(press(key, { composing: true, text: 'a', ghost: 'b' })).toBe(null)
  })
})
