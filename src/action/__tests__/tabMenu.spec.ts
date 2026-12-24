// 268 标签栏右键
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_LATER_DROPPED_KEY, READ_LATER_KEY, SHORTCUTS_KEY } from '../../data/storageKeys'
import { MAX_ITEMS } from '../../model/readLater'
import { countBadge } from '../result'
import { createTabMenu, handleTabMenu, type AddCount } from '../tabMenu'

type Tab = Partial<chrome.tabs.Tab> & { id: number }
let store: Record<string, unknown>
let tabs: Tab[]
let created: { id?: string; contexts?: string[] }[]
const set = vi.fn(async (items: Record<string, unknown>) => void Object.assign(store, items))

const tab = (id: number, url: string, extra: Partial<Tab> = {}): Tab => ({
  id, url, windowId: 1, index: id, highlighted: false, active: false, title: `标题 ${id}`, ...extra,
})
const shown: [AddCount, number | undefined, string][] = []
const click = async (id: number, item: 'dotab-tab-add' | 'dotab-tab-read-later') => {
  shown.length = 0
  const handled = handleTabMenu({ menuItemId: item }, tabs.find((t) => t.id === id) as chrome.tabs.Tab, (...args) => shown.push(args))
  expect(handled).toBe(true)
  await vi.waitFor(() => expect(shown).toHaveLength(1))
  return shown[0]
}
const urls = (key: string) => ((store[key] ?? []) as { url: string }[]).map((item) => item.url)

beforeEach(() => {
  store = {}
  tabs = []
  created = []
  set.mockClear()
  vi.stubGlobal('chrome', {
    contextMenus: { ContextType: { TAB: 'tab' }, create: (item: { id: string; contexts: string[] }) => created.push(item) },
    storage: { local: { get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])), set } },
    tabs: {
      query: async (q: Partial<Tab>) =>
        tabs.filter((t) => Object.entries(q).every(([k, v]) => t[k as keyof Tab] === v)).reverse(),
    },
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('标签栏右键的两项', () => {
  it('只出现在标签上；旧版 Chrome 不认识时不加', () => {
    createTabMenu()
    expect(created.map((c) => c.contexts)).toEqual([['tab'], ['tab']])
    created = []
    chrome.contextMenus.ContextType = { PAGE: 'page' } as unknown as typeof chrome.contextMenus.ContextType
    createTabMenu()
    delete (chrome.contextMenus as { ContextType?: unknown }).ContextType
    createTabMenu()
    expect(created).toEqual([])
  })

  it('别的菜单项不接', () => {
    expect(handleTabMenu({ menuItemId: 'dotab-add' }, tab(1, 'https://a.com/') as chrome.tabs.Tab, () => {})).toBe(false)
  })

  it('选中了几个就一起放进稍后读，按标签栏的顺序，一次写完；结果写在正看着的标签页上', async () => {
    tabs = [
      tab(1, 'https://a.com/1', { highlighted: true, active: true }),
      tab(2, 'https://a.com/2'),
      tab(3, 'https://a.com/3', { highlighted: true }),
      tab(4, 'chrome://settings/', { highlighted: true }),
      tab(5, '', { highlighted: true, pendingUrl: 'https://a.com/5' }),
      tab(6, 'https://a.com/6', { highlighted: true, windowId: 2 }),
    ]
    const [count, on, target] = await click(3, 'dotab-tab-read-later')
    expect(urls(READ_LATER_KEY)).toEqual(['https://a.com/1', 'https://a.com/3', 'https://a.com/5'])
    expect((store[READ_LATER_KEY] as { title: string }[])[0].title).toBe('标题 1')
    expect(set).toHaveBeenCalledTimes(1)
    expect([on, target]).toEqual([1, 'readLater'])
    expect(countBadge(count, 'readLater')).toMatchObject({ text: '3', title: '已放进 Micatab 稍后读 3 个，1 个不是网页' })
  })

  it('右键的是没选中的那个：只放它', async () => {
    tabs = [tab(1, 'https://a.com/1', { highlighted: true, active: true }), tab(2, 'https://a.com/2')]
    const [count] = await click(2, 'dotab-tab-read-later')
    expect(urls(READ_LATER_KEY)).toEqual(['https://a.com/2'])
    expect(countBadge(count, 'readLater')).toMatchObject({ text: '✓', title: '已放进 Micatab 稍后读' })
  })

  it('重复的只放一次，已经有的不动', async () => {
    store[READ_LATER_KEY] = [{ id: 'x', url: 'https://a.com/1', title: 'x', addedAt: 1 }]
    tabs = [1, 2, 2].map((n, i) => tab(i + 1, `https://a.com/${n}`, { highlighted: true, active: i === 0 }))
    const [count] = await click(1, 'dotab-tab-read-later')
    expect(urls(READ_LATER_KEY)).toEqual(['https://a.com/1', 'https://a.com/2'])
    expect(countBadge(count, 'readLater').title).toBe('已放进 Micatab 稍后读 1 个，2 个本来就有')
    const [again] = await click(1, 'dotab-tab-read-later')
    expect(countBadge(again, 'readLater')).toMatchObject({ text: '✓', title: '没有新的：3 个本来就有' })
  })

  it('架子满了：挤掉最早的，挤掉的记下来，几次的攒在一起', async () => {
    store[READ_LATER_KEY] = Array.from({ length: MAX_ITEMS - 1 }, (_, i) => ({ id: `${i}`, url: `https://old.com/${i}`, title: '', addedAt: i }))
    tabs = [1, 2, 3].map((n) => tab(n, `https://a.com/${n}`, { highlighted: true, active: n === 1 }))
    await click(1, 'dotab-tab-read-later')
    expect(urls(READ_LATER_KEY)).toHaveLength(MAX_ITEMS)
    expect(urls(READ_LATER_KEY).slice(-3)).toEqual(['https://a.com/1', 'https://a.com/2', 'https://a.com/3'])
    expect(urls(READ_LATER_DROPPED_KEY)).toEqual(['https://old.com/0', 'https://old.com/1'])
    tabs = [tab(9, 'https://a.com/9', { active: true, highlighted: true })]
    await click(9, 'dotab-tab-read-later')
    expect(urls(READ_LATER_DROPPED_KEY)).toEqual(['https://old.com/0', 'https://old.com/1', 'https://old.com/2'])
  })

  it('选中的比架子还多：放前 30 个，说清楚有几个放不下，不拿新的挤新的', async () => {
    tabs = Array.from({ length: MAX_ITEMS + 5 }, (_, i) => tab(i + 1, `https://a.com/${i}`, { highlighted: true, active: i === 0 }))
    const [count] = await click(1, 'dotab-tab-read-later')
    expect(urls(READ_LATER_KEY)[0]).toBe('https://a.com/0')
    expect(store[READ_LATER_DROPPED_KEY]).toBeUndefined()
    expect(countBadge(count, 'readLater').title).toBe('已放进 Micatab 稍后读 30 个，5 个放不下')
  })

  it('加成快捷方式：平时用网站名，撞名时首页留网站名、其余用标题', async () => {
    store[SHORTCUTS_KEY] = [{ id: 'yt', name: 'YouTube', url: 'https://www.youtube.com', subLinks: [] }]
    tabs = [
      tab(1, 'https://github.com/', { title: 'GitHub', highlighted: true, active: true }),
      tab(2, 'https://github.com/1-Dot/Dotab/issues', { title: 'Issues · 1-Dot/Dotab', highlighted: true }),
      tab(3, 'https://www.youtube.com/@someone', { title: 'Someone - YouTube', highlighted: true }),
      tab(4, 'https://www.zhihu.com/question/1', { title: '一个问题 - 知乎', highlighted: true }),
      tab(5, 'https://www.youtube.com/', { title: 'YouTube', highlighted: true }),
    ]
    const [count] = await click(2, 'dotab-tab-add')
    const list = store[SHORTCUTS_KEY] as { id: string; name: string; url: string }[]
    expect(list[0]).toEqual({ id: 'yt', name: 'YouTube', url: 'https://www.youtube.com', subLinks: [] })
    expect(list.slice(1).map((s) => s.name)).toEqual(['GitHub', 'Issues', 'Someone', '知乎'])
    expect(new Set(list.map((s) => s.id)).size).toBe(5)
    expect(countBadge(count, 'shortcut').title).toBe('已添加到 Micatab 4 个，1 个本来就有')
  })

  it('全都不是网页、存不下时说清楚，什么都不写', async () => {
    tabs = [1, 2].map((n) => tab(n, `chrome://${n}`, { highlighted: true, active: n === 1 }))
    expect(countBadge((await click(1, 'dotab-tab-add'))[0], 'shortcut')).toMatchObject({ text: '!', title: '这些页面都不能添加到 Micatab' })
    expect(set).not.toHaveBeenCalled()
    tabs = [tab(1, 'https://a.com/', { highlighted: true, active: true })]
    set.mockRejectedValueOnce(new Error('quota'))
    expect(countBadge((await click(1, 'dotab-tab-read-later'))[0], 'readLater')).toMatchObject({ text: '!', title: '没能添加，存储空间可能不够' })
  })
})
