// 字符查找：输入 u+2764，或粘贴单个字符，显示字符、码点、UTF-8 字节和 Unicode 名称。
// 名称表（public/data/unicode-names.txt，约 340KB）只在第一次用到时才读取，不联网。

export interface CharQuery {
  /** 要查的字符（可能是好几个码点组成的一个字，比如带肤色的 emoji） */
  text: string
  /** 输入的是码点（u+2764 这类），回车默认复制字符本身 */
  fromCode: boolean
}

export interface CharDetails {
  text: string
  codePoints: number[]
  /** U+2764 U+FE0F */
  code: string
  /** E2 9D A4 EF B8 8F */
  utf8: string
}

const MAX_CP = 0x10ffff

/** 全是 ASCII 字符 */
export function isAscii(text: string): boolean {
  return [...text].every((c) => c.codePointAt(0)! < 0x80)
}

function validCodePoint(cp: number): boolean {
  return Number.isInteger(cp) && cp >= 0 && cp <= MAX_CP && !(cp >= 0xd800 && cp <= 0xdfff)
}

function graphemes(text: string): string[] {
  const Segmenter = (
    Intl as unknown as {
      Segmenter?: new (
        locale?: string,
        options?: { granularity: 'grapheme' },
      ) => {
        segment(input: string): Iterable<{ segment: string }>
      }
    }
  ).Segmenter
  if (Segmenter)
    return Array.from(
      new Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
      (s) => s.segment,
    )
  return Array.from(text)
}

// u+2764、U+1F44D U+1F3FD、❤、\u{1F600}、&#x2764;、&#10084;
const CODE_TOKEN =
  /^(?:[uU]\+([0-9a-fA-F]{1,6})|\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|&#[xX]([0-9a-fA-F]{1,6});|&#(\d{1,7});)$/

function parseCodes(text: string): string | null {
  const tokens = text.split(/[\s,]+/).filter(Boolean)
  if (!tokens.length || tokens.length > 10) return null
  const points: number[] = []
  for (const token of tokens) {
    const m = CODE_TOKEN.exec(token)
    if (!m) return null
    const cp = m[5] !== undefined ? Number(m[5]) : parseInt(m[1] ?? m[2] ?? m[3] ?? m[4], 16)
    if (!validCodePoint(cp)) return null
    points.push(cp)
  }
  return String.fromCodePoint(...points)
}

/**
 * 看输入是不是要查字符。
 * - u+XXXX 之类：总是
 * - 单个非 ASCII、不含字母数字的字（符号、emoji、看不见的字符）：总是
 * - 其他单个字：只在粘贴进来时
 */
export function parseCharQuery(input: string, pasted = false): CharQuery | null {
  const fromCodes = parseCodes(input.trim())
  if (fromCodes) return { text: fromCodes, fromCode: true }

  // 只有空白时（粘贴进来的不换行空格之类）也要能查
  const text = input.trim() || input
  if (!text) return null
  if (graphemes(text).length !== 1) return null
  // ASCII 字符和非 ASCII 的字母数字（比如“猫”、é）只在粘贴时查，免得打字时一直冒出来
  if (!pasted && (isAscii(text) || /[\p{L}\p{N}]/u.test(text))) return null
  return { text, fromCode: false }
}

export function describeChars(text: string): CharDetails {
  const codePoints = Array.from(text, (c) => c.codePointAt(0)!)
  const bytes = new TextEncoder().encode(text)
  return {
    text,
    codePoints,
    code: codePoints.map(formatCodePoint).join(' '),
    utf8: Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' '),
  }
}

export function formatCodePoint(cp: number): string {
  return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0')
}

/** 能直接显示出来的样子：看不见的字符用名称缩写代替 */
export function isInvisible(text: string): boolean {
  return /^[\p{Cc}\p{Cf}\p{Z}\p{M}\u115F\u1160\u3164\uFFA0]+$/u.test(text)
}

// --- 名称 ---

// 控制字符在 Unicode 里没有正式名称，用常见的叫法
const CONTROL_NAMES: Record<number, string> = {
  0x00: 'NULL',
  0x07: 'BELL',
  0x08: 'BACKSPACE',
  0x09: 'CHARACTER TABULATION (TAB)',
  0x0a: 'LINE FEED (LF)',
  0x0b: 'LINE TABULATION',
  0x0c: 'FORM FEED (FF)',
  0x0d: 'CARRIAGE RETURN (CR)',
  0x1b: 'ESCAPE',
  0x7f: 'DELETE',
  0x85: 'NEXT LINE (NEL)',
}

const JAMO_L = [
  'G',
  'GG',
  'N',
  'D',
  'DD',
  'R',
  'M',
  'B',
  'BB',
  'S',
  'SS',
  '',
  'J',
  'JJ',
  'C',
  'K',
  'T',
  'P',
  'H',
]
const JAMO_V = [
  'A',
  'AE',
  'YA',
  'YAE',
  'EO',
  'E',
  'YEO',
  'YE',
  'O',
  'WA',
  'WAE',
  'OE',
  'YO',
  'U',
  'WEO',
  'WE',
  'WI',
  'YU',
  'EU',
  'YI',
  'I',
]
const JAMO_T = [
  '',
  'G',
  'GG',
  'GS',
  'N',
  'NJ',
  'NH',
  'D',
  'L',
  'LG',
  'LM',
  'LB',
  'LS',
  'LT',
  'LP',
  'LH',
  'M',
  'B',
  'BS',
  'S',
  'SS',
  'NG',
  'J',
  'C',
  'K',
  'T',
  'P',
  'H',
]

const hex = (cp: number) => cp.toString(16).toUpperCase().padStart(4, '0')

// 按规则生成的名称（汉字、谚文音节等），不在表里
function algorithmicName(cp: number): string | null {
  const c = String.fromCodePoint(cp)
  if ((cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x2f800 && cp <= 0x2fa1f)) {
    return /\p{L}/u.test(c) ? 'CJK COMPATIBILITY IDEOGRAPH-' + hex(cp) : null
  }
  if (/\p{Unified_Ideograph}/u.test(c)) return 'CJK UNIFIED IDEOGRAPH-' + hex(cp)
  if (cp >= 0xac00 && cp <= 0xd7a3) {
    const s = cp - 0xac00
    return (
      'HANGUL SYLLABLE ' +
      JAMO_L[Math.floor(s / 588)] +
      JAMO_V[Math.floor((s % 588) / 28)] +
      JAMO_T[s % 28]
    )
  }
  if (!/\p{L}/u.test(c)) return null
  if (/\p{Script=Tangut}/u.test(c)) return 'TANGUT IDEOGRAPH-' + hex(cp)
  if (/\p{Script=Khitan_Small_Script}/u.test(c)) return 'KHITAN SMALL SCRIPT CHARACTER-' + hex(cp)
  if (/\p{Script=Nushu}/u.test(c)) return 'NUSHU CHARACTER-' + hex(cp)
  return null
}

/** 解析名称表。每行一个字符：[与上一个的码点间隔（十六进制）:]与上一个名称相同的前缀长度（字符码 - 48）+ 余下部分 */
export function parseNameTable(data: string): Map<number, string> {
  const table = new Map<number, string>()
  let cp = -1
  let prev = ''
  for (const line of data.split('\n')) {
    if (!line) continue
    let rest = line
    const colon = line.indexOf(':')
    if (colon > 0 && /^[0-9a-f]+$/.test(line.slice(0, colon))) {
      cp += parseInt(line.slice(0, colon), 16) + 1
      rest = line.slice(colon + 1)
    } else {
      cp += 1
    }
    const name = prev.slice(0, rest.charCodeAt(0) - 48) + rest.slice(1)
    table.set(cp, name)
    prev = name
  }
  return table
}

let names: Map<number, string> | null = null
let loading: Promise<Map<number, string> | null> | null = null

export function loadCharNames(): Promise<Map<number, string> | null> {
  if (names) return Promise.resolve(names)
  loading ??= fetch('/data/unicode-names.txt')
    .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
    .then((text) => (names = parseNameTable(text)))
    .catch(() => {
      loading = null
      return null
    })
  return loading
}

/** 名称表已经读好时返回名称；没读好、或者没有名称时返回 null */
export function charName(cp: number, table: Map<number, string> | null = names): string | null {
  if (cp in CONTROL_NAMES) return CONTROL_NAMES[cp]
  if ((cp >= 0 && cp < 0x20) || (cp >= 0x7f && cp < 0xa0)) return '<control>'
  const fromTable = table?.get(cp)
  if (fromTable) return fromTable
  return algorithmicName(cp)
}

/** 一个字的名称：多码点的 emoji 等用 + 连起来，变体选择符这类不显示 */
export function describeName(
  points: number[],
  table: Map<number, string> | null = names,
): string | null {
  const parts: string[] = []
  for (const cp of points) {
    const name = charName(cp, table)
    if (name === null) {
      if (!table && !algorithmicName(cp)) return null // 表还没读好
      parts.push(formatCodePoint(cp))
      continue
    }
    if (
      points.length > 1 &&
      (name.startsWith('VARIATION SELECTOR') || name === 'ZERO WIDTH JOINER')
    )
      continue
    parts.push(name)
  }
  return parts.join(' + ') || null
}
