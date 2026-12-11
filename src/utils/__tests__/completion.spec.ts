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

  it('ignores sentences and unknown words', () => {
    expect(findCompletion('bi li', shortcuts)).toBeNull()
    expect(findCompletion('qqqqzz', shortcuts)).toBeNull()
    expect(findCompletion('', shortcuts)).toBeNull()
  })
})
