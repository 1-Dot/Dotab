import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { MAX_SITE_SEARCH, useUiStore } from '../ui'
import { useToastStore } from '../toast'

describe('isAnyModalOpen', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('四种对话框任一打开都算', () => {
    const ui = useUiStore()
    expect(ui.isAnyModalOpen).toBe(false)
    ui.openAddShortcutModal()
    expect(ui.isAnyModalOpen).toBe(true)
    ui.closeAddShortcutModal()
    ui.openSettingsModal()
    expect(ui.isAnyModalOpen).toBe(true)
    ui.closeSettingsModal()
    ui.openLensModal()
    expect(ui.isAnyModalOpen).toBe(true)
    ui.closeLensModal()
    ui.openSubLinksModal('a')
    expect(ui.isAnyModalOpen).toBe(true)
    ui.closeSubLinksModal()
    expect(ui.isAnyModalOpen).toBe(false)
  })
})

describe('several site search tags', () => {
  const yt = { name: 'YouTube', urlTemplate: 'https://www.youtube.com/results?search_query={query}' }
  const bili = { name: 'bilibili', urlTemplate: 'https://search.bilibili.com/all?keyword={query}', origin: 'b' }

  it('stacks tags in order and skips a site that is already there', () => {
    setActivePinia(createPinia())
    const ui = useUiStore()
    expect(ui.activateSiteSearch(bili)).toBe(true)
    expect(ui.activateSiteSearch(yt)).toBe(true)
    expect(ui.activateSiteSearch({ ...yt })).toBe(true)
    expect(ui.siteSearches.map((s) => s.name)).toEqual(['bilibili', 'YouTube'])
    expect(ui.siteSearchContext?.name).toBe('bilibili')
  })

  it('stops at the cap and says so', () => {
    setActivePinia(createPinia())
    const ui = useUiStore()
    for (let i = 0; i < MAX_SITE_SEARCH; i++) ui.activateSiteSearch({ name: `s${i}`, urlTemplate: `https://s${i}.test/?q={query}` })
    expect(ui.activateSiteSearch(yt)).toBe(false)
    expect(ui.siteSearches).toHaveLength(MAX_SITE_SEARCH)
    expect(useToastStore().current?.message).toContain(String(MAX_SITE_SEARCH))
  })

  it('pops the last tag and removes one by position', () => {
    setActivePinia(createPinia())
    const ui = useUiStore()
    ui.activateSiteSearch(yt)
    ui.activateSiteSearch(bili)
    expect(ui.popSiteSearch()?.origin).toBe('b')
    ui.activateSiteSearch(bili)
    ui.removeSiteSearch(0)
    expect(ui.siteSearches.map((s) => s.name)).toEqual(['bilibili'])
    ui.clearSiteSearch()
    expect(ui.siteSearchContext).toBeNull()
  })
})
