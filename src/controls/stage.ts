// 拍样张：把真的新标签页挂起来（数据是示例的，见 samples.ts），像人一样打开菜单、对话框、设置，
// 每打开一样就把里面的控件复制进样张本（见 book.ts），拍完整个收掉。
// 找控件用的是组件自己的类名；组件改了名字，这里会写明哪一格没拍到，测试也会失败。
import { createApp, h, nextTick, type App as VueApp, type Component } from 'vue'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import App from '../App.vue'
import ContextMenu from '../components/ContextMenu.vue'
import ShortcutItem from '../components/ShortcutItem.vue'
import SuggestionList from '../components/SuggestionList.vue'
import QrPopover from '../components/QrPopover.vue'
import ReadLaterShelf from '../components/ReadLaterShelf.vue'
import WallpaperCredit from '../components/WallpaperCredit.vue'
import ToolbarPopup from '../popup/ToolbarPopup.vue'
import popupStyles from '../popup/popup.scss?inline'
import { useUiStore } from '../stores/ui'
import { useToastStore } from '../stores/toast'
import { useSettingsStore } from '../stores/settings'
import type { SuggestionRow } from '../utils/suggest/rank'
import { loadWallpaper } from '../wallpaper/page'
import type { Book } from './book'
import { POPUP_PAGES, SAMPLE_PICTURE, SHORTCUTS } from './samples'
import { setPopupPage } from './sandbox'
import { parseCssColor } from './specimen'

// --- 等和找 ---
const pause = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const TIMEOUT = 3000

// 等到有为止；等不到就算了，后面拍的时候会记成“没找到”
const until = async <T>(get: () => T | null | undefined | false): Promise<T | null> => {
  const end = Date.now() + TIMEOUT
  for (;;) {
    await nextTick()
    const value = get()
    if (value) return value
    if (Date.now() > end) return null
    await pause(16)
  }
}

const q = (selector: string, root: ParentNode = document) => root.querySelector<HTMLElement>(selector)
const all = (selector: string, root: ParentNode = document) => Array.from(root.querySelectorAll<HTMLElement>(selector))
const see = (selector: string) => until(() => q(selector))
const gone = (selector: string) => until(() => !q(selector))

const tile = (id: (typeof SHORTCUTS)[number]['id']) => q(`[data-shortcut-id="${id}"]`)

const type = async (input: HTMLElement | null, value: string, inputType = 'insertText') => {
  if (!(input instanceof HTMLInputElement)) return
  input.value = value
  input.setSelectionRange(value.length, value.length)
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data: value }))
  await nextTick()
}

// 固定、绝对定位的东西放进格子里：只去掉定位
const LOOSE = { position: 'relative', inset: 'auto', margin: '0', transform: 'none' }
// 右键菜单打开时有一段脚本动画，直接用收尾后的样子
const MENU = { ...LOOSE, 'clip-path': 'none', overflow: 'visible', transition: '' }

// --- 单独挂一个组件（页面上不容易走到的状态） ---
const mountOne = (component: Component, props: Record<string, unknown>, pinia: Pinia) => {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(component, props) })
  app.use(pinia)
  app.mount(host)
  return () => {
    app.unmount()
    host.remove()
  }
}

type Scene = [name: string, shoot: () => Promise<void>]

export const shootAll = async (book: Book) => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const host = document.createElement('div')
  host.id = 'app'
  document.body.append(host)
  let page: VueApp | null = createApp(App)
  page.use(pinia)
  page.mount(host)

  const ui = useUiStore(pinia)
  const toasts = useToastStore(pinia)

  // --- 主页 ---
  const home = async () => {
    await until(() => tile('letter') && q('.unread-badge') && q('.open-indicator'))
    book.states('avatar', q('.avatar-button'))

    book.states('tile', tile('plain'))
    ui.setActiveShortcut('plain')
    await nextTick()
    book.put('tile', '正在打开', tile('plain'))
    ui.setActiveShortcut(null)
    await nextTick()

    book.put('tile-mark', '开着一页', tile('one'))
    book.put('tile-mark', '开着三页', tile('docs'))
    book.put('tile-mark', '未读条数', tile('bili'))
    book.put('tile-mark', '只知道有未读', tile('github'))
    ui.setMatchedShortcut('plain')
    await nextTick()
    book.put('tile-mark', '搜索框补到它', tile('plain'))
    ui.setMatchedShortcut(null)
    // 没有图标的网站：图标一个个试过都不行，显示首字母
    for (let img = q('img', tile('letter')!); img; img = q('img', tile('letter')!)) {
      img.dispatchEvent(new Event('error'))
      await nextTick()
    }
    book.put('tile-mark', '没有图标', tile('letter'))

    const add = q('.add-shortcut-button')
    book.states('tile-add', add)
    book.put('tile-add', '拖着链接经过', add, { outer: { at: '.shortcuts-grid', add: 'is-link-over' } })
  }

  // 按着修饰键、把图拖到图标上时图标上的小字
  const tileHints = async () => {
    const shortcut = SHORTCUTS[0]
    const done = [
      mountOne(ShortcutItem, { shortcut, modHint: 'newTab', 'data-shot': 'mod' }, pinia),
      mountOne(
        ShortcutItem,
        { shortcut, dropHint: { icon: 'image', label: '换成这张图' }, class: 'is-taking-in', 'data-shot': 'drop' },
        pinia,
      ),
      mountOne(ShortcutItem, { shortcut, renaming: true, 'data-shot': 'rename' }, pinia),
    ]
    await see('[data-shot="drop"] .mod-badge')
    book.put('tile-mark', '按住 Shift', q('[data-shot="mod"]'))
    book.put('tile-mark', '图片拖到上面', q('[data-shot="drop"]'))
    book.put('rename', '快捷方式按 F2', q('[data-shot="rename"]'))
    for (const unmount of done) unmount()

    const greeting = q('.user-greeting h1')
    greeting?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await see('.greeting-edit')
    book.put('rename', '问候语双击', greeting, { style: { width: '320px', margin: '0 12px' } })
    q('.greeting-edit')?.dispatchEvent(new FocusEvent('blur'))
    await gone('.greeting-edit')
  }

  // --- 搜索框 ---
  const searchBox = async () => {
    const input = q('.search-input')
    const box = q('.search-box-wrapper')
    const wide = { style: { width: '100%' } }
    const focus = { ...wide, force: [{ as: 'focus' as const, at: '.search-input' }] }

    await see('.clip-link')
    book.put('search-box', '刚复制了链接', box, wide)
    q('.clip-close')?.click()
    await gone('.clip-link')
    book.put('search-box', '平时', box, wide)

    const icons = { ...LOOSE }
    book.put('btn-search', '平时', q('.search-icons'), { style: icons })
    for (const [state, as] of [['悬停', 'hover'], ['按下', 'press'], ['键盘聚焦', 'focus']] as const) {
      book.put('btn-search', `左边${state}`, q('.search-icons'), { style: icons, force: [{ as, at: '.lens-action-icon' }] })
    }

    input?.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    book.put('search-box', '点进去', box, focus)
    await type(input, 'git')
    await see('.search-hint.is-visible')
    book.put('search-box', '补全和按键提示', box, focus)
    await type(input, '#0067c0')
    await see('.hint-swatch')
    book.put('search-box', '认出颜色', box, focus)

    await type(input, '{"name":"Micatab","tags":[1,2]}', 'insertFromPaste')
    await see('.json-preview')
    book.put('json', '打开时', q('.json-preview'), { style: { ...LOOSE, width: '100%' } })

    await type(input, '', 'deleteContentBackward')
    input?.dispatchEvent(new FocusEvent('blur'))
    ui.activateSiteSearch({ name: 'GitHub', urlTemplate: 'https://github.com/search?q={query}' })
    ui.activateSiteSearch({ name: '文档', urlTemplate: 'https://docs.example/search?q={query}' })
    await until(() => all('.site-search-chip').length === 2)
    await pause(30)
    book.put('search-box', '站内搜索', box, wide)
    // 标签不是按钮，键盘走不到，没有聚焦的样子
    book.states('site-chip', q('.site-search-chip'), { keyboard: false })
    ui.clearSiteSearch()
    ui.setShortcutDragOverSearch(true)
    await gone('.site-search-chip')
    await nextTick()
    book.put('search-box', '拖来快捷方式或文字', box, wide)
    ui.setShortcutDragOverSearch(false)
  }

  const suggestions = async () => {
    const url = (key: string, over: Partial<Extract<SuggestionRow, { kind: 'url' }>>): SuggestionRow => ({
      kind: 'url',
      key,
      url: `https://docs.example/${key}`,
      title: '',
      source: 'history',
      inHistory: true,
      picked: false,
      bookmarked: false,
      score: 1,
      ...over,
    })
    const rows: SuggestionRow[] = [
      { kind: 'jump', key: 'jump', url: 'https://github.com/1-Dot/Micatab', label: ' GitHub 仓库', target: '1-Dot/Micatab' },
      { kind: 'search', key: 's1', text: 'micatab 新标签页' },
      url('guide', { title: 'Micatab 使用指南', source: 'tab', tabId: 11, windowId: 1, bookmarked: true }),
      url('changelog', { title: 'Micatab 更新日志' }),
      { kind: 'search', key: 's2', text: 'micatab chrome 扩展', detail: '相关搜索' },
    ]
    const unmount = mountOne(
      SuggestionList,
      { rows, selected: 1, query: 'micatab', visible: true, listId: 'shot-suggest', popupStyle: {}, offer: { name: '示例' } },
      pinia,
    )
    // 搜索框自己的推荐列表这时也可能刚冒出来，只认自己挂的这一份
    await see('#shot-suggest .suggest-offer')
    book.put('suggest', '第 2 行选中，第 4 行悬停，第 5 行按下', q('#shot-suggest'), {
      style: { ...LOOSE, width: '100%' },
      force: [
        { as: 'hover', at: '.suggest-row:nth-child(4)' },
        { as: 'press', at: '.suggest-row:nth-child(5)' },
      ],
    })
    book.put('suggest', '底部“允许”悬停', q('#shot-suggest .suggest-offer'), {
      style: { width: '100%' },
      force: [{ as: 'hover', at: '.offer-accept' }],
    })
    unmount()
    await gone('#shot-suggest')
  }

  const qr = async () => {
    const unmount = mountOne(QrPopover, { href: 'https://plain.example/', anchor: null }, pinia)
    await see('.qr-popover')
    book.put('qr', '打开时', q('.qr-popover'), { style: LOOSE })
    unmount()
  }

  // --- 右键菜单 ---
  const menus = async () => {
    const open = async (target: HTMLElement | null) => {
      target?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))
      await see('.context-menu li')
      await pause(30)
    }
    const close = async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
      await gone('.context-menu')
    }
    await open(q('.new-tab-page'))
    book.put('menu', '空白处', q('.context-menu'), { style: MENU })
    await close()
    await open(tile('plain'))
    book.put('menu', '第 1 项悬停，第 2 项按下', q('.context-menu'), {
      style: MENU,
      force: [
        { as: 'hover', at: 'li:nth-child(1)' },
        { as: 'press', at: 'li:nth-child(2)' },
      ],
    })
    await close()
    await open(tile('docs'))
    book.put('menu', '有搜索、子页面和标签页，有一页开了两个；图标排第 1 个悬停、第 3 个按下', q('.context-menu'), {
      style: MENU,
      force: [
        { as: 'hover', at: '.action-row > li:nth-child(1)' },
        { as: 'press', at: '.action-row > li:nth-child(3)' },
      ],
    })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))
    await see('.context-menu.is-key-nav')
    book.put('menu', '键盘选中第 1 项', q('.context-menu'), { style: MENU, force: [{ as: 'focus', at: 'li:nth-child(1)' }] })
    await close()
    await open(tile('bili'))
    await see('.sub-link-count')
    book.put('menu', '子页面带数字，未读按类别列出，“稍后再看”悬停', q('.context-menu'), {
      style: MENU,
      force: [{ as: 'hover', at: '.sub-link:nth-of-type(3)' }],
    })
    await close()
  }

  const toastShots = async () => {
    const show = async (message: string, options: Parameters<typeof toasts.show>[1]) => {
      toasts.show(message, options)
      await until(() => q('.toast-message')?.textContent === message)
      return q('.toast')
    }
    const style = LOOSE
    book.put('toast', '只有字', await show('已复制 #0067C0', {}), { style })
    const undo = await show('已删除“示例”', { actionLabel: '撤销' })
    book.put('toast', '平时', undo, { style })
    book.put('toast', '按钮悬停', undo, { style, force: [{ as: 'hover', at: '.toast-action' }] })
    book.put('toast', '按钮按下', undo, { style, force: [{ as: 'press', at: '.toast-action' }] })
    book.put('toast', '按钮键盘聚焦', undo, { style, force: [{ as: 'focus', at: '.toast-action' }] })
    const two = await show('已加进 Micatab', { actionLabel: '撤销', secondaryLabel: '编辑' })
    book.put('toast', '两个按钮', two, { style })
    toasts.dismiss()
    await gone('.toast')
  }

  const shelf = async () => {
    const style = LOOSE
    await see('.read-later .rl-item')
    for (const img of all('.rl-item img')) if (img.getAttribute('src') === 'data:,') img.dispatchEvent(new Event('error'))
    await nextTick()
    const el = q('.read-later')
    book.put('shelf', '平时', el, { style })
    book.put('shelf', '第 1 个悬停，叉也悬停', el, { style, force: [{ as: 'hover', at: '.rl-item:nth-child(1) .rl-remove' }] })
    book.put('shelf', '第 2 个键盘聚焦', el, { style, force: [{ as: 'focus', at: '.rl-item:nth-child(2) .rl-link' }] })
    for (const [state, over] of [['拖着链接', false], ['停在上面', true]] as const) {
      const unmount = mountOne(ReadLaterShelf, { linkDragging: true, over }, pinia)
      await see('.rl-drop')
      book.put('shelf', state, q('.read-later.is-dragging'), { style })
      unmount()
      await gone('.rl-drop')
    }
  }

  // --- 对话框 ---
  const addDialog = async () => {
    ui.openAddShortcutModal()
    await see('.add-shortcut-modal .modal-actions')
    const root = q('.add-shortcut-modal') ?? document.body
    book.put('dialog-add', '打开时', q('.modal-content'), { style: { width: '435px' } })

    const flat = { 'min-width': '0' }
    book.states('btn-primary', q('.modal-actions .btn--primary', root), { style: flat })
    book.states('btn-secondary', q('.modal-actions .btn--secondary', root), { style: flat })
    book.states('btn-circle', q('button.circle-button', root))

    const group = q('.form-group', root)
    const style = { width: '164px', margin: '0' }
    const input = '.input-field'
    book.put('field', '空', group, { style })
    book.put('field', '空，聚焦', group, { style, force: [{ as: 'focus', at: input }] })
    await type(q('.form-group .input-field', root), 'plain.example')
    book.put('field', '有字', group, { style })
    book.put('field', '有字，悬停', group, { style, force: [{ as: 'hover', at: input }] })
    book.put('field', '有字，聚焦', group, { style, force: [{ as: 'focus', at: input }] })
    ui.closeAddShortcutModal()
    await gone('.add-shortcut-modal')
  }

  const subLinksDialog = async () => {
    ui.openSubLinksModal('docs')
    await until(() => q('.sub-links-modal .suggest-chip') && q('.sub-links-modal .icon-trigger'))
    book.put('dialog-sub', '打开时，第 2 行悬停', q('.modal-content'), {
      style: { width: '435px' },
      force: [{ as: 'hover', at: '.row:nth-child(2)' }],
    })
    book.states('btn-chip', q('.suggest-chip'))

    const group = q('.row .name-group')
    const style = { width: '132px', margin: '0' }
    book.put('field-icon', '平时', group, { style })
    book.put('field-icon', '图标悬停', group, { style, force: [{ as: 'hover', at: '.icon-trigger' }] })
    book.put('field-icon', '图标按下', group, { style, force: [{ as: 'press', at: '.icon-trigger' }] })
    book.put('field-icon', '图标键盘聚焦', group, { style, force: [{ as: 'focus', at: '.icon-trigger' }] })
    book.put('field-icon', '名称聚焦', group, { style, force: [{ as: 'focus', at: '.input-field' }] })

    q('.row .icon-trigger')?.click()
    await see('.icon-grid .icon-cell')
    const panel = q('.icon-grid')?.closest<HTMLElement>('.icon-picker')
    // 浮层没打开时浏览器会藏起来，复制下来的这份不在顶层，直接显示
    const shown = { ...LOOSE, display: 'block' }
    book.put('picker', '通知图标选中，下一行依次悬停、按下、键盘聚焦', panel, {
      style: shown,
      force: [
        { as: 'hover', at: '.icon-cell:nth-child(9)' },
        { as: 'press', at: '.icon-cell:nth-child(11)' },
        { as: 'focus', at: '.icon-cell:nth-child(13)' },
      ],
    })
    const search = panel && q('.search', panel)
    const box = { width: '200px', margin: '0' }
    book.put('field-picker', '空', search, { style: box })
    book.put('field-picker', '空，聚焦', search, { style: box, force: [{ as: 'focus', at: '.search-input' }] })
    ui.closeSubLinksModal()
    await gone('.sub-links-modal')
  }

  const lensDialog = async () => {
    ui.openLensModal()
    await see('.lens-panel .modal-actions')
    book.put('dialog-lens', '打开时', q('.modal-content'), { style: { width: '435px' } })
    book.put('btn-primary', '禁用', q('.lens-panel .btn--primary:disabled'), { style: { 'min-width': '0' } })
    const drop = { width: '170px', margin: '0' }
    book.put('drop', '空', q('.lens-drop'), { style: drop })
    q('.lens-drop')?.dispatchEvent(new Event('dragover', { cancelable: true }))
    await see('.lens-drop.is-over')
    book.put('drop', '图片拖到上面', q('.lens-drop'), { style: drop })
    ui.closeLensModal()
    await gone('.lens-panel')

    ui.openLensWithImage(new File([SAMPLE_PICTURE], 'sample.svg', { type: 'image/svg+xml' }))
    await see('.lens-link')
    book.put('drop', '放好了', q('.lens-drop'), { style: drop })
    book.states('btn-text', q('.lens-link'))
    // 放进图片后过一会儿会自动去搜，先拿掉
    q('.lens-link')?.click()
    ui.closeLensModal()
    await gone('.lens-panel')
  }

  // --- 设置 ---
  const settings = async () => {
    ui.openSettingsModal()
    await see('.settings-layer .pcont section')
    const go = async (id: string) => {
      q(`.pnav [data-section="${id}"]`)?.click()
      await until(() => q(`.pnav [data-section="${id}"].active`) && all('.pcont section').length === 1)
      // 换分区时旧的先走、新的再来
      const label = q(`.pnav [data-section="${id}"]`)?.textContent?.trim()
      await until(() => q('.pcont h3')?.textContent === label)
    }
    const pickOption = async (index: number) => {
      q('.pcont .d-select-button')?.click()
      await see('.d-select-list')
      all('.d-select-list li')[index]?.click()
      await gone('.d-select-list')
      // 设置改动攒一小会儿才存
      await pause(150)
    }

    book.put('nav', '个人选中，外观悬停，背景按下，搜索键盘聚焦', q('.pside'), {
      style: { width: '188px' },
      force: [
        { as: 'hover', at: '[data-section="look"]' },
        { as: 'press', at: '[data-section="bg"]' },
        { as: 'focus', at: '[data-section="search"]' },
      ],
    })
    const find = { width: '166px', margin: '0' }
    book.put('field-find', '空', q('.find'), { style: find })
    book.put('field-find', '空，聚焦', q('.find'), { style: find, force: [{ as: 'focus', at: '.find-input' }] })
    await type(q('.find-input'), '主题')
    await until(() => q('.pcont h3')?.textContent === '搜索结果')
    book.put('field-find', '有字', q('.find'), { style: find })
    book.put('field-find', '清空悬停', q('.find'), { style: find, force: [{ as: 'hover', at: '.find-clear' }] })
    book.put('field-find', '清空键盘聚焦', q('.find'), { style: find, force: [{ as: 'focus', at: '.find-clear' }] })
    q('.find-clear')?.click()
    await until(() => q('.pcont h3')?.textContent === '个人')
    // 不写 transform：按下时的缩小就靠它
    book.states('btn-close', q('.pane-close'), { style: { position: 'relative', inset: 'auto' } })
    const small = { width: '176px' }
    book.put('field-small', '有字', q('.row-input'), { style: small })
    book.put('field-small', '有字，聚焦', q('.row-input'), { style: small, force: [{ as: 'focus' }] })
    book.states('btn-token', q('.token-chip'))

    await go('look')
    book.put('pane', '外观', q('.pane'), { style: { ...LOOSE, width: '100%', 'max-width': '660px', height: '560px' } })
    book.put('theme', '没选中的两个：悬停、键盘聚焦', q('.theme-tiles'), {
      style: { width: '400px' },
      force: [
        { as: 'hover', at: '.theme-tile:not(.active)' },
        { as: 'focus', at: '.theme-tile:not(.active) ~ .theme-tile:not(.active)' },
      ],
    })
    book.put('accent', '第 2 个悬停，第 3 个键盘聚焦', q('.accent-swatches'), {
      style: { margin: '0' },
      force: [
        { as: 'hover', at: '.accent-swatch:nth-child(2)' },
        { as: 'focus', at: '.accent-swatch:nth-child(3)' },
      ],
    })

    const toggles = all('.pcont .srow.is-toggle')
    const toggleOf = (on: boolean) => toggles.find((row) => q('input', row)?.matches(':checked') === on)
    for (const [id, on] of [['switch-off', false], ['switch-on', true]] as const) {
      const ctrl = toggleOf(on) && q('.srow-ctrl', toggleOf(on)!)
      book.states(id, ctrl, { focusAt: '.switch-input' })
    }
    const rowStyle = { width: '270px', margin: '0' }
    const toggleCard = toggleOf(false)?.closest('.sitem')
    book.states('row-toggle', toggleCard, { at: '.srow', focusAt: '.switch-input', style: rowStyle })
    const expander = q('.pcont .srow.is-expander')?.closest('.sitem')
    book.states('row-expander', expander, { at: '.srow', style: rowStyle })
    q('.pcont .srow.is-expander')?.click()
    await see('.srow-children .sitem')
    book.put('row-expander', '展开', q('.pcont .srow.is-expander')?.closest('.sitem'), { style: { width: '400px', margin: '0' } })

    const select = q('.pcont .d-select-button')
    book.states('select', select)
    select?.click()
    await see('.d-select-list')
    book.put('select', '打开时', q('.pcont .d-select-button'))
    all('.d-select-list li')[1]?.dispatchEvent(new PointerEvent('pointerenter'))
    await nextTick()
    book.put('select-list', '第 1 项选中，第 2 项悬停，第 3 项按下', q('.d-select-list'), {
      style: LOOSE,
      force: [{ as: 'press', at: 'li:nth-child(3)' }],
    })
    select?.click()
    await gone('.d-select-list')

    await go('bg')
    // 选“图片”才有滑块，选“纯色”才有颜色格
    await pickOption(2)
    await see('.slider')
    book.states('slider', q('.slider'), { style: { width: '120px' } })
    await pickOption(1)
    await see('.color-input')
    const color = q('.color-input')
    book.put('color', '平时', color)
    book.put('color', '键盘聚焦', color, { force: [{ as: 'focus' }] })
    // 必应：下面多一组收藏。图在网上，这里不联网，显示的是地点文字
    await pickOption(3)
    await see('.fav-item')
    for (const img of all('img.fav-thumb')) img.dispatchEvent(new Event('error'))
    await nextTick()
    book.put('fav', '第 1 张的叉悬停，第 2 张的叉键盘聚焦', q('.fav-grid'), {
      style: { width: '240px', margin: '0' },
      force: [
        { as: 'hover', at: '.fav-item:nth-child(1) .fav-remove' },
        { as: 'focus', at: '.fav-item:nth-child(2) .fav-remove' },
      ],
    })
    await pickOption(0)

    await go('data')
    book.states('btn-row', q('.pcont .btn--row'))
    const locked = q('.pcont .srow.is-toggle.is-disabled')
    book.put('switch-off', '禁用', locked && q('.srow-ctrl', locked))

    await go('about')
    const linkStyle = { width: '270px', margin: '0' }
    book.states('row-link', q('.about-link'), { style: linkStyle })
    book.states('row-log', all('.change')[1], { at: '.change-head', style: linkStyle })
    ui.closeSettingsModal()
    await gone('.settings-layer')
  }

  // --- 不在新标签页里的 ---
  // 工具栏菜单的底色写在它自己的页面上（popup.scss 的 html），取那份样式里现在生效的一条
  const popupGround = () => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(popupStyles)
    let ground = ''
    const read = (rules: CSSRuleList) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSStyleRule) {
          const color = rule.style.backgroundColor
          if (color && document.documentElement.matches(rule.selectorText) && parseCssColor(color)) ground = color
        } else if (rule instanceof CSSMediaRule && window.matchMedia(rule.conditionText).matches) read(rule.cssRules)
      }
    }
    read(sheet.cssRules)
    return ground
  }

  const popup = async () => {
    const style = { width: '232px', 'background-color': popupGround() }
    setPopupPage(POPUP_PAGES.fresh)
    let unmount = mountOne(ToolbarPopup, {}, pinia)
    await see('.toolbar-popup .mi')
    const el = q('.toolbar-popup')
    book.put('popup', '第 1 项悬停，第 2 项按下', el, {
      style,
      force: [
        { as: 'hover', at: 'li:nth-child(1) .mi' },
        { as: 'press', at: 'li:nth-child(2) .mi' },
      ],
    })
    book.put('popup', '第 1 项键盘聚焦', el, { style, force: [{ as: 'focus', at: 'li:nth-child(1) .mi' }] })
    unmount()
    setPopupPage(POPUP_PAGES.done)
    unmount = mountOne(ToolbarPopup, {}, pinia)
    await see('.toolbar-popup .mi:disabled')
    book.put('popup', '已经加过，禁用', q('.toolbar-popup'), { style })
    unmount()
  }

  // 要选了在线壁纸才有，放在整个页面收掉以后单独挂，免得真的去画壁纸
  const onlineWallpaper = async () => {
    const own = createPinia()
    const settingsStore = useSettingsStore(own)
    settingsStore.$patch({ backgroundLight: { type: 'spotlight', value: '' }, backgroundDark: { type: 'spotlight', value: '' } })
    await loadWallpaper(true)
    let unmount = mountOne(ContextMenu, { visible: true, x: 0, y: 0, shortcut: null }, own)
    await until(() => all('.context-menu li').length === 4)
    book.put('menu', '空白处，正用着在线壁纸', q('.context-menu'), { style: MENU })
    unmount()

    unmount = mountOne(WallpaperCredit, {}, own)
    await see('.wp-credit')
    const style = { position: 'relative', inset: 'auto', 'max-width': '100%' }
    const el = q('.wp-credit')
    book.put('credit', '平时', el, { style })
    book.put('credit', '鼠标移上去，心形悬停', el, { style, force: [{ as: 'hover', at: '.wp-credit-btn[aria-pressed]' }] })
    q('.wp-credit-btn[aria-pressed]')?.click()
    await see('.wp-credit.is-favorite')
    book.put('credit', '收藏过，翻页键盘聚焦', q('.wp-credit'), { style, force: [{ as: 'focus', at: '.wp-credit-btn' }] })
    unmount()
  }

  const run = async (scenes: Scene[]) => {
    for (const [name, shoot] of scenes) {
      try {
        await shoot()
      } catch (error) {
        book.problems.push(`${name}出错了：${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }

  await run([
    ['主页', home],
    ['图标上的字', tileHints],
    ['搜索框', searchBox],
    ['推荐列表', suggestions],
    ['二维码', qr],
    ['右键菜单', menus],
    ['通知条', toastShots],
    ['稍后读', shelf],
    ['添加快捷方式', addDialog],
    ['子页面', subLinksDialog],
    ['识图', lensDialog],
    ['设置', settings],
  ])
  page.unmount()
  page = null
  host.remove()
  await run([
    ['工具栏菜单', popup],
    ['在线壁纸', onlineWallpaper],
  ])
}
