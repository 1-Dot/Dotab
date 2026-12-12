// 颜色解析和换算：HEX、RGB、HSL、OKLCH。
// 搜索框的颜色预览和“跟随背景”强调色都用这里。

export interface Rgb {
  r: number // 0–255
  g: number
  b: number
  alpha: number // 0–1
}

export interface Oklch {
  l: number // 0–1
  c: number
  h: number // 角度
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

// --- 解析 ---

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

function parseHex(text: string): Rgb | null {
  const m = HEX.exec(text)
  if (!m) return null
  let hex = m[1]
  if (hex.length <= 4) hex = hex.split('').map((c) => c + c).join('')
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16)
  return { r: n(0), g: n(2), b: n(4), alpha: hex.length === 8 ? n(6) / 255 : 1 }
}

// 函数写法里的数字：支持百分号、角度单位，逗号或空格分隔，斜杠后面是透明度
function functionArgs(text: string, name: string): string[] | null {
  const m = new RegExp(`^${name}a?\\(\\s*([^)]*)\\)$`, 'i').exec(text)
  if (!m) return null
  const body = m[1].replace(/\s*\/\s*/, ' / ')
  const parts = body.split(/\s*,\s*|\s+/).filter(Boolean)
  const slash = parts.indexOf('/')
  if (slash !== -1) parts.splice(slash, 1)
  return parts
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i

function num(token: string | undefined, percentScale: number): number | null {
  if (token === undefined) return null
  if (token.endsWith('%')) {
    const v = token.slice(0, -1)
    return NUMBER.test(v) ? (Number(v) / 100) * percentScale : null
  }
  return NUMBER.test(token) ? Number(token) : null
}

function angle(token: string | undefined): number | null {
  if (token === undefined) return null
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|turn|rad|grad)?$/i.exec(token)
  if (!m) return null
  const v = Number(m[1])
  switch ((m[2] ?? 'deg').toLowerCase()) {
    case 'turn':
      return v * 360
    case 'rad':
      return (v * 180) / Math.PI
    case 'grad':
      return v * 0.9
    default:
      return v
  }
}

const alphaOf = (token: string | undefined) => (token === undefined ? 1 : num(token, 1))

function parseRgbFunction(text: string): Rgb | null {
  const args = functionArgs(text, 'rgb')
  if (!args || (args.length !== 3 && args.length !== 4)) return null
  const [r, g, b] = args.slice(0, 3).map((t) => num(t, 255))
  const alpha = alphaOf(args[3])
  if (r === null || g === null || b === null || alpha === null) return null
  return { r: clamp(r, 0, 255), g: clamp(g, 0, 255), b: clamp(b, 0, 255), alpha: clamp(alpha, 0, 1) }
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

function parseHslFunction(text: string): Rgb | null {
  const args = functionArgs(text, 'hsl')
  if (!args || (args.length !== 3 && args.length !== 4)) return null
  const h = angle(args[0])
  const s = num(args[1], 100)
  const l = num(args[2], 100)
  const alpha = alphaOf(args[3])
  if (h === null || s === null || l === null || alpha === null) return null
  const [r, g, b] = hslToRgb(h, clamp(s, 0, 100) / 100, clamp(l, 0, 100) / 100)
  return { r, g, b, alpha: clamp(alpha, 0, 1) }
}

function parseOklchFunction(text: string): Rgb | null {
  const args = functionArgs(text, 'oklch')
  if (!args || (args.length !== 3 && args.length !== 4)) return null
  const l = num(args[0], 1)
  const c = num(args[1], 0.4)
  const h = angle(args[2])
  const alpha = alphaOf(args[3])
  if (l === null || c === null || h === null || alpha === null) return null
  return { ...oklchToRgb({ l: clamp(l, 0, 1), c: Math.max(c, 0), h }), alpha: clamp(alpha, 0, 1) }
}

// 认得出的颜色返回 RGB，否则 null。#rgb 这种不带 # 的三位字母（比如 "add"）不算，免得把单词当颜色
export function parseColor(input: string): Rgb | null {
  const text = input.trim()
  if (!text) return null
  if (text.startsWith('#')) return parseHex(text)
  // 不带 # 的十六进制只认六位或八位且含数字的，像 7fb3d5
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text) && /\d/.test(text)) return parseHex(text)
  const lower = text.toLowerCase()
  if (lower.startsWith('rgb')) return parseRgbFunction(text)
  if (lower.startsWith('hsl')) return parseHslFunction(text)
  if (lower.startsWith('oklch')) return parseOklchFunction(text)
  return null
}

export type ColorFormat = 'hex' | 'rgb' | 'hsl' | 'oklch'

export function detectFormat(input: string): ColorFormat {
  const lower = input.trim().toLowerCase()
  if (lower.startsWith('rgb')) return 'rgb'
  if (lower.startsWith('hsl')) return 'hsl'
  if (lower.startsWith('oklch')) return 'oklch'
  return 'hex'
}

// --- 换算 ---

const toLinear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}
const fromLinear = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255

export function rgbToOklch({ r, g, b }: Pick<Rgb, 'r' | 'g' | 'b'>): Oklch {
  const lr = toLinear(r)
  const lg = toLinear(g)
  const lb = toLinear(b)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const c = Math.sqrt(A * A + B * B)
  let h = (Math.atan2(B, A) * 180) / Math.PI
  if (h < 0) h += 360
  return { l: L, c, h: c < 1e-4 ? 0 : h }
}

// 不裁剪，可能超出 0–255（用来判断是否在色域内）
function oklchToLinearRgb({ l, c, h }: Oklch): [number, number, number] {
  const rad = (h * Math.PI) / 180
  const A = c * Math.cos(rad)
  const B = c * Math.sin(rad)
  const l_ = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m_ = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s_ = (l - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ]
}

const inGamut = (lin: number[]) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4)

// 超出 sRGB 时保持亮度和色相、降低彩度，直到能显示
export function oklchToRgb(color: Oklch): Pick<Rgb, 'r' | 'g' | 'b'> {
  let lin = oklchToLinearRgb(color)
  if (!inGamut(lin)) {
    let lo = 0
    let hi = color.c
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2
      if (inGamut(oklchToLinearRgb({ ...color, c: mid }))) lo = mid
      else hi = mid
    }
    lin = oklchToLinearRgb({ ...color, c: lo })
  }
  const [r, g, b] = lin.map((v) => clamp(fromLinear(clamp(v, 0, 1)), 0, 255))
  return { r, g, b }
}

// --- 输出 ---

const round = (value: number, digits: number) => {
  const p = 10 ** digits
  return Math.round(value * p) / p
}

export function formatHex({ r, g, b, alpha }: Rgb): string {
  const h = (v: number) => Math.round(v).toString(16).padStart(2, '0')
  const a = alpha < 1 ? h(alpha * 255) : ''
  return `#${h(r)}${h(g)}${h(b)}${a}`.toUpperCase()
}

const alphaSuffix = (alpha: number) => (alpha < 1 ? ` / ${round(alpha, 2)}` : '')

export function formatRgb({ r, g, b, alpha }: Rgb): string {
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)}${alphaSuffix(alpha)})`
}

export function formatHsl({ r, g, b, alpha }: Rgb): string {
  const R = r / 255
  const G = g / 255
  const B = b / 255
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  let s = 0
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1))
    if (max === R) h = ((G - B) / d) % 6
    else if (max === G) h = (B - R) / d + 2
    else h = (R - G) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%${alphaSuffix(alpha)})`
}

export function formatOklch(color: Rgb): string {
  const { l, c, h } = rgbToOklch(color)
  return `oklch(${round(l * 100, 1)}% ${round(c, 3)} ${round(h, 1)}${alphaSuffix(color.alpha)})`
}

export function formatColor(color: Rgb, format: ColorFormat): string {
  switch (format) {
    case 'rgb':
      return formatRgb(color)
    case 'hsl':
      return formatHsl(color)
    case 'oklch':
      return formatOklch(color)
    default:
      return formatHex(color)
  }
}

// --- 对比度（WCAG 2） ---

export function relativeLuminance({ r, g, b }: Pick<Rgb, 'r' | 'g' | 'b'>): number {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

export function contrastRatio(a: Pick<Rgb, 'r' | 'g' | 'b'>, b: Pick<Rgb, 'r' | 'g' | 'b'>): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}
