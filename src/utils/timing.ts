// 搜索框里的拍速和时间码，做音 MAD、PV 时用。
//
//   172bpm、bpm 172、172bpm 24fps、172bpm @24   → 一拍多少毫秒、多少帧（没写帧率时给 60 和 30 两种）
//   01:23+0:45、1:23.5-8s、1:00:00+2:30          → 时间码加减，两段是 分:秒，三段是 时:分:秒，单写的数字算秒
//   01:23+0:45 @60、1:23 60fps                   → 写了帧率时多给总帧数
//   00:01:23:12+00:00:45:20 @30                  → 四段的最后一段是帧
//
// 只有一个时间码又没写帧率的（1:23、16:9）不管，免得把钟点和比例当成时间码。

// 一种结果：text 是复制的纯数字或时间码，display 是带单位的写法
export interface TimingItem {
  text: string
  display: string
}

const DEFAULT_FPS = [60, 30]

// 最多三位小数，去掉末尾的 0：几百拍以后也差不到一帧
const short = (value: number) => String(Number(value.toFixed(3)))

// 输入法打出来的全角冒号、加减号、数字都认
const normalize = (input: string) => input.normalize('NFKC').replace(/−/g, '-').trim()

// 末尾的帧率：@60、@ 60fps、60fps、23.976 fps
const FPS = /(?:\s*@\s*(\d+(?:\.\d+)?)\s*(?:fps)?|\s+(\d+(?:\.\d+)?)\s*fps)$/i

function takeFps(text: string): { rest: string; fps: number | null } | null {
  const m = FPS.exec(text)
  if (!m) return { rest: text, fps: null }
  const fps = Number(m[1] ?? m[2])
  return fps >= 1 && fps <= 1000 ? { rest: text.slice(0, m.index), fps } : null
}

// --- 拍速 ---

const TEMPO = /^(?:(\d+(?:\.\d+)?)\s*bpm|bpm\s*[:=]?\s*(\d+(?:\.\d+)?))$/i

export function parseTempo(input: string): TimingItem[] | null {
  if (input.length > 40) return null
  const parts = takeFps(normalize(input))
  const m = parts && TEMPO.exec(parts.rest)
  if (!m) return null
  const bpm = Number(m[1] ?? m[2])
  if (!(bpm >= 1 && bpm <= 9999)) return null
  const ms = short(60000 / bpm)
  return [
    { text: ms, display: `${ms} ms` },
    ...(parts.fps === null ? DEFAULT_FPS : [parts.fps]).map((fps) => {
      const frames = short((fps * 60) / bpm)
      return { text: frames, display: `${frames} 帧 @${fps}` }
    }),
  ]
}

// --- 时间码 ---

interface Term {
  ms: number // 帧那一段不算在内
  frames: number | null // 四段写法的最后一段
  hours: boolean
  padded: boolean // 开头写成 01: 的，结果也补零
}

const CLOCK = /^(?:(\d{1,3}):)?(\d{1,3}):(\d{2})(\.\d{1,3})?$/
const FRAMES = /^(\d{1,3}):(\d{2}):(\d{2}):(\d{2,3})$/
const SECONDS = /^(\d{1,6}(?:\.\d{1,3})?)\s*(?:s|秒)?$/i
// 10:30-12 更像一段时间，不当成减 12 秒
const RANGE_LIKE = /^\d{1,2}:\d{2}\s*-\s*\d{1,2}$/

const toMs = (h: number, m: number, s: number) => Math.round((h * 3600 + m * 60 + s) * 1000)
const zeroLed = (text: string) => /^0\d/.test(text)

function parseTerm(text: string): Term | null {
  const clock = CLOCK.exec(text)
  if (clock) {
    const [, h, m, s, fraction = ''] = clock
    // 有小时那一段时，分也得是两位
    if (h !== undefined && m.length !== 2) return null
    return { ms: toMs(Number(h ?? 0), Number(m), Number(s + fraction)), frames: null, hours: h !== undefined, padded: zeroLed(text) }
  }
  const full = FRAMES.exec(text)
  if (full) {
    const [h, m, s, f] = full.slice(1).map(Number)
    return { ms: toMs(h, m, s), frames: f, hours: true, padded: true }
  }
  const seconds = SECONDS.exec(text)
  return seconds ? { ms: toMs(0, 0, Number(seconds[1])), frames: null, hours: false, padded: false } : null
}

const pad = (n: number) => String(n).padStart(2, '0')

function formatClock(ms: number, withHours: boolean, padded: boolean): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor(total / 60) % 60
  const fraction = ms % 1000 ? '.' + String(ms % 1000).padStart(3, '0').replace(/0+$/, '') : ''
  const fields = withHours || h > 0 ? [h, m, total % 60] : [m, total % 60]
  return fields.map((n, i) => (i > 0 || padded ? pad(n) : String(n))).join(':') + fraction
}

const formatFrames = (frames: number, base: number) =>
  `${formatClock(Math.floor(frames / base) * 1000, true, true)}:${pad(frames % base)}`

export function parseTimecode(input: string): TimingItem[] | null {
  if (input.length > 120) return null
  const text = normalize(input)
  // 至少要有一个冒号，纯数字的加减归算式
  if (!text.includes(':') || RANGE_LIKE.test(text)) return null
  const parts = takeFps(text)
  if (!parts) return null
  const { rest, fps } = parts

  const pieces = rest.split(/([+-])/).map((piece) => piece.trim())
  if (pieces.length === 1 && fps === null) return null
  const terms: { sign: number; term: Term }[] = []
  for (let i = 0; i < pieces.length; i += 2) {
    const term = parseTerm(pieces[i])
    if (!term) return null
    terms.push({ sign: i > 0 && pieces[i - 1] === '-' ? -1 : 1, term })
  }
  const ms = terms.reduce((sum, { sign, term }) => sum + sign * term.ms, 0)
  const single = terms.length === 1

  // 有帧那一段：先全换成帧再加减，满多少帧进一秒由帧率定（23.976、29.97 按 24、30 进位，不丢帧）
  if (terms.some(({ term }) => term.frames !== null)) {
    const most = Math.max(...terms.map(({ term }) => term.frames ?? 0))
    const bases = (fps === null ? DEFAULT_FPS : [Math.round(fps)]).filter((base) => base > most)
    const totals = bases.map((base) => ({
      base,
      frames: Math.round((ms * base) / 1000) + terms.reduce((sum, { sign, term }) => sum + sign * (term.frames ?? 0), 0),
    }))
    if (totals.length === 0 || totals.some(({ frames }) => frames < 0)) return null
    const codes = totals.map(({ base, frames }) => ({ base, text: formatFrames(frames, base) }))
    // 没写帧率时，两种帧率结果一样就只列一个
    const same = codes.every((code) => code.text === codes[0].text)
    const items = same
      ? [{ text: codes[0].text, display: codes[0].text }]
      : codes.map((code) => ({ text: code.text, display: `${code.text} @${code.base}` }))
    if (fps === null) return items
    const count = String(totals[0].frames)
    return [...(single ? [] : items), { text: count, display: `${count} 帧` }]
  }

  // 减成负数的多半是 9:00-17:00 这种起止时间
  if (ms < 0) return null
  const clock = formatClock(ms, terms.some(({ term }) => term.hours), terms.some(({ term }) => term.padded))
  const seconds = short(ms / 1000)
  const items: TimingItem[] = single ? [] : [{ text: clock, display: clock }]
  if (fps !== null) {
    const frames = short((ms * fps) / 1000)
    items.push({ text: frames, display: `${frames} 帧` })
  }
  items.push({ text: seconds, display: `${seconds} 秒` })
  return items
}
