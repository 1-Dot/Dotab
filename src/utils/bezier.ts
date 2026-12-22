// 缓动曲线：认出 CSS、Compose、Remotion 三种写法的三次贝塞尔曲线，互相换算。
//
//   cubic-bezier(0.34, 1.56, 0.64, 1)
//   CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)
//   Easing.bezier(0.34, 1.56, 0.64, 1)
//
// 从代码里整行复制来的也认：--ease: cubic-bezier(…);、easing: 'cubic-bezier(…)',、transition: opacity 0.2s cubic-bezier(…)

export type Bezier = readonly [x1: number, y1: number, x2: number, y2: number]
export type CurveFormat = 'css' | 'compose' | 'remotion'

const FORMAT_BY_NAME: Record<string, CurveFormat> = {
  'cubic-bezier': 'css',
  cubicbeziereasing: 'compose',
  'easing.bezier': 'remotion',
}

const CURVE = /(?<![\w.-])(cubic-bezier|CubicBezierEasing|Easing\.bezier)\(([^()]*)\)/i
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

export function parseCurve(input: string): { curve: Bezier; format: CurveFormat } | null {
  if (input.length > 300) return null
  const text = input.trim()
  const m = CURVE.exec(text)
  if (!m) return null
  // 前后的字：什么都没有（引号、分号、逗号不算），或者是“名字: …”“名字 = …”这样一行代码。
  // 夹在一句话里的（cubic-bezier(…) 怎么用）照常搜索
  const before = text.slice(0, m.index)
  const after = text.slice(m.index + m[0].length)
  if (/[()]/.test(before + after)) return null
  const assigned = /^[\w$\s-]+[:=]/.test(before)
  if (!/^["'`]?$/.test(before) && !assigned) return null
  if (!(assigned ? /^[\w\s.,;"'`}-]*$/ : /^["'`]?\s*[;,]?$/).test(after)) return null

  const format = FORMAT_BY_NAME[m[1].toLowerCase()]
  const tokens = m[2].split(',').map((token) => token.trim())
  // Kotlin 参数最后多一个逗号也合法
  if (format !== 'css' && tokens[tokens.length - 1] === '') tokens.pop()
  if (tokens.length !== 4) return null
  const values = tokens.map((token) => {
    const number = format === 'compose' ? token.replace(/f$/i, '') : token
    return NUMBER.test(number) ? Number(number) : NaN
  })
  if (!values.every(Number.isFinite)) return null
  const [x1, y1, x2, y2] = values
  // 横轴是时间，两个控制点都得在 0 到 1 之间
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) return null
  return { curve: [x1, y1, x2, y2], format }
}

export function formatCurve(curve: Bezier, format: CurveFormat): string {
  switch (format) {
    case 'compose':
      return `CubicBezierEasing(${curve.map((n) => `${n}f`).join(', ')})`
    case 'remotion':
      return `Easing.bezier(${curve.join(', ')})`
    default:
      return `cubic-bezier(${curve.join(', ')})`
  }
}

// 曲线走到过的最低和最高（起点 0、终点 1 总在里面）：冲过头、先往回退的曲线会超出 0 到 1
export function curveRange([, y1, , y2]: Bezier): { min: number; max: number } {
  const at = (t: number) => 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3
  // y'(t) / 3 = a·t² + b·t + c 的根就是高低点
  const a = 3 * y1 - 3 * y2 + 1
  const b = 2 * (y2 - 2 * y1)
  const c = y1
  const d = b * b - 4 * a * c
  const roots = Math.abs(a) < 1e-9 ? [-c / b] : d < 0 ? [] : [(-b + Math.sqrt(d)) / (2 * a), (-b - Math.sqrt(d)) / (2 * a)]
  const values = [0, 1, ...roots.filter((t) => t > 0 && t < 1).map(at)]
  return { min: Math.min(...values), max: Math.max(...values) }
}
