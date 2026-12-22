// 搜索框右边的提示里和音画有关的几种：拍速、时间码、缓动曲线。
// 都是几种写法排在一起，Tab 换一种，回车复制选中的那种，和颜色一样
import { formatCurve, parseCurve, type Bezier, type CurveFormat } from '../utils/bezier'
import { parseTempo, parseTimecode, type TimingItem } from '../utils/timing'

export interface MediaHint {
  kind: 'media'
  curve: Bezier | null // 是曲线时，提示左边画出它
  items: TimingItem[]
}

const CURVE_NAMES: [CurveFormat, string][] = [
  ['compose', 'Compose'],
  ['remotion', 'Remotion'],
  ['css', 'CSS'],
]

export function detectMedia(text: string): MediaHint | null {
  const timing = parseTempo(text) ?? parseTimecode(text)
  if (timing) return { kind: 'media', curve: null, items: timing }

  const parsed = parseCurve(text)
  if (!parsed) return null
  return {
    kind: 'media',
    curve: parsed.curve,
    // 写法太长，只显示名字；和输入相同的那种不用列
    items: CURVE_NAMES.filter(([format]) => format !== parsed.format).map(([format, display]) => ({
      text: formatCurve(parsed.curve, format),
      display,
    })),
  }
}
