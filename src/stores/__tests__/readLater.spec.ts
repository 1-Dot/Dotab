import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { fallbackTitle, MAX_ITEMS, parseReadLater, useReadLaterStore } from '../readLater'
import { titleFromDropHtml } from '../../utils/dropTitle'
import { resetStorageForTests } from '../../utils/storage'

describe('read later', () => {
  beforeEach(() => {
    localStorage.clear()
    resetStorageForTests()
    setActivePinia(createPinia())
  })

  it('adds, skips duplicates and caps the shelf', async () => {
    const store = useReadLaterStore()
    expect((await store.add('https://example.com/a', 'A')).status).toBe('added')
    expect((await store.add('https://example.com/a')).status).toBe('exists')
    expect((await store.add('javascript:alert(1)')).status).toBe('invalid')
    for (let i = 0; i < MAX_ITEMS; i++) await store.add(`https://example.com/${i}`)
    expect(store.items).toHaveLength(MAX_ITEMS)
    expect(store.items[0].url).toBe('https://example.com/0')
  })

  it('removes and restores in place', async () => {
    const store = useReadLaterStore()
    await store.add('https://a.com/')
    await store.add('https://b.com/')
    await store.add('https://c.com/')
    const removed = await store.remove(store.items[1].id)
    expect(store.items.map((i) => i.url)).toEqual(['https://a.com/', 'https://c.com/'])
    await store.restore(removed!.item, removed!.index)
    expect(store.items.map((i) => i.url)).toEqual(['https://a.com/', 'https://b.com/', 'https://c.com/'])
    expect(JSON.parse(localStorage.getItem('dotab-read-later')!)).toHaveLength(3)
  })

  it('drops broken entries when loading', () => {
    expect(
      parseReadLater([{ url: 'https://a.com/' }, { url: 'ftp://x' }, null, { url: 'https://a.com/' }, 'x']).map((i) => i.url),
    ).toEqual(['https://a.com/'])
  })

  it('builds readable titles', () => {
    expect(fallbackTitle('https://www.example.com/')).toBe('example.com')
    expect(fallbackTitle('https://blog.vuejs.org/posts/vue-3-5.html')).toBe('blog.vuejs.org · vue 3 5')
    expect(titleFromDropHtml('<meta charset="utf-8"><a href="https://a.com/x">Hello &amp; <b>world</b></a>', 'https://a.com/x')).toBe(
      'Hello & world',
    )
    expect(titleFromDropHtml('<a href="https://a.com/">https://a.com/</a>', 'https://a.com/')).toBe('')
    expect(titleFromDropHtml('<a href="https://b.com/">https://b.com/</a>', 'https://a.com/')).toBe('')
  })
})
