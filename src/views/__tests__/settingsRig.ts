// 设置的对照测试台：把真的设置面板挂起来，像人一样点开关、选下拉、拖滑块、传图，再看存下了什么、
// 提示了什么。只碰看得见的东西（标题、控件上的字）和浏览器接口，不碰组件内部，
// 所以里面怎么重写，这些测试都不用改。
import { beforeAll, vi } from 'vitest'
import { createApp, h, nextTick, type App } from 'vue'

export interface SettingsRigOptions {
  settings?: Record<string, unknown>
  // 别的存着的东西（收藏、记住的选择）
  stored?: Record<string, unknown>
  // chrome.storage.local 里的（未读数的开关），给了才有扩展接口
  local?: Record<string, unknown>
  // 弹授权框时用户怎么选；默认同意
  grant?: boolean
  // 已经有的权限（网站）
  granted?: string[]
  // 登录过 Google、能同步
  sync?: { enabled?: boolean; lastAt?: number; error?: string }
  // 这一页正在显示的在线壁纸
  wallpaper?: Record<string, unknown>
  dark?: boolean
  // 存不下
  full?: boolean
}

vi.setConfig({ testTimeout: 20_000 })
beforeAll(async () => {
  await import('../SettingsPane.vue')
}, 60_000)

export const entry = (over: Record<string, unknown> = {}) => ({
  source: 'bing',
  id: 'https://img.example/a.jpg',
  cached: false,
  remote: 'https://img.example/a.jpg',
  title: '晨雾',
  copyright: '© 某人',
  location: '黄山',
  link: 'https://img.example/about',
  day: '20261226',
  fallback: false,
  favorite: false,
  ...over,
})

const micro = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve()
}

const textOf = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

let unmount: (() => void) | null = null
export const closeRig = () => {
  unmount?.()
  unmount = null
  document.body.innerHTML = ''
  document.documentElement.className = ''
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
}

export async function mountSettings(options: SettingsRigOptions = {}) {
  vi.resetModules()
  vi.useFakeTimers({
    now: new Date('2026-12-26T04:00:00Z'),
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  })
  document.body.innerHTML = '<div id="app"></div>'
  localStorage.clear()
  localStorage.setItem('dotab-settings', JSON.stringify(options.settings ?? {}))
  for (const [key, value] of Object.entries(options.stored ?? {})) localStorage.setItem(key, JSON.stringify(value))
  if (options.wallpaper) localStorage.setItem('dotab-wallpaper', JSON.stringify(options.wallpaper))

  // --- 浏览器接口：做了什么都记进 log ---
  const log: string[] = []
  const local: Record<string, unknown> = { ...options.local }
  const have = new Set(options.granted ?? [])
  const origins = (p: { origins?: string[] }) => p.origins ?? []
  if (options.local || options.sync || options.grant !== undefined) {
    if (options.sync) local['dotab-sync-state'] = { enabled: false, device: 'test', ...options.sync }
    const quiet = { addListener() {}, removeListener() {} }
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test',
        getManifest: () => ({ version: '9.9.9' }),
        sendMessage: async (message: { type: string; action: string }) => {
          log.push(`后台 ${message.type} ${message.action}`)
          return { ok: true, result: { replaced: false } }
        },
      },
      storage: {
        // 设置和图片照旧走 localStorage：这里只放开关这类小东西
        local: {
          get: async (keys: string | string[]) =>
            Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((k) => k in local).map((k) => [k, local[k]])),
          set: async (items: Record<string, unknown>) => {
            Object.assign(local, items)
            for (const [key, value] of Object.entries(items)) {
              if (key.endsWith('-notify') || key.endsWith('-toview')) log.push(`记下 ${key}=${value}`)
            }
          },
          remove: async () => {},
        },
        ...(options.sync ? { sync: {} } : {}),
        onChanged: quiet,
      },
      permissions: {
        contains: async (p: { origins?: string[] }) => origins(p).every((o) => have.has(o)),
        request: async (p: { origins?: string[] }) => {
          log.push(`要权限 ${origins(p).join(' ')}`)
          if (options.grant === false) return false
          origins(p).forEach((o) => have.add(o))
          return true
        },
        remove: async (p: { origins?: string[] }) => {
          log.push(`还权限 ${origins(p).join(' ')}`)
          origins(p).forEach((o) => have.delete(o))
          return true
        },
      },
    })
  }

  // jsdom 没有的。提示减少动态效果：滑入滑出直接到位，不用等
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true
    },
    close(this: HTMLDialogElement) {
      this.open = false
    },
  })
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') || (query.includes('dark') && !!options.dark),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }))
  const scrolled: Element[] = []
  Object.assign(Element.prototype, {
    scrollIntoView(this: Element) {
      scrolled.push(this)
    },
  })
  const downloads: { name: string; blob: Blob }[] = []
  let lastBlob: Blob | null = null
  URL.createObjectURL = (blob: Blob | MediaSource) => {
    lastBlob = blob as Blob
    return 'blob:test'
  }
  URL.revokeObjectURL = () => {}
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download && lastBlob) downloads.push({ name: this.download, blob: lastBlob })
  })
  // 缩图要用画布：直接读成 data: 地址
  vi.doMock('../../utils/imageResize', () => {
    const read = async (file: File) => `data:image/png;base64,${file.name}`
    return { shrinkAvatar: read, shrinkBackground: read }
  })
  if (options.full) {
    const real = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'dotab-settings') throw new Error('满了')
      real.call(this, key, value)
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  }

  const { createPinia, setActivePinia } = await import('pinia')
  const pinia = createPinia()
  setActivePinia(pinia)
  const { useUiStore } = await import('../../stores/ui')
  const { useToastStore } = await import('../../stores/toast')
  const { useSettingsStore } = await import('../../stores/settings')
  const { useShortcutsStore } = await import('../../stores/shortcuts')
  const { useSync } = await import('../../composables/useSync')
  const { loadWallpaper } = await import('../../wallpaper/page')
  const { default: SettingsPane } = await import('../SettingsPane.vue')
  const ui = useUiStore(pinia)
  const toast = useToastStore(pinia)
  const settings = useSettingsStore(pinia)
  const shortcuts = useShortcutsStore(pinia)
  toast.$onAction(({ name, args }) => {
    if (name === 'show') log.push(`提示 ${args[0]}`)
  })
  if (options.wallpaper) await loadWallpaper(true)

  const app: App = createApp({
    setup() {
      useSync()
      return () => h(SettingsPane)
    },
  })
  const warnings: string[] = []
  app.config.warnHandler = (message) => warnings.push(message)
  app.config.errorHandler = (error) => warnings.push(String(error))
  app.use(pinia)
  app.mount('#app')
  unmount = () => app.unmount()

  // 等一阵：120 毫秒的攒着再存、换分区的过渡、界面更新都过完
  const wait = async (ms = 400) => {
    for (let left = ms; left > 0; left -= 100) {
      await micro()
      await vi.advanceTimersByTimeAsync(Math.min(100, left))
      await nextTick()
      // jsdom 不播过渡，手动告诉 Vue 播完了
      for (const el of document.querySelectorAll('.section-leave-active, .section-enter-active')) {
        el.dispatchEvent(new Event('transitionend'))
      }
    }
    await micro()
  }

  const q = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector<T>(selector)
  const all = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) =>
    Array.from(root.querySelectorAll<T>(selector))

  const open = async () => {
    ui.openSettingsModal()
    await wait()
  }
  const close = async () => {
    q<HTMLButtonElement>('.pane-close')?.click()
    await wait()
  }
  await open()

  const go = async (label: string) => {
    all<HTMLButtonElement>('.pnav button').find((b) => textOf(b) === label)!.click()
    await wait()
  }

  const titleOf = (item: Element) => textOf(q('.srow-title', item)).replace(/实验$/, '')
  const items = () => all('.pcont .sitem')
  const titles = () => items().map(titleOf)
  // 按标题找一项
  const row = (title: string) => {
    const found = items().find((item) => titleOf(item) === title)
    if (!found) throw new Error(`没有“${title}”这一项，现在有：${titles().join('、')}`)
    return found
  }
  const own = (title: string) => q('.srow', row(title))!
  const descOf = (title: string) => textOf(q('.srow-desc', own(title)))
  const isOn = (title: string) => q<HTMLInputElement>('.switch-input', own(title))!.checked
  const flip = async (title: string) => {
    q<HTMLInputElement>('.switch-input', own(title))!.click()
    await wait()
  }
  const button = (label: string, root: ParentNode = document) =>
    all('button, label.btn, a.btn', root).find((b) => textOf(b) === label || b.getAttribute('title') === label || b.getAttribute('aria-label') === label)
  const press = async (title: string, label: string) => {
    const target = button(label, row(title))
    if (!target) throw new Error(`“${title}”里没有“${label}”`)
    target.click()
    await wait()
  }
  const chosen = (title: string) => textOf(q('.d-select-value', own(title)))
  const choose = async (title: string, label: string) => {
    q('.d-select-button', own(title))!.click()
    await nextTick()
    all('.d-select-list li').find((li) => textOf(li) === label)!.click()
    await wait()
  }
  const input = (title: string, selector = 'input') => q<HTMLInputElement>(selector, row(title))!
  const enter = async (title: string, value: string, selector = 'input') => {
    const el = input(title, selector)
    el.value = value
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await wait()
  }
  const upload = async (title: string, name: string, content = 'x') => {
    const el = q<HTMLInputElement>('input[type="file"]', row(title))!
    Object.defineProperty(el, 'files', { configurable: true, value: [new File([content], name)] })
    // 选完就清空，下次选同一个文件也算
    Object.defineProperty(el, 'value', { configurable: true, writable: true, value: name })
    el.dispatchEvent(new Event('change', { bubbles: true }))
    await wait()
  }
  const key = async (name: string, init: KeyboardEventInit = {}, target: EventTarget = document.activeElement ?? window) => {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)
    await wait()
    return event.defaultPrevented
  }

  const saved = () => JSON.parse(localStorage.getItem('dotab-settings') ?? '{}') as Record<string, unknown> & { suggest: Record<string, unknown> }

  return {
    ui, toast, settings, shortcuts, log, warnings, downloads, scrolled, local,
    wait, q, all, open, close, go, items, titles, row, descOf, isOn, flip, button, press, chosen, choose, input, enter,
    upload, key, saved, textOf,
    // 提示条上的按钮
    toastAction: async () => {
      const current = toast.current
      toast.dismiss()
      current?.action?.()
      await wait()
    },
  }
}
