import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useUiStore } from '../ui'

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
