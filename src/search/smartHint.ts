// 搜索框右边的“智能”提示：认出输入是什么（字符、JSON、编码、颜色、拍速、时间码、缓动曲线、算式、换算、时间戳、链接、时区），
// 以及回车、Tab 各做什么。按优先级只取一种；顺序和每种的行为都只在这里写一遍
import { evaluateExpression } from '../utils/calc'
import { describeChars, isAscii, isInvisible, parseCharQuery } from '../utils/charInfo'
import { detectFormat, formatColor, formatHex, parseColor, type ColorFormat } from '../utils/color'
import { CURRENCIES, formatAmount, parseConversion, plainAmount } from '../utils/convert'
import { findCodec, parseJsonInput, parseTimestamp, type JsonResult } from '../utils/devTools'
import { shortLink } from '../utils/linkText'
import { convertCurrency, type RateTable } from '../utils/rates'
import { findPlace, glance, type ZoneGlance } from '../utils/timezone'
import { resolveInput } from '../utils/url'
import { detectMedia, type MediaHint } from './mediaHint'

export type Smart =
  | { kind: 'color'; css: string; items: { format: ColorFormat; text: string }[] }
  | { kind: 'calc'; value: string }
  | { kind: 'convert'; text: string; copy: string | null; explicit: boolean; source: string }
  | { kind: 'link'; href: string; short: string; onlyLink: boolean }
  | { kind: 'zone'; glance: ZoneGlance }
  | { kind: 'json'; result: JsonResult }
  | MediaHint
  | {
      kind: 'char'
      items: { label: string; text: string; display: string }[]
      // 回车复制选中的一项；否则回车照常搜索，Tab 复制码点
      explicit: boolean
      pendingName: boolean
    }

export interface SmartContext {
  query: string
  // 这次输入是粘贴进来的
  pasted: boolean
  rates: RateTable | null
  ratesFailed: boolean
  now: Date
  // 粘贴的文字里找到的链接
  pastedLink: string | null
  // 有补全或关键词时，时区提示让给它们（只在走到最后才问）
  yieldToSuggest: () => boolean
  // 字符名称表是按需读的：名称还没读到时 pending 为 true
  charName: (codePoints: number[]) => { name: string | null; pending: boolean }
}

export const clip40 = (value: string) => (value.length > 40 ? value.slice(0, 39) + '…' : value)

// 颜色：Tab 在几种写法间切换，回车复制选中的那种
const COLOR_FORMATS: ColorFormat[] = ['hex', 'rgb', 'oklch']

const charSmart = (text: string, fromCode: boolean, ctx: SmartContext): Smart => {
  const details = describeChars(text)
  const { name, pending } = ctx.charName(details.codePoints)
  const glyph = isInvisible(text) ? '看不见的字符' : text
  const items = [
    { label: '字符', text, display: glyph },
    { label: '码点', text: details.code, display: details.code },
    { label: 'UTF-8', text: details.utf8, display: details.utf8 },
  ]
  if (name) items.push({ label: '名称', text: name, display: name })
  // 粘贴进来的字母、数字（比如“猫”）回车还是搜索
  const explicit = fromCode || !(/[\p{L}\p{N}]/u.test(text) || isAscii(text))
  return { kind: 'char', items, explicit, pendingName: name === null && pending }
}

const currencySmart = (
  conversion: { amount: number; from: string; to: string; explicit: boolean },
  ctx: SmartContext,
): Smart => {
  const table = ctx.rates
  const value = table ? convertCurrency(table, conversion.amount, conversion.from, conversion.to) : null
  const name = CURRENCIES[conversion.to] ?? conversion.to
  if (value === null || !table) {
    const waiting = !ctx.ratesFailed && (!table || !(conversion.from in table.rates))
    return {
      kind: 'convert',
      text: table && !waiting ? `没有 ${conversion.from} 或 ${conversion.to} 的汇率` : ctx.ratesFailed ? '没能取到汇率' : '正在取汇率…',
      copy: null,
      explicit: conversion.explicit,
      source: '',
    }
  }
  const date = new Date(table.updatedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
  return {
    kind: 'convert',
    text: `≈ ${formatAmount(value, true)} ${conversion.to}`,
    copy: plainAmount(value, true),
    explicit: conversion.explicit,
    source: `${name}，汇率来自 ${table.source}，${date} 更新`,
  }
}

export function detectSmart(ctx: SmartContext): Smart | null {
  if (!ctx.query) return null

  // 字符查找：u+2764，或者单个符号、emoji、粘贴进来的单个字
  const charQuery = parseCharQuery(ctx.query, ctx.pasted)
  if (charQuery) return charSmart(charQuery.text, charQuery.fromCode, ctx)

  const text = ctx.query.trim()
  if (!text) return null

  const json = parseJsonInput(text)
  if (json) return { kind: 'json', result: json }

  // 写明了 base64、url 的转换：回车复制
  const codec = findCodec(text)
  if (codec?.explicit) {
    return { kind: 'convert', text: '= ' + clip40(codec.value), copy: codec.value, explicit: true, source: codec.label }
  }

  const color = parseColor(text)
  if (color) {
    const inputFormat = detectFormat(text)
    return {
      kind: 'color',
      css: formatHex(color),
      // 和输入相同的写法排到最后，回车默认复制另一种
      items: [...COLOR_FORMATS]
        .sort((a, b) => Number(a === inputFormat) - Number(b === inputFormat))
        .map((format) => ({ format, text: formatColor(color, format) })),
    }
  }

  const media = detectMedia(text)
  if (media) return media

  const calc = evaluateExpression(text)
  if (calc !== null) return { kind: 'calc', value: calc }

  const conversion = parseConversion(text)
  if (conversion?.kind === 'unit') {
    return {
      kind: 'convert',
      text: `= ${formatAmount(conversion.result)} ${conversion.to}`,
      copy: plainAmount(conversion.result),
      explicit: conversion.explicit,
      source: '',
    }
  }
  if (conversion?.kind === 'currency') return currencySmart(conversion, ctx)

  const stamp = parseTimestamp(text, ctx.now.getTime())
  if (stamp) {
    return {
      kind: 'convert',
      text: `= ${stamp.text} ${stamp.weekday}`,
      copy: stamp.text,
      explicit: false,
      source: `按${stamp.unit}算，${stamp.relative}`,
    }
  }

  if (ctx.pastedLink) {
    const onlyLink = resolveInput(text).kind === 'url'
    return { kind: 'link', href: ctx.pastedLink, short: shortLink(ctx.pastedLink), onlyLink }
  }

  // 认出来的网址编码、base64：显示解码结果，Tab 复制
  if (codec) {
    return { kind: 'convert', text: '= ' + clip40(codec.value), copy: codec.value, explicit: false, source: codec.label }
  }

  if (ctx.yieldToSuggest()) return null
  const place = findPlace(text)
  if (place) return { kind: 'zone', glance: glance(place, ctx.now) }
  return null
}

// 回车、Tab 交给提示时要做的事。copy 复制，fill 填回输入框，cycle 换到下一种写法，open 打开链接，
// stop 什么也不做但按键算处理过了（拦下默认行为）
export type SmartAction =
  | { type: 'copy'; text: string; message?: string }
  | { type: 'fill'; text: string }
  | { type: 'cycle'; which: 'color' | 'char' | 'media' }
  | { type: 'open'; href: string }
  | { type: 'stop' }

export interface SmartSelection {
  color: number
  char: number
  media: number
}

const charCopy = (item: { label: string; text: string }): SmartAction => ({
  type: 'copy',
  text: item.text,
  message: '已复制' + item.label + (item.label === '字符' ? '' : ' ' + clip40(item.text)),
})

// 回车：null 表示提示不管，照常打开或搜索
export function smartEnter(smart: Smart | null, selection: SmartSelection, ignoreLink = false): SmartAction | null {
  if (!smart) return null
  switch (smart.kind) {
    case 'json':
      return smart.result.ok ? { type: 'copy', text: smart.result.pretty, message: '已复制格式化的 JSON' } : { type: 'stop' }
    // 颜色、算式、写了目标单位的换算：复制结果，输入框保持不变
    case 'color':
      return { type: 'copy', text: smart.items[selection.color].text }
    // 拍速、时间码、曲线：复制选中的那种写法
    case 'media':
      return { type: 'copy', text: smart.items[Math.min(selection.media, smart.items.length - 1)].text }
    case 'char':
      return smart.explicit ? charCopy(smart.items[Math.min(selection.char, smart.items.length - 1)]) : null
    case 'calc':
      return { type: 'copy', text: smart.value }
    case 'convert':
      if (!smart.explicit) return null
      return smart.copy !== null ? { type: 'copy', text: smart.copy } : { type: 'stop' }
    // 粘贴的文字里有链接：打开链接
    case 'link':
      return ignoreLink ? null : { type: 'open', href: smart.href }
    case 'zone':
      return null
  }
}

// Tab：null 表示提示不管，接着看关键词、补全；'pass' 表示到此为止，但让 Tab 照常移走焦点
export function smartTab(smart: Smart | null): SmartAction | 'pass' | null {
  if (!smart) return null
  switch (smart.kind) {
    case 'json':
      return smart.result.ok ? { type: 'copy', text: smart.result.minified, message: '已复制压缩的 JSON' } : { type: 'stop' }
    // 在几种写法间切换
    case 'color':
      return { type: 'cycle', which: 'color' }
    case 'media':
      return { type: 'cycle', which: 'media' }
    // 回车复制的：Tab 在字符、码点、UTF-8、名称间切换；否则 Tab 直接复制码点
    case 'char':
      return smart.explicit
        ? { type: 'cycle', which: 'char' }
        : { type: 'copy', text: smart.items[1].text, message: '已复制码点 ' + smart.items[1].text }
    // 把结果填回去接着算
    case 'calc':
      return { type: 'fill', text: smart.value }
    case 'convert':
      return smart.copy !== null ? { type: 'copy', text: smart.copy } : 'pass'
    case 'link':
    case 'zone':
      return null
  }
}
