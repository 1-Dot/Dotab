// 搜索框的状态，整个就是下面这一份。输入框里显示什么由 shownText 现算，不另外存，所以不会和别的对不上。
//
// 每个函数都是“旧状态 + 发生了什么 → 新状态”，不碰页面、不碰 Vue，单独就能测。
// 要加新的状态，先想能不能从已有的算出来；算不出来再加一项，并在 change 里想清楚字变了它要不要跟着清掉。
import { findLinkInText } from '../utils/linkText'

export interface Caret {
  start: number
  end: number
}

// 行内补全：像地址栏一样把常去的网址补进输入框，补出来的部分选中。
// 接着打字会盖掉选中的部分，退格删掉它，回车打开，→、End 或点一下收下（收下后 typed 就是整个网址）
export interface InlineFill {
  typed: string // 补的时候你打的字
  full: string // 补全后的整串
  url: string
}

export interface BoxState {
  typed: string // 你打的字：推荐、编号直达都按它来
  fill: InlineFill | null
  // 方向键选中的推荐行：框里先显示它的字。按 key 记，列表重排了选中的还是同一行
  preview: { key: string; text: string } | null
  caret: Caret
  focused: boolean
  composing: boolean // 输入法组字中，框里的字由浏览器管着
  dismissed: boolean // 按了 Esc、退格或 Delete，这次不再补全
  zeroOpen: boolean // 空搜索框被点了一下：列出空框时的推荐（其他设备的标签页）
  qrOpen: boolean
  pasted: boolean // 现在的字是刚粘贴或拖进来的
  pastedLink: string | null // 粘贴的文字里找到的链接
  pick: { color: number; char: number; media: number } // 颜色、字符、拍速和曲线提示里选中第几种写法
}

export const emptyBox = (): BoxState => ({
  typed: '',
  fill: null,
  preview: null,
  caret: { start: 0, end: 0 },
  focused: false,
  composing: false,
  dismissed: false,
  zeroOpen: false,
  qrOpen: false,
  pasted: false,
  pastedLink: null,
  pick: { color: 0, char: 1, media: 0 },
})

// --- 从状态里读 ---

// 输入框里显示的字（组字中除外）
export const shownText = (s: BoxState): string => s.preview?.text ?? s.fill?.full ?? s.typed

export const caretAtEnd = (s: BoxState): boolean => {
  const size = shownText(s).length
  return s.caret.start === size && s.caret.end === size
}

// 现在起作用的补全（收下以后也算，回车还是打开它）
export const activeFill = (s: BoxState): InlineFill | null => (s.preview || s.composing ? null : s.fill)

// 补全还没被动过：选中的正好是补出来的那段
export const fillUntouched = (s: BoxState): boolean =>
  !!s.fill &&
  !s.preview &&
  s.fill.typed === s.typed &&
  s.caret.start === s.typed.length &&
  s.caret.end === s.fill.full.length

// --- 变化 ---

const atEnd = (text: string): Caret => ({ start: text.length, end: text.length })

// 以“u+”“\u”这类写法开头的，字符提示先选字符本身，否则先选码点
const firstPick = (text: string) => ({ color: 0, char: /^\s*(?:[uU]\+|\\u|&#)/.test(text) ? 0 : 1, media: 0 })

// 所有变化都从这里过：框里的字变了，二维码收起，提示里的选择回到第一种
const change = (s: BoxState, patch: Partial<BoxState>): BoxState => {
  const next = { ...s, ...patch }
  const text = shownText(next)
  if (text !== shownText(s)) {
    next.qrOpen = false
    next.pick = firstPick(text)
  }
  return next
}

export interface TextInput {
  value: string // 输入框里现在的整串字
  type: string // InputEvent.inputType；组字结束时是空的
  caret: Caret
}

const isPaste = (type: string) => type === 'insertFromPaste' || type === 'insertFromDrop'

const linkAfter = (s: BoxState, { value, type }: TextInput): string | null => {
  // 粘贴进来的文字里有链接就记下；再打字就不算了，删几个字而链接还在的还算
  if (isPaste(type)) return findLinkInText(value)
  if (type.startsWith('insert') || !findLinkInText(value)) return null
  return s.pastedLink
}

// 打的字顺着补全往下走时，补全当场留着，不等浏览记录重新查，免得一闪
const fillAfter = (s: BoxState, { value, type, caret }: TextInput): InlineFill | null => {
  const old = s.fill
  if (type !== 'insertText' || !old || caret.start !== value.length || caret.end !== value.length) return null
  // 正好打到最后一个字：等于收下
  if (value === old.full) return old
  const goesOn =
    value.length > old.typed.length &&
    value.length < old.full.length &&
    old.full.toLowerCase().startsWith(value.toLowerCase())
  return goesOn ? { typed: value, full: value + old.full.slice(value.length), url: old.url } : null
}

// 你改了框里的字：打字、删除、粘贴
export const typeText = (s: BoxState, input: TextInput): BoxState => {
  const { value, type, caret } = input
  const fill = fillAfter(s, input)
  return change(s, {
    typed: value,
    fill,
    preview: null,
    caret: fill ? { start: value.length, end: fill.full.length } : caret,
    // 删除时不重新补全，免得删一个字又补回来
    dismissed: type.startsWith('delete'),
    zeroOpen: false,
    pasted: isPaste(type),
    pastedLink: linkAfter(s, input),
  })
}

// 别处的文字、链接拖了进来，接着就能搜。链接整个换掉框里的字；文字接在你已经打的字后面，不冲掉。
// 输入框只有一行，换行收成空格
export const dropInto = (s: BoxState, dropped: { text: string; link: boolean }): BoxState => {
  const words = dropped.text.replace(/\s*[\r\n]\s*/g, ' ').trim()
  if (!words) return s
  const before = dropped.link ? '' : keepPreview(s).typed.trim()
  const value = before ? `${before} ${words}` : words
  return typeText(s, { value, type: 'insertFromDrop', caret: atEnd(value) })
}

// 程序改框里的字：清空、收下灰字、把结果填回去、还原关键词
export const setText = (s: BoxState, text: string): BoxState =>
  change(s, { typed: text, fill: null, preview: null, caret: atEnd(text), pasted: false, pastedLink: null })

// 光标动过了（松键、点击、拿到焦点）：补全的那段不再正好选中，就算你收下了
export const moveCaret = (s: BoxState, caret: Caret): BoxState => {
  const next = { ...s, caret }
  if (s.composing || s.preview || !s.fill || fillUntouched(next)) return next
  return { ...next, typed: s.fill.full }
}

export const focusBox = (s: BoxState, caret: Caret): BoxState => moveCaret({ ...s, focused: true }, caret)

export const blurBox = (s: BoxState): BoxState => ({ ...keepPreview(s), focused: false, zeroOpen: false, qrOpen: false })

// 鼠标点了一下空搜索框
export const pressEmpty = (s: BoxState): BoxState => ({ ...s, zeroOpen: true })

// --- 输入法 ---

export const startCompose = (s: BoxState): BoxState => ({ ...s, composing: true, qrOpen: false })

// 组字中途：正在组的字还不算你打的，推荐停在组字之前
export const composeText = (s: BoxState): BoxState =>
  change(keepPreview(s), { fill: null, dismissed: false, zeroOpen: false, pasted: false, pastedLink: null })

export const endCompose = (s: BoxState, value: string, caret: Caret): BoxState =>
  typeText({ ...s, composing: false }, { value, type: '', caret })

// --- 行内补全 ---

// 有网址可以补：能补就返回补好的状态，不能补返回 null。
// 要不要让给快捷方式、关键词这些，由外面先判断
export const offerFill = (s: BoxState, found: { text: string; url: string }): BoxState | null => {
  if (!s.focused || s.dismissed || s.preview || s.composing) return null
  if (s.fill) {
    // 已经补过：只在还没被动过、要补的变了时换掉
    if (!fillUntouched(s)) return null
    if (s.fill.url === found.url && s.fill.full.toLowerCase() === found.text.toLowerCase()) return null
  } else if (!caretAtEnd(s)) {
    return null
  }
  const { typed } = s
  if (!typed || found.text.length <= typed.length || !found.text.toLowerCase().startsWith(typed.toLowerCase())) return null
  const full = typed + found.text.slice(typed.length)
  return change(s, { fill: { typed, full, url: found.url }, caret: { start: typed.length, end: full.length } })
}

// 退回你打的字，这次不再补
export const dropFill = (s: BoxState): BoxState => change(s, { fill: null, caret: atEnd(s.typed), dismissed: true })

// 收起灰字，这次不再补
export const dismiss = (s: BoxState): BoxState => ({ ...s, dismissed: true })

// --- 推荐列表的预览 ---

export const previewRow = (s: BoxState, row: { key: string; text: string }): BoxState =>
  change(s, { preview: row, caret: atEnd(row.text), qrOpen: false })

// 回到你打的字；选推荐之前有行内补全的，连补全一起还原
export const leavePreview = (s: BoxState): BoxState => {
  if (!s.preview) return s
  const { fill, typed } = s
  const caret = fill && fill.typed === typed ? { start: typed.length, end: fill.full.length } : atEnd(fill?.full ?? typed)
  return change(s, { preview: null, caret })
}

// 预览的那一行算你打的字，接着编辑
export const keepPreview = (s: BoxState): BoxState =>
  s.preview ? { ...s, typed: s.preview.text, preview: null, fill: null, pasted: false, pastedLink: null } : s

// --- 其他 ---

// 站内搜索标签变了。第一个标签进来时清空输入框，之后再加的，你打的字留着
export const sitesChanged = (s: BoxState, first: boolean): BoxState => ({
  ...(first ? setText(s, '') : s),
  dismissed: false,
  qrOpen: false,
})

export const setQr = (s: BoxState, open: boolean): BoxState => ({ ...s, qrOpen: open })

// 有几种写法的提示：换到下一种
export const nextPick = (s: BoxState, which: keyof BoxState['pick'], count: number): BoxState => ({
  ...s,
  pick: { ...s.pick, [which]: (s.pick[which] + 1) % count },
})
