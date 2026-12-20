import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import SubLinksModal from '../SubLinksModal.vue'
import { useUiStore } from '../../stores/ui'

const flush = async () => {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

let app: App | null = null
let root: HTMLElement

beforeEach(() => {
  localStorage.setItem('dotab-shortcuts', JSON.stringify([{ id: 'gh', name: 'GitHub', url: 'https://github.com' }]))
  const day = 86400e3
  vi.stubGlobal('chrome', {
    history: {
      search: async () => [
        { url: 'https://github.com/notifications', title: 'Notifications', visitCount: 50, typedCount: 0, lastVisitTime: Date.now() - day },
        { url: 'https://github.com/1-Dot/Dotab', title: 'GitHub - 1-Dot/Dotab: A minimalist new tab page', visitCount: 20, typedCount: 2, lastVisitTime: Date.now() - day },
        { url: 'https://github.com/stars', title: 'Your Stars', visitCount: 4, typedCount: 0, lastVisitTime: Date.now() - 20 * day },
      ],
    },
    tabs: { query: async () => [] },
  })
})

afterEach(() => {
  app?.unmount()
  root?.remove()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('子页面对话框的常去页面', () => {
  it('列出不在上面的常去页面，点一下加成一行', async () => {
    root = document.createElement('div')
    document.body.append(root)
    app = createApp(SubLinksModal)
    const pinia = createPinia()
    app.use(pinia)
    useUiStore(pinia).subLinksShortcutId = 'gh'
    app.mount(root)
    await flush()
    const chips = () => Array.from(root.querySelectorAll('.suggest-chip:not(.chip-leave-active)')).map((c) => c.textContent?.trim())
    // 通知是 GitHub 的预设子页面，已经在上面了（正在退场的那块不算，jsdom 里过渡不会结束）
    expect(chips()).toEqual(['1-Dot/Dotab', 'Your Stars'])
    const before = root.querySelectorAll('.row').length
    ;(root.querySelector('.suggest-chip') as HTMLButtonElement).click()
    await flush()
    expect(root.querySelectorAll('.row').length).toBe(before + 1)
    const inputs = Array.from(root.querySelectorAll<HTMLInputElement>('.row input')).map((i) => i.value)
    expect(inputs.slice(-2)).toEqual(['1-Dot/Dotab', 'https://github.com/1-Dot/Dotab'])
    expect(chips()).toEqual(['Your Stars'])
  })
})
