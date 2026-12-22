// 搜索框里每个键做什么，只在这里决定：看一眼现在的样子（BoxView），给出一条命令（Command）。
// 不碰页面，命令由 useSearchBox 去做。返回 null 表示不管，交给浏览器照常处理。
//
// 要改回车的先后顺序看 enterCommand 和 submitCommand；要加一种提示不用动这里，改 smartHint.ts 就行。
import type { Completion } from '../utils/completion'
import type { DirectJump } from '../utils/directJump'
import type { SuggestionRow, UrlRow } from '../utils/suggest/rank'
import { resolveInput, urlWithTld } from '../utils/url'
import type { InlineFill } from './boxState'
import { smartEnter, smartTab, type Smart, type SmartAction, type SmartSelection } from './smartHint'

export interface SiteTag {
  name: string
  urlTemplate: string
  origin?: string // 用关键词进来的：退格退出时还给输入框
}

// 判断按键要看的东西
export interface BoxView {
  text: string // 输入框里显示的字
  sites: number // 有几个站内搜索标签
  composing: boolean
  // 推荐列表
  listOpen: boolean
  rows: readonly SuggestionRow[]
  selected: number // 预览的是第几行，-1 是没有
  // 补全
  fill: InlineFill | null // 补进输入框的网址
  fillUntouched: boolean
  ghost: string // 灰字
  completion: Completion | null
  shortcut: { id: string; name: string; url: string } | null // 补全命中、回车会打开的快捷方式
  // 按 Tab 能进的站
  keywordSite: SiteTag | null // 没有标签时，打的正好是关键词
  extraSite: SiteTag | null // 已经有标签时再加一个
  // 右边的提示
  smart: Smart | null
  pick: SmartSelection
  jump: DirectJump | null
  clipOpen: boolean // 正提示“打开刚复制的链接”
  qrTarget: string | null
  qrOpen: boolean
}

export type Command =
  | { do: 'nothing' } // 按键算处理过了，但什么也不做
  // 打开、搜索
  | { do: 'go'; url: string; newTab: boolean; typed?: string } // typed：记下打这些字时去了这个网页
  | { do: 'row'; row: SuggestionRow; newTab: boolean; foreground: boolean }
  | { do: 'shortcut'; shortcut: { id: string; url: string }; newTab: boolean }
  | { do: 'clip'; newTab: boolean }
  | { do: 'sites'; query: string; newTab: boolean }
  | { do: 'web'; query: string; newTab: boolean }
  | { do: 'smart'; action: SmartAction; newTab: boolean }
  // 推荐列表
  | { do: 'preview'; index: number } // -1：回到你打的字
  | { do: 'remove'; row: UrlRow }
  // 改输入框
  | { do: 'set'; text: string }
  | { do: 'dropFill' }
  | { do: 'dismiss' }
  | { do: 'qr'; open: boolean }
  // 站内搜索标签
  | { do: 'addSite'; site: SiteTag; clear: boolean } // clear：加上以后清空输入框
  | { do: 'popSite' }
  | { do: 'clearSites' }
  // 焦点
  | { do: 'grid' }
  | { do: 'blur' }

export interface KeyPress {
  key: string
  ctrl: boolean
  shift: boolean
  alt: boolean
  meta: boolean
}

export const keyCommand = (k: KeyPress, v: BoxView): Command | null => {
  // 输入法组字中的按键交给输入法
  if (v.composing) return null
  const plain = !k.ctrl && !k.meta && !k.alt
  if (v.listOpen && plain) {
    const move = listMove(k, v)
    if (move) return move
    if (k.key === 'Delete' && k.shift && v.selected >= 0) {
      const row = v.rows[v.selected]
      return row?.kind === 'url' && (row.inHistory || row.picked) ? { do: 'remove', row } : null
    }
  }
  switch (k.key) {
    case 'Enter':
      return enterCommand(k, v)
    case 'Tab':
      return plain && !k.shift ? tabCommand(v) : null
    case 'Escape':
      return escapeCommand(v)
    case 'ArrowRight':
      // 收下灰字
      return v.ghost && v.shortcut && plain && !k.shift ? { do: 'set', text: v.shortcut.name } : null
    case 'ArrowDown':
      return plain && !v.text && !v.sites ? { do: 'grid' } : null
    case 'Backspace':
    case 'Delete':
      // 第一下只收起灰字
      if (v.ghost) return { do: 'dismiss' }
      // 空框里退格：去掉最后一个标签
      return k.key === 'Backspace' && !v.text && v.sites ? { do: 'popSite' } : null
  }
  return null
}

// ↑↓ 在推荐里走，走过头回到你打的字；已经在预览时 Tab、Shift+Tab 也一样
const listMove = (k: KeyPress, v: BoxView): Command | null => {
  const tab = k.key === 'Tab' && v.selected >= 0
  if (k.key === 'ArrowDown' || (tab && !k.shift)) {
    return { do: 'preview', index: v.selected + 1 >= v.rows.length ? -1 : v.selected + 1 }
  }
  if (k.key === 'ArrowUp' || (tab && k.shift)) {
    return { do: 'preview', index: v.selected < 0 ? v.rows.length - 1 : v.selected - 1 }
  }
  return null
}

// 回车，从上到下第一条说了算
export const enterCommand = (k: KeyPress, v: BoxView): Command => {
  // Ctrl+回车：和地址栏一样补上 www. 和 .com，只算你打的字
  if (k.ctrl && !k.alt && !k.meta && !v.sites) {
    const url = urlWithTld(v.fill?.typed ?? v.text)
    if (url) return { do: 'go', url, newTab: k.shift }
  }
  // Alt+回车（Mac 上 ⌘+回车）：在新标签页打开
  const newTab = k.alt || k.meta
  // 选中的推荐；Shift+回车在后台打开
  const row = v.rows[v.selected]
  if (row) return { do: 'row', row, newTab: newTab || k.shift, foreground: newTab }
  // 补进输入框的网址
  if (v.fill) return { do: 'go', url: v.fill.url, newTab, typed: v.fill.typed }
  // 编号直达、粘贴的链接：Shift+回车不打开，就搜这些字
  if (k.shift) return submitCommand(v, { newTab, asText: !!v.jump || v.smart?.kind === 'link' })
  if (v.jump?.sure) {
    return { do: 'row', row: { kind: 'jump', key: '', url: v.jump.url, label: '', target: '' }, newTab, foreground: newTab }
  }
  // 空框：打开刚复制的链接
  if (v.clipOpen) return { do: 'clip', newTab }
  return submitCommand(v, { newTab, asText: false })
}

// 把框里的字交出去；点搜索按钮也走这里
export const submitCommand = (v: BoxView, { newTab, asText }: { newTab: boolean; asText: boolean }): Command => {
  const text = v.text.trim()
  if (!text) return { do: 'nothing' }
  if (v.sites) return { do: 'sites', query: text, newTab }
  // 颜色、算式、写了目标单位的换算等：复制结果，输入框不变；粘贴的文字里有链接：打开链接
  const action = smartEnter(v.smart, v.pick, asText)
  if (action) return { do: 'smart', action, newTab }
  if (v.shortcut) return { do: 'shortcut', shortcut: v.shortcut, newTab }
  if (asText) return { do: 'web', query: text, newTab }
  if (v.fill) return { do: 'go', url: v.fill.url, newTab, typed: v.fill.typed }
  const target = resolveInput(v.text, { browserSchemes: true })
  if (target.kind === 'url') return { do: 'go', url: target.url, newTab, typed: v.text }
  return target.query ? { do: 'web', query: target.query, newTab } : { do: 'nothing' }
}

// Tab，从上到下：提示 → 关键词 → 再加一个标签 → 补全到的站 → 二维码；都没有就照常移走焦点
const tabCommand = (v: BoxView): Command | null => {
  const action = smartTab(v.smart)
  if (action === 'pass') return null
  if (action) return { do: 'smart', action, newTab: false }
  if (v.keywordSite) return { do: 'addSite', site: v.keywordSite, clear: false }
  if (v.extraSite) return { do: 'addSite', site: v.extraSite, clear: true }
  if (v.completion?.site) {
    const { name, urlTemplate } = v.completion.site
    return { do: 'addSite', site: { name, urlTemplate }, clear: false }
  }
  return v.qrTarget && !v.shortcut ? { do: 'qr', open: !v.qrOpen } : null
}

// Esc 一次退一步：预览 → 补出来的字 → 二维码 → 灰字 → 标签 → 你打的字 → 离开输入框
const escapeCommand = (v: BoxView): Command => {
  if (v.selected >= 0) return { do: 'preview', index: -1 }
  if (v.fillUntouched) return { do: 'dropFill' }
  if (v.qrOpen) return { do: 'qr', open: false }
  if (v.ghost) return { do: 'dismiss' }
  if (v.sites) return { do: 'clearSites' }
  if (v.text) return { do: 'set', text: '' }
  return { do: 'blur' }
}
