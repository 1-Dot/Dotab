// 搜索引擎的联想词。
//
// 大多数引擎用 OpenSearch 格式：[输入, [联想词...], [说明...], [网址...]]。
// Google 的 client=chrome 多一项附加信息：每条是普通搜索、网址还是人物地点等，以及简介和小图。
// 请求不带 Cookie（credentials: 'omit'），引擎拿不到你的账号，也就不会把你以前搜过的词混进来；
// 万一还是有，标成“个人搜索记录”的那几条也会去掉。
import { suggestUrl, type EngineId } from '../../data/searchEngines'

export interface EngineSuggestion {
  kind: 'search' | 'url'
  text: string // 搜索词，或网址
  title?: string // 网址的标题
  detail?: string // 人物、地点等的一句话简介，或天气、汇率等直接给出的答案
  image?: string // 人物、地点等的小图
  color?: string // 小图加载出来之前的底色
  prefix?: string // 长句子的联想只显示后半截时，前面显示的“… ”
  shown?: string // 显示的文字（和 text 不同时，例如只显示后半截）
  answer?: boolean // detail 是答案（天气、汇率、翻译等），不是简介
}

interface GoogleExtras {
  'google:suggesttype'?: string[]
  'google:suggestdetail'?: Array<Record<string, unknown>>
}

const MAX = 8

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined

// 简介里偶尔带 <b> 和 &amp; 这类写法，转成纯文字
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
export const plainText = (value: string | undefined): string | undefined => {
  if (!value) return undefined
  const text = value
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (m, name: string) => {
      const lower = name.toLowerCase()
      if (lower in ENTITIES) return ENTITIES[lower]
      if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16))
      if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10))
      return m
    })
    .replace(/\s+/g, ' ')
    .trim()
  return text || undefined
}

// 只用 https 的图和内嵌的小图
const safeImage = (value: unknown): string | undefined => {
  const image = str(value)
  if (!image) return undefined
  if (image.startsWith('https://') || /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(image)) return image
  if (image.startsWith('//')) return 'https:' + image
  return undefined
}

const safeColor = (value: unknown): string | undefined => {
  const color = str(value)
  return color && /^#[\da-f]{3,8}$/i.test(color) ? color : undefined
}

// 谷歌的“答案”联想（天气、汇率、翻译、词典等）：ansa.l 是几行，每行几段文字
interface AnswerLine {
  il?: { t?: Array<{ t?: unknown }>; i?: { d?: unknown } }
}
const readAnswer = (detail: Record<string, unknown>): { text?: string; image?: string } => {
  let ansa = detail.ansa
  if (typeof ansa === 'string') {
    try {
      ansa = JSON.parse(ansa)
    } catch {
      return {}
    }
  }
  const lines = (ansa && typeof ansa === 'object' ? (ansa as { l?: unknown }).l : undefined) as AnswerLine[] | undefined
  if (!Array.isArray(lines)) return {}
  const parts: string[] = []
  let image: string | undefined
  for (const line of lines.slice(0, 3)) {
    const words = (line?.il?.t ?? []).map((t) => plainText(str(t?.t))).filter(Boolean)
    if (words.length) parts.push(words.join(' '))
    image ??= safeImage(line?.il?.i?.d)
  }
  // 第一行通常就是你打的那句，答案在后面
  return { text: parts.slice(1).join(' · ') || undefined, image }
}

// 解析接口返回的 JSON；格式不对时返回空数组
export function parseSuggestions(data: unknown, query: string): EngineSuggestion[] {
  if (!Array.isArray(data) || !Array.isArray(data[1])) return []
  const words = data[1] as unknown[]
  const descriptions = Array.isArray(data[2]) ? (data[2] as unknown[]) : []
  const extras = (data[4] && typeof data[4] === 'object' ? data[4] : {}) as GoogleExtras
  const types = Array.isArray(extras['google:suggesttype']) ? extras['google:suggesttype'] : []
  const details = Array.isArray(extras['google:suggestdetail']) ? extras['google:suggestdetail'] : []

  const typed = query.trim().toLowerCase()
  const seen = new Set<string>()
  const result: EngineSuggestion[] = []
  words.forEach((raw, i) => {
    // 少数接口每条是 [词, ...]
    const text = str(Array.isArray(raw) ? raw[0] : raw)
    if (!text) return
    const type = String(types[i] ?? 'QUERY').toUpperCase()
    if (type.startsWith('PERSONALIZED')) return
    // 算式 Micatab 自己会算
    if (type === 'CALCULATOR') return
    const key = text.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    if (type === 'NAVIGATION') {
      if (!/^https?:\/\//i.test(text)) return
      result.push({ kind: 'url', text, title: str(descriptions[i]) })
      return
    }
    // 和输入一模一样的不用再列，回车就是搜它
    if (key === typed) return
    const detail = details[i] && typeof details[i] === 'object' ? details[i] : {}
    const row: EngineSuggestion = { kind: 'search', text }
    // 人物、地点、作品等：一句话简介和小图
    row.detail = plainText(str(detail.a))
    row.image = safeImage(detail.i)
    if (row.image) row.color = safeColor(detail.dc)
    // 长句子：只显示后半截，前面一个“…”
    const tail = str(detail.t)
    if (type === 'TAIL' && tail && text.toLowerCase().endsWith(tail.toLowerCase())) {
      row.shown = tail
      row.prefix = str(detail.mp) ?? '…'
    }
    // 天气、汇率、翻译等直接给出的答案
    if (detail.ansa) {
      const answer = readAnswer(detail)
      if (answer.text) {
        row.detail = answer.text
        row.answer = true
        row.image ??= answer.image
      }
    }
    for (const key of Object.keys(row) as (keyof EngineSuggestion)[]) if (row[key] === undefined) delete row[key]
    result.push(row)
  })
  return result.slice(0, MAX)
}

// 按返回头里的字符集解码（百度等可能不是 UTF-8）
const decode = async (response: Response): Promise<unknown> => {
  const buffer = await response.arrayBuffer()
  const charset = /charset=([\w-]+)/i.exec(response.headers.get('content-type') ?? '')?.[1] ?? 'utf-8'
  let text: string
  try {
    text = new TextDecoder(charset).decode(buffer)
  } catch {
    text = new TextDecoder().decode(buffer)
  }
  // 去掉防 XSSI 的前缀，例如 )]}'
  return JSON.parse(text.replace(/^\)\]\}'?\s*/, ''))
}

const cache = new Map<string, EngineSuggestion[]>()

export async function fetchSuggestions(
  engine: EngineId,
  query: string,
  signal?: AbortSignal,
  dataset?: 'yt',
): Promise<EngineSuggestion[]> {
  const lang = (globalThis as { navigator?: { language?: string } }).navigator?.language || 'en'
  const target = suggestUrl(engine, query, lang)
  const url = dataset && target.engine === 'google' ? target.url + '&ds=' + dataset : target.url
  const hit = cache.get(url)
  if (hit) return hit
  // 不带 cookie：联想不会按账号个性化，也就不会出现自己搜过的词
  const init = { credentials: 'omit', signal, cache: 'no-store' } as RequestInit
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(`suggest ${response.status}`)
  const list = parseSuggestions(await decode(response), query)
  cache.set(url, list)
  if (cache.size > 80) cache.delete(cache.keys().next().value!)
  return list
}
