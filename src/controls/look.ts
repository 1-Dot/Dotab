// 外壳告诉两边的样张：深色还是浅色、用什么强调色。写在网址里。
import { AUTO_ACCENT, DEFAULT_ACCENT, isAccentId } from '../data/accents'

export interface Look {
  theme: 'light' | 'dark'
  accent: string
  // 强调色是“跟随背景”时，从背景里取出来的那一对
  auto: { light: string; dark: string } | null
}

const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

export const lookToQuery = ({ theme, accent, auto }: Look): string => {
  const params = new URLSearchParams({ theme, accent })
  if (accent === AUTO_ACCENT && auto) {
    params.set('light', auto.light)
    params.set('dark', auto.dark)
  }
  return params.toString()
}

// 网址里没有深浅色时是外壳本身，返回 null
export const lookFromQuery = (query: string): Look | null => {
  const params = new URLSearchParams(query)
  const theme = params.get('theme')
  if (theme !== 'light' && theme !== 'dark') return null
  const accent = params.get('accent')
  const light = params.get('light')
  const dark = params.get('dark')
  return {
    theme,
    accent: isAccentId(accent) ? accent : DEFAULT_ACCENT,
    auto: isHex(light) && isHex(dark) ? { light, dark } : null,
  }
}

// 框画好、高度变了时告诉外壳
export const FRAME_MESSAGE = 'dotab-controls-frame'

export interface FrameReport {
  type: typeof FRAME_MESSAGE
  theme: Look['theme']
  // 样张有多高，外壳照着把框撑开，整页才能一次截下来
  height: number
}
