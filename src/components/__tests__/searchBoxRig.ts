// 搜索框的对照测试台：把真的组件挂起来，像人一样按键、打字、粘贴、用输入法，再看框里和下拉里显示什么、
// 打开了什么。只碰得到看得见的东西（输入框、提示、列表、标签）和浏览器接口，不碰组件内部，
// 所以里面怎么重写，这些测试都不用改。
import { beforeAll, vi } from 'vitest'
import { createApp, h, nextTick, type App, type Component } from 'vue'

export interface RigOptions {
  shortcuts?: { id: string; name: string; url: string; search?: string }[]
  history?: { url: string; title?: string; visitCount?: number; typedCount?: number }[]
  bookmarks?: { url: string; title: string }[]
  tabs?: { id: number; windowId: number; url: string; title: string }[]
  devices?: { deviceName: string; tabs: { url: string; title: string }[] }[]
  // 联想接口的回答：打的字 → 联想词；以 http 开头的算网址
  suggest?: Record<string, string[]>
  suggestDelay?: number
  // 别的接口（汇率、字符名称）：网址里含这段字时的回答
  fetches?: Record<string, unknown>
  settings?: Record<string, unknown>
  clipboard?: string
}

export const DEFAULT_SHORTCUTS = [
  { id: 'yt', name: 'YouTube', url: 'https://www.youtube.com/' },
  { id: 'gh', name: 'GitHub', url: 'https://github.com/' },
  { id: 'docs', name: 'Docs', url: 'https://docs.example.com/start' },
]

export interface Modifiers {
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
  meta?: boolean
}

// 第一次要编译整个组件，机器忙时会很慢，先在这里编好，不算进测试的时间
vi.setConfig({ testTimeout: 20_000 })
beforeAll(async () => {
  await import('../SearchBox.vue')
}, 60_000)

type Listener = (event: Event) => void

const micro = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve()
}

const textOf = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

export async function mountSearchBox(options: RigOptions = {}) {
  vi.resetModules()
  vi.useFakeTimers({
    now: new Date('2026-12-22T04:00:00Z'),
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  })
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('dotab-shortcuts', JSON.stringify(options.shortcuts ?? DEFAULT_SHORTCUTS))
  if (options.settings) localStorage.setItem('dotab-settings', JSON.stringify(options.settings))

  // --- 浏览器接口：做了什么都记进 log ---
  const log: string[] = []
  const day = 86400e3
  const history = (options.history ?? []).map((entry) => ({
    title: '',
    visitCount: 1,
    typedCount: 0,
    ...entry,
    lastVisitTime: Date.now() - day,
  }))
  vi.stubGlobal('chrome', {
    history: {
      search: async ({ text }: { text: string }) =>
        history.filter((e) => !text || (e.url + ' ' + e.title).toLowerCase().includes(text.toLowerCase())).map((e) => ({ ...e })),
      deleteUrl: async ({ url }: { url: string }) => {
        log.push(`从浏览记录删除 ${url}`)
        const i = history.findIndex((e) => e.url === url)
        if (i >= 0) history.splice(i, 1)
      },
    },
    bookmarks: {
      search: async (text: string) =>
        (options.bookmarks ?? []).filter((b) => (b.url + ' ' + b.title).toLowerCase().includes(text.toLowerCase())),
    },
    sessions: {
      getDevices: async () =>
        (options.devices ?? []).map((d) => ({
          deviceName: d.deviceName,
          sessions: [{ lastModified: Date.now() / 1000 - 60, window: { tabs: d.tabs } }],
        })),
    },
    tabs: {
      query: async () => options.tabs ?? [],
      getCurrent: async () => ({ id: 1, index: 3 }),
      create: async (p: { url: string; active: boolean; index?: number }) => {
        log.push(`新标签页${p.active ? '' : '（后台）'} ${p.url}${p.index !== undefined ? ' @' + p.index : ''}`)
      },
      update: async (id: number, p: { active?: boolean; url?: string }) => {
        log.push(p.url ? `标签页接口打开 ${p.url}` : `切到标签页 ${id}`)
      },
      remove: async () => {},
    },
    windows: { update: async () => {} },
    search: {
      query: async (p: { text: string; disposition: string }) => {
        log.push(`搜索${p.disposition === 'NEW_TAB' ? '（新标签页）' : ''} ${p.text}`)
      },
    },
    permissions: {
      contains: async () => false,
      request: async () => false,
      onAdded: { addListener() {}, removeListener() {} },
      onRemoved: { addListener() {}, removeListener() {} },
    },
  })

  const asked: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = String(input)
    for (const [part, answer] of Object.entries(options.fetches ?? {})) {
      if (!url.includes(part)) continue
      if (answer === null) return new Response('', { status: 500 })
      return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer))
    }
    const params = new URL(url, 'https://x/').searchParams
    const query = params.get('q') ?? params.get('term') ?? params.get('search') ?? ''
    if (!url.startsWith('/')) asked.push(query)
    if (options.suggestDelay) await new Promise((r) => setTimeout(r, options.suggestDelay))
    const words = options.suggest?.[query] ?? []
    const types = words.map((w) => (/^https?:/.test(w) ? 'NAVIGATION' : 'QUERY'))
    return new Response(JSON.stringify([query, words, words.map(() => ''), [], { 'google:suggesttype': types }]))
  })

  const realLocation = globalThis.location
  vi.stubGlobal('location', {
    get href() {
      return realLocation.href
    },
    set href(url: string) {
      log.push(`打开 ${url}`)
    },
    origin: realLocation.origin,
    protocol: realLocation.protocol,
    pathname: realLocation.pathname,
    search: '',
    hash: '',
  })
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      readText: async () => options.clipboard ?? '',
      writeText: async (text: string) => {
        log.push(`复制 ${text}`)
      },
    },
  })

  // --- 事件：浏览器在同一个事件的两个监听之间会先跑完微任务（Vue 就在这时更新界面），
  // 而 dispatchEvent 不会。所以记下输入框上的监听，一个个叫，中间让微任务跑完 ---
  const listeners = new WeakMap<EventTarget, Map<string, Listener[]>>()
  const proto = HTMLInputElement.prototype as unknown as { addEventListener?: unknown }
  proto.addEventListener = function (this: EventTarget, type: string, listener: Listener, opts?: unknown) {
    const map = listeners.get(this) ?? new Map<string, Listener[]>()
    listeners.set(this, map)
    map.set(type, [...(map.get(type) ?? []), listener])
    EventTarget.prototype.addEventListener.call(this, type, listener, opts as AddEventListenerOptions)
  }

  // jsdom 没有的：画布量字宽、脚本动画、量文字位置。这里只看逻辑，给个空的
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const still = { pause() {}, play() {}, cancel() {}, finished: Promise.resolve(), currentTime: 0, playbackRate: 1, effect: null }
  Object.assign(Element.prototype, { animate: () => ({ ...still }), scrollIntoView() {} })
  Object.assign(Range.prototype, { getBoundingClientRect: () => ({ left: 0, width: 0 }) })
  // 页面有焦点时才读得到剪贴板
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)

  const { createPinia, setActivePinia } = await import('pinia')
  const pinia = createPinia()
  setActivePinia(pinia)
  const { useUiStore } = await import('../../stores/ui')
  const { useToastStore } = await import('../../stores/toast')
  const { useShortcutsStore } = await import('../../stores/shortcuts')
  // 二维码是用到时才加载的，先读好，免得等真的读文件
  await import('../QrPopover.vue')
  const { default: SearchBox } = await import('../SearchBox.vue')
  const ui = useUiStore(pinia)
  const toast = useToastStore(pinia)
  const shortcuts = useShortcutsStore(pinia)
  toast.$onAction(({ name, args }) => {
    if (name === 'show') log.push(`提示 ${args[0]}`)
  })

  const host = document.createElement('div')
  document.body.append(host)
  const app: App = createApp({ render: () => h(SearchBox as Component, { onFocusGrid: () => log.push('光标移到快捷方式') }) })
  app.use(pinia)
  app.mount(host)
  const input = host.querySelector<HTMLInputElement>('.search-input')!

  // 等一阵：联想的 60 毫秒防抖、浏览记录、界面更新都过完
  const wait = async (ms = 250) => {
    await micro()
    await vi.advanceTimersByTimeAsync(ms)
    await nextTick()
    await micro()
  }
  await wait()

  const fire = async (event: Event) => {
    const target = { configurable: true, value: input }
    Object.defineProperties(event, { target, currentTarget: target })
    for (const listener of listeners.get(input)?.get(event.type) ?? []) {
      listener.call(input, event)
      await micro()
    }
    return !event.defaultPrevented
  }

  const edit = async (from: number, to: number, text: string, inputType: string) => {
    input.value = input.value.slice(0, from) + text + input.value.slice(to)
    input.setSelectionRange(from + text.length, from + text.length)
    await fire(new InputEvent('input', { inputType, data: inputType === 'insertText' ? text : null }))
  }
  const insert = (text: string, inputType: string) => edit(input.selectionStart!, input.selectionEnd!, text, inputType)

  // 按键没被拦下时浏览器自己做的事
  const native = async (key: string, m: Modifiers) => {
    const start = input.selectionStart!
    const end = input.selectionEnd!
    const size = input.value.length
    if (key.length === 1) {
      if (!m.ctrl && !m.meta && !m.alt) await insert(key, 'insertText')
      else if (key === 'a' && (m.ctrl || m.meta)) input.setSelectionRange(0, size)
      return
    }
    switch (key) {
      case 'Backspace':
        if (start !== end) await edit(start, end, '', 'deleteContentBackward')
        else if (start > 0) await edit(start - 1, start, '', 'deleteContentBackward')
        return
      case 'Delete':
        if (start !== end) await edit(start, end, '', 'deleteContentForward')
        else if (start < size) await edit(start, start + 1, '', 'deleteContentForward')
        return
      case 'ArrowLeft':
        return input.setSelectionRange(start !== end ? start : Math.max(0, start - 1), start !== end ? start : Math.max(0, start - 1))
      case 'ArrowRight':
        return input.setSelectionRange(start !== end ? end : Math.min(size, end + 1), start !== end ? end : Math.min(size, end + 1))
      case 'Home':
        return input.setSelectionRange(m.shift ? 0 : 0, m.shift ? end : 0)
      case 'End':
        return input.setSelectionRange(m.shift ? start : size, size)
      case 'Tab':
        log.push('Tab 移走焦点')
        return
    }
  }

  const press = async (key: string, m: Modifiers = {}) => {
    const init = { key, ctrlKey: m.ctrl, shiftKey: m.shift, altKey: m.alt, metaKey: m.meta, cancelable: true, bubbles: true }
    if (await fire(new KeyboardEvent('keydown', init))) await native(key, m)
    // Esc 可能让输入框失焦，之后的松键不会再到这里
    if (document.activeElement === input) await fire(new KeyboardEvent('keyup', init))
    await micro()
  }

  const rig = {
    app,
    input,
    ui,
    toast,
    shortcuts,
    log,
    asked,
    wait,
    press,
    // 每个字之间隔 gap 毫秒，打完等联想回来
    async type(text: string, gap = 20) {
      for (const ch of text) {
        await press(ch)
        await vi.advanceTimersByTimeAsync(gap)
        await micro()
      }
      await wait()
    },
    async keys(...list: string[]) {
      for (const item of list) {
        const parts = item.split('+')
        const key = parts.pop()!
        const has = (name: string) => parts.includes(name)
        await press(key, { ctrl: has('Ctrl'), shift: has('Shift'), alt: has('Alt'), meta: has('Meta') })
        await wait()
      }
    },
    async paste(text: string) {
      await insert(text, 'insertFromPaste')
      await wait()
    },
    // 输入法：先出几段组字，再定下来
    async compose(steps: string[], final: string, after = true) {
      const from = input.selectionStart!
      let to = input.selectionEnd!
      await fire(new CompositionEvent('compositionstart'))
      for (const step of [...steps, final]) {
        await fire(new KeyboardEvent('keydown', { key: 'Process', isComposing: true, cancelable: true }))
        input.value = input.value.slice(0, from) + step + input.value.slice(to)
        to = from + step.length
        input.setSelectionRange(to, to)
        await fire(new InputEvent('input', { inputType: 'insertCompositionText', data: step, isComposing: true }))
        await fire(new KeyboardEvent('keyup', { key: 'Process', isComposing: true }))
        await vi.advanceTimersByTimeAsync(20)
      }
      if (!after) return
      await fire(new CompositionEvent('compositionend', { data: final }))
      await wait()
    },
    async endComposition(data: string) {
      await fire(new CompositionEvent('compositionend', { data }))
      await wait()
    },
    async focus() {
      input.focus()
      await wait()
    },
    // 用鼠标点进来（空框时会列出其他设备的标签页）
    async click(caret = input.value.length) {
      await fire(new MouseEvent('mousedown', { button: 0 }))
      if (document.activeElement !== input) input.focus()
      input.setSelectionRange(caret, caret)
      await fire(new MouseEvent('click', { button: 0 }))
      await wait()
    },
    async blur() {
      input.blur()
      await wait()
    },
    async pickRow(index: number, m: Modifiers & { button?: number } = {}) {
      const row = document.querySelectorAll('.suggest-row')[index]
      const init = { bubbles: true, ctrlKey: m.ctrl, shiftKey: m.shift, metaKey: m.meta, button: m.button ?? 0 }
      row.dispatchEvent(new MouseEvent(m.button ? 'auxclick' : 'click', init))
      await wait()
    },
    async removeRow(index: number) {
      ;(document.querySelectorAll('.suggest-row')[index].querySelector('.row-remove') as HTMLButtonElement).click()
      await wait()
    },
    async tap(selector: string, index = 0) {
      ;(document.querySelectorAll(selector)[index] as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await wait()
    },
    async drop(data: Record<string, string>) {
      const event = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', {
        value: { types: Object.keys(data), getData: (type: string) => data[type] ?? '' },
      })
      host.querySelector('.search-box-wrapper')!.dispatchEvent(event)
      await wait()
    },
    async addSite(name: string, urlTemplate: string) {
      ui.activateSiteSearch({ name, urlTemplate })
      await wait()
    },
    // 看得见的东西
    get text() {
      return input.value
    },
    // 选中的那段用 [ ] 括起来，光标是 |
    get caret() {
      const [a, b] = [input.selectionStart!, input.selectionEnd!]
      const v = input.value
      return a === b ? v.slice(0, a) + '|' + v.slice(a) : v.slice(0, a) + '[' + v.slice(a, b) + ']' + v.slice(b)
    },
    get focused() {
      return document.activeElement === input
    },
    get ghost() {
      return host.querySelector('.search-ghost .ghost-rest')?.textContent ?? ''
    },
    get hint() {
      return textOf(host.querySelector('.search-hint.is-visible'))
    },
    // 颜色、字符提示里选中的那一种
    get hintPick() {
      return textOf(host.querySelector('.search-hint.is-visible .is-selected'))
    },
    get rows() {
      return Array.from(document.querySelectorAll('.suggest-list:not(.suggest-pop-leave-active) .suggest-row')).map(
        (row) => textOf(row.querySelector('.row-main')) || textOf(row.querySelector('.row-sub')),
      )
    },
    get selected() {
      return Array.from(document.querySelectorAll('.suggest-list:not(.suggest-pop-leave-active) .suggest-row')).findIndex((row) =>
        row.classList.contains('is-selected'),
      )
    },
    get chips() {
      return Array.from(host.querySelectorAll('.site-search-chip'))
        .filter((c) => !c.className.includes('leave'))
        .map((c) => textOf(c))
    },
    get placeholder() {
      return input.placeholder
    },
    get clip() {
      return textOf(host.querySelector('.clip-link:not(.clip-fade-leave-active)'))
    },
    get qr() {
      return textOf(document.querySelector('.qr-popover .qr-link'))
    },
    get json() {
      return document.querySelector('.json-preview:not(.suggest-pop-leave-active) pre')?.textContent ?? ''
    },
    // 图标下亮小点的快捷方式
    get matched() {
      return ui.matchedShortcutId
    },
    // 取走到现在为止做过的事
    done(): string[] {
      return log.splice(0)
    },
    async unmount() {
      app.unmount()
      host.remove()
      document.body.replaceChildren()
      delete proto.addEventListener
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
      vi.useRealTimers()
      localStorage.clear()
    },
  }
  return rig
}

export type Rig = Awaited<ReturnType<typeof mountSearchBox>>
