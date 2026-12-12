// 开发者小工具：搜索框里认出 JSON、时间戳、base64 和网址编码，就地给出结果。
//
// - JSON：粘贴进来就格式化，回车复制格式化后的，Tab 复制压缩的
// - Unix 时间戳（10 位秒、13 位毫秒）→ 本地日期时间，Tab 复制（回车照常搜索，免得订单号之类的被拦下）
// - 看着像网址编码或 base64 的，解码后显示，Tab 复制
// - 写明要转换的：base64 文字、url 文字（编码），base64d、urld 加文字（解码），回车复制

export type JsonResult =
  | { ok: true; pretty: string; minified: string; summary: string }
  | { ok: false; error: string }

// 看起来像 JSON 才处理：以 { 或 [ 开头、以 } 或 ] 结尾
export function parseJsonInput(input: string): JsonResult | null {
  const text = input.trim()
  if (text.length < 2 || !/^[[{][\s\S]*[\]}]$/.test(text)) return null
  try {
    const value: unknown = JSON.parse(text)
    const summary = Array.isArray(value)
      ? `数组 · ${value.length} 项`
      : `对象 · ${Object.keys(value as object).length} 个键`
    return {
      ok: true,
      pretty: JSON.stringify(value, null, 2),
      minified: JSON.stringify(value),
      summary,
    }
  } catch (error) {
    // [公告] 这种普通文字不当成写错的 JSON
    if (!/["']\s*:/.test(text)) return null
    const message = error instanceof Error ? error.message : ''
    const pos = /position (\d+)/.exec(message)?.[1]
    return { ok: false, error: pos ? `JSON 第 ${Number(pos) + 1} 个字符有误` : 'JSON 格式有误' }
  }
}

const pad = (n: number) => String(n).padStart(2, '0')
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const relative = (ms: number, now: number): string => {
  const diff = ms - now
  const abs = Math.abs(diff)
  const units: [number, string][] = [
    [365 * 24 * 3600e3, '年'],
    [30 * 24 * 3600e3, '个月'],
    [24 * 3600e3, '天'],
    [3600e3, '小时'],
    [60e3, '分钟'],
  ]
  for (const [size, name] of units) {
    if (abs >= size) return `${Math.floor(abs / size)} ${name}${diff < 0 ? '前' : '后'}`
  }
  return '刚刚'
}

export interface TimestampResult {
  text: string // 2026-12-13 03:56:12
  weekday: string
  relative: string
  unit: '秒' | '毫秒'
}

// 2001 年到 2100 年之间的 10 位秒或 13 位毫秒
export function parseTimestamp(input: string, now = Date.now()): TimestampResult | null {
  const text = input.trim()
  let ms: number
  let unit: TimestampResult['unit']
  if (/^\d{10}$/.test(text)) {
    ms = Number(text) * 1000
    unit = '秒'
  } else if (/^\d{13}$/.test(text)) {
    ms = Number(text)
    unit = '毫秒'
  } else return null
  if (ms < Date.UTC(2001, 8, 9) || ms > Date.UTC(2100, 0, 1)) return null
  const d = new Date(ms)
  return {
    text: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
    weekday: WEEKDAYS[d.getDay()],
    relative: relative(ms, now),
    unit,
  }
}

const utf8 = new TextEncoder()

export const encodeBase64 = (text: string): string => {
  let binary = ''
  for (const byte of utf8.encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

// 解码 base64（也认 base64url），不是正常文字时返回 null
export function decodeBase64(input: string): string | null {
  let text = input.trim().replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null
  if (text.length % 4 === 1) return null
  text = text.padEnd(Math.ceil(text.length / 4) * 4, '=')
  let bytes: Uint8Array
  try {
    bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
  } catch {
    return null
  }
  let decoded: string
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
  // 解出来得是能读的文字
  if (
    !decoded.trim() ||
    [...decoded].some((c) => {
      const n = c.charCodeAt(0)
      return (n < 32 && n !== 9 && n !== 10 && n !== 13) || n === 127 || c === '\ufffd'
    })
  )
    return null
  return decoded
}

// 自动认出来的 base64：至少 8 个字符、看着不像普通单词
const looksLikeBase64 = (text: string): boolean => {
  if (text.length < 8 || /\s/.test(text)) return false
  if (/^[A-Za-z]+$/.test(text) && text.length < 16) return false
  if (/^\d+$/.test(text)) return false
  // 普通字母数字的 base64 需要长度是 4 的倍数或带 =；base64url 至少要有 - 或 _
  return text.length % 4 === 0 || text.endsWith('=') || /[-_]/.test(text)
}

export interface CodecResult {
  value: string // 转换后的文字
  label: string // 例如“base64 解码”
  explicit: boolean // 写明了要转换（回车复制）；自动认出来的只提示，Tab 复制
}

export function findCodec(input: string): CodecResult | null {
  const text = input.trim()
  if (!text) return null

  const command = /^(base64|b64|base64d|b64d|url|urlencode|urld|urldecode)\s+([\s\S]+)$/i.exec(text)
  if (command) {
    const [, name, body] = command
    const key = name.toLowerCase()
    if (key === 'base64' || key === 'b64')
      return { value: encodeBase64(body), label: 'base64 编码', explicit: true }
    if (key === 'url' || key === 'urlencode') {
      return { value: encodeURIComponent(body), label: '网址编码', explicit: true }
    }
    if (key === 'base64d' || key === 'b64d') {
      const value = decodeBase64(body)
      return value === null ? null : { value, label: 'base64 解码', explicit: true }
    }
    try {
      return {
        value: decodeURIComponent(body.replace(/\+/g, ' ')),
        label: '网址解码',
        explicit: true,
      }
    } catch {
      return null
    }
  }

  if (/%[0-9A-Fa-f]{2}/.test(text)) {
    try {
      const value = decodeURIComponent(text)
      if (value !== text) return { value, label: '网址解码', explicit: false }
    } catch {
      // 不是完整的编码
    }
  }

  if (looksLikeBase64(text)) {
    const value = decodeBase64(text)
    if (value !== null && value !== text) return { value, label: 'base64 解码', explicit: false }
  }
  return null
}
