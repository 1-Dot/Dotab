import { describe, expect, it } from 'vitest'
import { findCompletion } from '../completion'

const shortcuts = [
  { id: '1', name: 'GitHub', url: 'https://github.com' },
  { id: '2', name: 'bilibili', url: 'https://www.bilibili.com' },
  { id: '3', name: '我的博客', url: 'https://blog.example.dev' },
]

describe('findCompletion', () => {
  it('completes a shortcut name and offers site search', () => {
    const m = findCompletion('bi', shortcuts)
    expect(m?.shortcut?.name).toBe('bilibili')
    expect(m?.rest).toBe('libili')
    expect(m?.site?.name).toBe('bilibili')
  })

  it('keeps the typed casing and matches case-insensitively', () => {
    expect(findCompletion('GIT', shortcuts)?.rest).toBe('Hub')
  })

  it('matches one Chinese character but needs two letters', () => {
    expect(findCompletion('我', shortcuts)?.shortcut?.id).toBe('3')
    expect(findCompletion('g', shortcuts)).toBeNull()
  })

  it('falls back to the domain, then to built-in search sites', () => {
    const byHost = findCompletion('blog.ex', shortcuts)
    expect(byHost?.shortcut?.id).toBe('3')
    expect(byHost?.rest).toBe('')
    const site = findCompletion('zhih', shortcuts)
    expect(site?.shortcut).toBeNull()
    expect(site?.site?.name).toBe('知乎')
    expect(findCompletion('知', shortcuts)?.site?.name).toBe('知乎')
  })

  it('跟着快捷方式自己的搜索网址走，关掉的不给站内搜索', () => {
    const own = [
      { ...shortcuts[0], search: 'https://github.com/search?type=code&q={query}' },
      { ...shortcuts[1], search: '' },
      { ...shortcuts[2], search: 'https://blog.example.dev/?s={query}' },
      { id: '4', name: '问答', url: 'https://www.zhihu.com', search: 'https://www.zhihu.com/search?type=people&q={query}' },
    ]
    expect(findCompletion('git', own)?.site?.urlTemplate).toBe(own[0].search)
    expect(findCompletion('bi', own)).toMatchObject({ shortcut: { id: '2' }, site: null })
    expect(findCompletion('我', own)?.site).toEqual({ name: '我的博客', urlTemplate: own[2].search })
    expect(findCompletion('知', own)).toMatchObject({ shortcut: null, site: { name: '问答', urlTemplate: own[3].search } })
  })

  it('ignores sentences and unknown words', () => {
    expect(findCompletion('bi li', shortcuts)).toBeNull()
    expect(findCompletion('qqqqzz', shortcuts)).toBeNull()
    expect(findCompletion('', shortcuts)).toBeNull()
  })
})
