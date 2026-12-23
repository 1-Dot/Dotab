// 搜索框的逻辑（不含界面）。三块拼起来：
//   search/boxState.ts  状态只有一份，发生什么就算出下一份
//   search/boxKeys.ts   每个键做什么
//   这里               从状态算出补全、提示、推荐列表，把命令变成动作（打开、搜索、复制……）
// 组件把输入框的事件交进来，把这里的结果画出来；输入框的读写都走 port，所以不挂组件也能跑。
import { computed, shallowRef, watch, type Ref } from 'vue'
import { findKeyword, keywordBySpace } from '../data/keywords'
import { fillTemplate, preferCustomSearch } from '../data/siteSearch'
import {
  activeFill,
  blurBox,
  caretAtEnd,
  composeText,
  dismiss,
  dropFill,
  emptyBox,
  endCompose,
  fillUntouched,
  focusBox,
  keepPreview,
  leavePreview,
  moveCaret,
  nextPick,
  offerFill,
  pressEmpty,
  previewRow,
  setQr,
  setText,
  shownText,
  sitesChanged,
  startCompose,
  typeText,
  type BoxState,
  type Caret,
} from '../search/boxState'
import { keyCommand, submitCommand, type BoxView, type Command, type KeyPress, type SiteTag } from '../search/boxKeys'
import type { SmartAction } from '../search/smartHint'
import { openPage, type OpenRequest } from '../open/openPage'
import { gridSpot, type Spot } from '../open/spot'
import { useSettingsStore } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { MAX_SITE_SEARCH, useUiStore } from '../stores/ui'
import { stripTracking } from '../utils/cleanUrl'
import { findCompletion } from '../utils/completion'
import { findCodec, parseJsonInput } from '../utils/devTools'
import { findDirectJump } from '../utils/directJump'
import { searchWeb } from '../utils/search'
import { deleteHistoryUrl, openInNewTab, openSearchTabs } from '../utils/suggest/browser'
import type { SuggestionRow, UrlRow } from '../utils/suggest/rank'
import { resolveInput } from '../utils/url'
import { useSmartHint } from './useSmartHint'
import { useSuggestions } from './useSuggestions'

// 输入框的读写。组件给真的，测试给假的
export interface InputPort {
  value(): string
  caret(): Caret
  write(text: string, caret: Caret): void // 和现在一样就不动
  blur(): void
}

export interface SearchBoxOptions {
  port: InputPort
  clip: { link: Ref<string | null>; dismiss(): void } // 刚复制的链接
  focusGrid(): void // 把焦点交给快捷方式
  // 点的（或选中的）那一块在页面上哪里，页面从那里展开；没画出来时是 null
  spots?: { row(index: number): Spot | null; clip(): Spot | null }
}

const rowText = (row: SuggestionRow) => (row.kind === 'search' ? row.text : row.kind === 'jump' ? row.target : row.url)

export function useSearchBox({ port, clip, focusGrid, spots }: SearchBoxOptions) {
  const ui = useUiStore()
  const shortcuts = useShortcutsStore()
  const toast = useToastStore()
  const settings = useSettingsStore()

  // --- 状态 ---
  const state = shallowRef<BoxState>(emptyBox())
  // 光标可能刚被鼠标或长按的方向键挪过，变之前先看一眼
  const current = (): BoxState => ({ ...state.value, caret: port.caret() })
  const apply = (next: BoxState) => {
    state.value = next
    // 组字中输入框归浏览器管，写了会打断输入法
    if (!next.composing) port.write(shownText(next), next.caret)
  }

  const text = computed(() => shownText(state.value))
  const typed = computed(() => state.value.typed)
  const focused = computed(() => state.value.focused)
  const fill = computed(() => activeFill(state.value))

  const sites = computed(() => ui.siteSearches)
  const inSite = computed(() => sites.value.length > 0)
  const composing = computed(() => state.value.composing)
  const previewing = computed(() => !!state.value.preview)
  // 组字中、预览推荐时，不补全也不提示
  const editing = computed(() => !composing.value && !previewing.value)

  // --- 补全和关键词 ---
  const completion = computed(() =>
    editing.value && !inSite.value ? findCompletion(text.value, shortcuts.shortcuts) : null,
  )
  const shortcut = computed(() => (state.value.dismissed ? null : (completion.value?.shortcut ?? null)))
  const ghost = computed(() =>
    state.value.focused && !state.value.dismissed && caretAtEnd(state.value) ? (completion.value?.rest ?? '') : '',
  )

  // 关键词对应的站；它的快捷方式改过搜索网址的，跟着用改过的
  const siteOfKeyword = (word: string) => {
    const site = findKeyword(word)
    return site && preferCustomSearch(site, shortcuts.shortcuts)
  }

  // 打的正好是关键词（yt、b）：没有标签时空格或 Tab 进那个站
  const keywordSite = computed<SiteTag | null>(() => {
    if (!editing.value || inSite.value) return null
    const origin = text.value.trim()
    const site = siteOfKeyword(origin)
    return site && { name: site.name, urlTemplate: site.urlTemplate, origin }
  })
  // 已经有标签时再加一个：打关键词或名字，只在 Tab 时加，空格照常打字
  const extraSite = computed<SiteTag | null>(() => {
    if (!editing.value || !inSite.value || sites.value.length >= MAX_SITE_SEARCH) return null
    const word = text.value
    if (!word || word !== word.trim()) return null
    const keyword = siteOfKeyword(word)
    const found = keyword ?? findCompletion(word, shortcuts.shortcuts)?.site
    if (!found || sites.value.some((s) => s.urlTemplate === found.urlTemplate)) return null
    return { name: found.name, urlTemplate: found.urlTemplate, origin: keyword ? word : undefined }
  })
  // 单字母的 b 也能用，只是不提示，免得打字时一闪一闪
  const quiet = computed(() => text.value.length < 2 || text.value !== text.value.trim())
  const keywordHint = computed(() =>
    keywordSite.value && !quiet.value
      ? { name: keywordSite.value.name, key: keywordBySpace(text.value) ? '空格' : 'Tab' }
      : null,
  )
  const extraSiteHint = computed(() => (quiet.value ? null : extraSite.value))

  // --- 右边的智能提示 ---
  const smart = useSmartHint({
    text,
    enabled: computed(() => editing.value && !inSite.value),
    visible: focused,
    pasted: computed(() => state.value.pasted),
    pastedLink: computed(() => state.value.pastedLink),
    yieldToSuggest: () => !!completion.value || !!keywordHint.value,
  })

  const qrTarget = computed(() => {
    if (!editing.value || inSite.value) return null
    if (smart.value) return smart.value.kind === 'link' ? smart.value.href : null
    const target = resolveInput(text.value.trim())
    return target.kind === 'url' ? target.url : null
  })
  const qrOpen = computed(() => state.value.qrOpen)

  // --- 推荐 ---
  // JSON、要编码解码的文字可能有密钥之类的，不发给搜索引擎
  const sensitive = computed(() => {
    const words = typed.value.trim()
    return words.length > 200 || !!parseJsonInput(words) || !!findCodec(words)
  })
  const suggestions = useSuggestions({
    query: computed(() => (sensitive.value ? '' : typed.value)),
    active: focused,
    // 一个标签时用这个网站自己的联想（有的话）；几个标签时各站联想混在一起说不清，按普通网页搜索出
    site: computed(() =>
      sites.value.length <= 1
        ? (sites.value[0] ?? null)
        : { name: sites.value.map((s) => s.name).join('、'), urlTemplate: '' },
    ),
  })

  // 编号直达：BV 号、av 号、owner/repo、npm 包。几个标签一起搜时回车就是各开一个，不直达
  const jump = computed(() => {
    if (composing.value || sites.value.length > 1) return null
    const found = findDirectJump(typed.value, sites.value[0]?.urlTemplate)
    if (!found || found.sure) return found
    // 去过这个仓库就算有把握
    const key = 'u:' + found.url.replace(/^https:\/\//, '').toLowerCase()
    return { ...found, sure: suggestions.rows.value.some((r) => r.kind === 'url' && r.key === key) }
  })
  const sureJump = computed(() => !previewing.value && !!jump.value?.sure)

  const rows = computed<SuggestionRow[]>(() => {
    const list = suggestions.rows.value
    const j = jump.value
    if (!j) return list
    return [
      { kind: 'jump', key: 'j:' + j.url, url: j.url, label: j.label, target: j.target },
      ...list.filter((r) => r.kind !== 'url' || r.url.replace(/\/$/, '') !== j.url),
    ]
  })
  // 预览的是第几行。按 key 找，列表重排以后框里的字、选中的行、回车打开的还是同一个
  const selected = computed(() => {
    const key = state.value.preview?.key
    return key === undefined ? -1 : rows.value.findIndex((r) => r.key === key)
  })
  // 预览的那一行不在了：回到你打的字
  watch(rows, () => {
    if (state.value.preview && selected.value < 0) apply(leavePreview(current()))
  })

  const listVisible = computed(
    () =>
      focused.value &&
      !qrOpen.value &&
      (!!typed.value.trim() || (state.value.zeroOpen && !inSite.value)) &&
      smart.value?.kind !== 'json' &&
      rows.value.length > 0,
  )
  const jsonVisible = computed(() => focused.value && smart.value?.kind === 'json' && smart.value.result.ok)
  const clipVisible = computed(() => !!clip.link.value && !text.value && !inSite.value && !composing.value)

  // 右边有没有东西要提示
  const tabsHint = computed(() => (sites.value.length > 1 && text.value.trim() && !previewing.value ? sites.value.length : 0))
  const opensHint = computed(() => !!shortcut.value || !!fill.value || sureJump.value)
  const hintVisible = computed(
    () =>
      focused.value &&
      (!!smart.value ||
        !!extraSiteHint.value ||
        !!tabsHint.value ||
        !!keywordHint.value ||
        !!completion.value?.site ||
        opensHint.value ||
        !!qrTarget.value),
  )

  // --- 行内补全 ---
  // 推荐里有可以补的网址时补进去；快捷方式、关键词、编号直达、智能提示优先
  const fillYields = (url: string) => {
    if (inSite.value || sensitive.value || keywordHint.value || jump.value) return true
    if (smart.value && !state.value.fill) return true
    // 快捷方式名字也能补时：同一个网站就用快捷方式；不同网站时，明显更常去的那个优先
    const own = completion.value?.shortcut
    return (
      !!own &&
      (suggestions.sameSite(own.url, url) || suggestions.siteWeight(url) <= suggestions.siteWeight(own.url) * 1.5)
    )
  }
  const tryFill = () => {
    const found = suggestions.autofill.value
    if (!found || fillYields(found.url)) return
    const next = offerFill(current(), found)
    if (next) apply(next)
  }
  watch(() => suggestions.autofill.value, tryFill)

  // --- 打开和搜索 ---
  const clean = (url: string) => (settings.suggest.stripTracking ? stripTracking(url) : url)
  const clear = () => apply(setText(current(), ''))
  // 在这个标签页打开，框里的字和标签清掉。直接回车打开网址或搜索时没有 from，直接跳
  const leave = (request: OpenRequest) => {
    openPage(request)
    clear()
    ui.clearSiteSearch()
  }

  const go = (raw: string, newTab: boolean) => {
    const url = clean(raw)
    if (newTab) openInNewTab(url, true)
    else leave({ url })
  }

  // 在标签的站里搜：几个标签就各开一个标签页
  const searchSites = (query: string, newTab: boolean, foreground: boolean, from?: Spot | null) => {
    const urls = sites.value.map((site) => fillTemplate(site.urlTemplate, query))
    if (newTab) return urls.length === 1 ? openInNewTab(urls[0], foreground) : void openSearchTabs(urls, { inPlace: false, foreground })
    leave({ url: urls[0], from, ...(urls.length > 1 && { leave: () => void openSearchTabs(urls, { inPlace: true }) }) })
  }

  const web = (query: string, newTab: boolean, from?: Spot | null) => {
    if (newTab) return searchWeb(query, true)
    openPage({ url: '', from, leave: () => searchWeb(query) })
    clear()
  }

  const openRow = (row: SuggestionRow, newTab: boolean, foreground = false) => {
    // 直接回车的编号直达没有选中哪一行（key 是空的），也就没有 from
    const from = newTab ? null : spots?.row(rows.value.findIndex((r) => r.key === row.key))
    if (row.kind === 'search') {
      return inSite.value ? searchSites(row.text, newTab, foreground, from) : web(row.text, newTab, from)
    }
    // 记下这次打的字选了这个网页
    suggestions.remember(typed.value, row.url, row.kind === 'url' ? row.title : '')
    if (newTab) return openInNewTab(clean(row.url), foreground)
    if (row.kind === 'url' && row.source === 'tab' && row.tabId !== undefined && row.windowId !== undefined) {
      return openPage({ url: row.url, from, switchTo: { id: row.tabId, windowId: row.windowId }, onSwitched: clear })
    }
    leave({ url: clean(row.url), from })
  }

  // 补全到的快捷方式：和点它的图标一样，也从图标展开
  const openShortcut = ({ id, url }: { id: string; url: string }) => {
    ui.setActiveShortcut(id)
    leave({ url, from: gridSpot(id), home: id, switchTo: 'site', onSwitched: () => ui.setActiveShortcut(null) })
  }

  const openClip = (newTab = false) => {
    const href = clip.link.value
    if (!href) return
    if (newTab) openInNewTab(clean(href), true)
    else openPage({ url: clean(href), from: spots?.clip() })
    clip.dismiss()
  }

  // 从浏览记录里删掉这一条
  const removeRow = (row: UrlRow) => {
    if (!row.inHistory && !row.picked) return
    if (row.key === state.value.preview?.key) apply(leavePreview(current()))
    const urls = row.inHistory ? suggestions.historyUrlsFor(row.url) : []
    void Promise.all(urls.map((url) => deleteHistoryUrl(url))).then((done) => {
      if (done.every(Boolean)) suggestions.forget(row.url)
      else toast.show('没能从浏览记录中删除')
    })
  }

  const copy = (value: string, message?: string) => {
    const brief = value.length > 60 ? value.slice(0, 59) + '…' : value
    navigator.clipboard
      ?.writeText(value)
      .then(() => toast.show(message ?? `已复制 ${brief}`, { duration: 2500 }))
      .catch(() => toast.show(`结果是 ${value}，没能写入剪贴板`))
  }

  const runSmart = (action: SmartAction, newTab: boolean) => {
    const hint = smart.value
    if (action.type === 'copy') copy(action.text, action.message)
    else if (action.type === 'fill') apply(setText(current(), action.text))
    else if (action.type === 'open') go(action.href, newTab)
    else if (action.type === 'cycle' && hint?.kind === action.which) {
      apply(nextPick(current(), action.which, hint.items.length))
    }
  }

  // --- 站内搜索标签 ---
  // 标签也会从别处加进来（把快捷方式拖进搜索框、右键菜单），所以看着数量变
  watch(
    () => sites.value.length,
    (count, before) => apply(sitesChanged(current(), count > 0 && !before)),
    { flush: 'sync' },
  )

  const popSite = () => {
    const removed = ui.popSiteSearch()
    // 从关键词进来的，把关键词还给输入框
    if (removed?.origin) apply(setText(current(), removed.origin))
  }

  // B站 这类要权限的：在下拉底部点“允许”时问 Chrome
  const acceptOffer = () => {
    const name = suggestions.siteOffer.value?.name ?? ''
    void suggestions.acceptOffer().then((granted) => {
      if (!granted) toast.show(`没有拿到权限，${name} 标签下继续用搜索引擎的联想`)
    })
  }

  // 补全命中的快捷方式，图标下亮一个小点
  watch(
    () => (focused.value ? (shortcut.value?.id ?? null) : null),
    (id) => ui.setMatchedShortcut(id),
  )

  // --- 按键 ---
  const view = (): BoxView => ({
    text: text.value,
    sites: sites.value.length,
    composing: composing.value,
    listOpen: listVisible.value,
    rows: rows.value,
    selected: selected.value,
    fill: fill.value,
    fillUntouched: fillUntouched(state.value),
    ghost: ghost.value,
    completion: completion.value,
    shortcut: shortcut.value,
    keywordSite: keywordSite.value,
    extraSite: extraSite.value,
    smart: smart.value,
    pick: state.value.pick,
    jump: jump.value,
    clipOpen: clipVisible.value,
    qrTarget: qrTarget.value,
    qrOpen: qrOpen.value,
  })

  const run = (c: Command) => {
    switch (c.do) {
      case 'nothing':
        return
      case 'go':
        if (c.typed !== undefined && !sensitive.value && /^https?:/i.test(c.url)) suggestions.remember(c.typed, c.url)
        return go(c.url, c.newTab)
      case 'row':
        return openRow(c.row, c.newTab, c.foreground)
      case 'shortcut':
        return c.newTab ? openInNewTab(c.shortcut.url, true) : openShortcut(c.shortcut)
      case 'clip':
        return openClip(c.newTab)
      case 'sites':
        return searchSites(c.query, c.newTab, true)
      case 'web':
        return web(c.query, c.newTab)
      case 'smart':
        return runSmart(c.action, c.newTab)
      case 'preview': {
        const row = rows.value[c.index]
        return apply(row ? previewRow(current(), { key: row.key, text: rowText(row) }) : leavePreview(current()))
      }
      case 'remove':
        return removeRow(c.row)
      case 'set':
        return apply(setText(current(), c.text))
      case 'dropFill':
        return apply(dropFill(current()))
      case 'dismiss':
        return apply(dismiss(current()))
      case 'qr':
        return apply(setQr(current(), c.open))
      case 'addSite':
        if (ui.activateSiteSearch(c.site) && c.clear) clear()
        return
      case 'popSite':
        return popSite()
      case 'clearSites':
        return ui.clearSiteSearch()
      case 'grid':
        return focusGrid()
      case 'blur':
        return port.blur()
    }
  }

  // --- 输入框的事件 ---
  const onKeydown = (event: KeyboardEvent) => {
    // 有的输入法不标 isComposing，只给 229
    if (event.isComposing || event.keyCode === 229) return
    state.value = current()
    // 预览时左右挪光标：那一行的字算你打的，再看这个键做什么
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) state.value = keepPreview(state.value)
    const press: KeyPress = {
      key: event.key,
      ctrl: event.ctrlKey,
      shift: event.shiftKey,
      alt: event.altKey,
      meta: event.metaKey,
    }
    const command = keyCommand(press, view())
    if (!command) return
    // Esc 不拦：全屏时它还要退出全屏
    if (event.key !== 'Escape') event.preventDefault()
    run(command)
  }

  const onInput = (event: Event) => {
    if (state.value.composing) return apply(composeText(current()))
    const { inputType: type = '', data = null } = event as InputEvent
    apply(typeText(state.value, { value: port.value(), type, caret: port.caret() }))
    // 关键词后面打了空格：进站内搜索
    if (type !== 'insertText' || (data !== ' ' && data !== '　') || inSite.value) return
    const word = /^(\S+)[ 　]$/.exec(text.value)?.[1]
    if (word && keywordBySpace(word) && keywordSite.value) ui.activateSiteSearch(keywordSite.value)
  }

  return {
    // 状态
    state,
    text,
    typed,
    focused,
    ghost,
    fill,
    completion,
    shortcut,
    keywordHint,
    extraSiteHint,
    smart,
    qrTarget,
    qrOpen,
    rows,
    selected,
    listVisible,
    jsonVisible,
    clipVisible,
    tabsHint,
    opensHint,
    hintVisible,
    siteOffer: suggestions.siteOffer,
    // 事件
    onKeydown,
    onInput,
    onCaret: () => apply(moveCaret(state.value, port.caret())),
    onFocus: () => apply(focusBox(state.value, port.caret())),
    onBlur: () => apply(blurBox(current())),
    onPress: () => {
      if (!text.value && !inSite.value) apply(pressEmpty(current()))
    },
    onCompositionStart: () => apply(startCompose(current())),
    onCompositionEnd: () => {
      apply(endCompose(state.value, port.value(), port.caret()))
      tryFill()
    },
    // 别处来的动作
    submit: () => run(submitCommand(view(), { newTab: false, asText: false })),
    dropText: (value: string) =>
      apply(typeText(current(), { value, type: 'insertFromDrop', caret: { start: value.length, end: value.length } })),
    openRow,
    removeRow,
    openClip,
    copy,
    acceptOffer,
    declineOffer: suggestions.declineOffer,
  }
}
