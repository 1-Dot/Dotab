// 样张页里跑的是真的新标签页代码，它会读写设置、快捷方式、剪贴板，也会联网。
// 所以在加载那些代码之前，先把这一页里能碰到外面的接口全换成内存里的假货：
// 写什么都只写进内存，关掉就没了；你的数据、同步、壁纸缓存一样都碰不到。
// 换完逐个核对，有一个没换成就不往下加载。
import { CLIPBOARD, HISTORY, POPUP_PAGES, TABS, sampleFavicon } from './samples'

const clone = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)))

type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>
type ChangeListener = (changes: Changes, area: string) => void

const silentEvent = () => ({ addListener() {}, removeListener() {}, hasListener: () => false })

const memoryArea = (seed: Record<string, unknown>, notify: (changes: Changes) => void) => {
  const data = new Map(Object.entries(clone(seed)))
  const pick = (keys?: string | string[] | Record<string, unknown> | null) => {
    if (keys === undefined || keys === null) return [...data.keys()]
    return typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys)
  }
  return {
    async get(keys?: string | string[] | Record<string, unknown> | null) {
      const defaults = keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {}
      const out: Record<string, unknown> = { ...defaults }
      for (const key of pick(keys)) if (data.has(key)) out[key] = clone(data.get(key))
      return out
    },
    async set(items: Record<string, unknown>) {
      const changes: Changes = {}
      for (const [key, value] of Object.entries(items)) {
        changes[key] = { oldValue: clone(data.get(key)), newValue: clone(value) }
        data.set(key, clone(value))
      }
      notify(changes)
    },
    async remove(keys: string | string[]) {
      for (const key of pick(keys)) data.delete(key)
    },
    async clear() {
      data.clear()
    },
    async getKeys() {
      return [...data.keys()]
    },
  }
}

const memoryStorage = (): Storage => {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, String(value)),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
  }
}

let popupPage: { url: string; title: string } = POPUP_PAGES.fresh
// 工具栏小菜单问“现在看的是哪一页”时回答哪一页
export const setPopupPage = (page: { url: string; title: string }) => {
  popupPage = page
}

const fakeChrome = (seed: Record<string, unknown>) => {
  const listeners = new Set<ChangeListener>()
  const notify = (changes: Changes) => {
    for (const listener of listeners) listener(changes, 'local')
  }
  return {
    // 不给 storage.sync：设置里的同步开关正好是“用不了”的样子
    storage: {
      local: memoryArea(seed, notify),
      onChanged: {
        addListener: (fn: ChangeListener) => void listeners.add(fn),
        removeListener: (fn: ChangeListener) => void listeners.delete(fn),
      },
    },
    runtime: {
      id: 'dotab-controls-sheet',
      getURL(path: string) {
        if (!path.includes('_favicon')) return path
        return sampleFavicon(new URLSearchParams(path.split('?')[1] ?? '').get('pageUrl') ?? '')
      },
      sendMessage: async () => undefined,
    },
    tabs: {
      query: async (info: { active?: boolean }) =>
        info.active ? [{ id: 1, windowId: 1, active: true, ...popupPage }] : clone(TABS),
      getCurrent: async () => ({ id: 1, windowId: 1, index: 0 }),
      update: async () => undefined,
      create: async () => undefined,
      remove: async () => undefined,
      onCreated: silentEvent(),
      onUpdated: silentEvent(),
      onRemoved: silentEvent(),
      onReplaced: silentEvent(),
    },
    history: { search: async () => clone(HISTORY), deleteUrl: async () => undefined },
    permissions: {
      contains: async () => true,
      request: async () => false,
      remove: async () => false,
      onAdded: silentEvent(),
      onRemoved: silentEvent(),
    },
  }
}

// 换掉一个全局的东西，换成了返回 true
const swap = (target: object, name: string, value: unknown): boolean => {
  const current = () => (target as Record<string, unknown>)[name]
  try {
    Object.defineProperty(target, name, { configurable: true, writable: true, value })
  } catch {
    try {
      ;(target as Record<string, unknown>)[name] = value
    } catch {
      return false
    }
  }
  return current() === value
}

// 提示减少动态效果：设置面板、占位文字这些用脚本播的动画直接跳到终点，不用等。只影响脚本，样式照旧
const calmMatchMedia = (real: typeof window.matchMedia) => (query: string) =>
  query.includes('prefers-reduced-motion')
    ? ({
        matches: query.includes('reduce'),
        media: query,
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent: () => false,
      } as unknown as MediaQueryList)
    : real.call(window, query)

// 返回没换成的那几样；空的就是都隔开了
export const enterSandbox = (seed: Record<string, unknown>): string[] => {
  const nothing = () => undefined
  const swaps: [string, object, string, unknown][] = [
    ['扩展接口', window, 'chrome', fakeChrome(seed)],
    ['localStorage', window, 'localStorage', memoryStorage()],
    ['sessionStorage', window, 'sessionStorage', memoryStorage()],
    ['图片缓存', window, 'caches', undefined],
    ['数据库', window, 'indexedDB', undefined],
    ['联网', window, 'fetch', () => Promise.reject(new TypeError('样张页不联网'))],
    ['打开窗口', window, 'open', () => null],
    ['关闭窗口', window, 'close', nothing],
    [
      '剪贴板',
      navigator,
      'clipboard',
      { readText: async () => CLIPBOARD, read: async () => [], writeText: async () => undefined },
    ],
    // 读剪贴板的另一条路是执行一次粘贴
    ['粘贴', document, 'execCommand', () => false],
    ['焦点', document, 'hasFocus', () => true],
    // 识图会用表单把图片交给 Google
    ['提交表单', HTMLFormElement.prototype, 'submit', nothing],
    // 样张是从真组件上复制下来的，组件收掉以后图片地址还要用
    ['图片地址', URL, 'revokeObjectURL', nothing],
    ['动态效果', window, 'matchMedia', calmMatchMedia(window.matchMedia)],
  ]
  // 新版 Chrome 里 browser 和 chrome 是同一套接口
  if ('browser' in window) swaps.push(['扩展接口（browser）', window, 'browser', undefined])
  return swaps.filter(([, target, name, value]) => !swap(target, name, value)).map(([label]) => label)
}
