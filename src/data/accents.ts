// 强调色。默认蓝就是原来的配色，选它时不覆盖任何 CSS 变量，页面和以前完全一样。
// 浅色下配白字，深色下配 #202124 深字，对比度都在 4.5:1 以上。
export interface Accent {
  id: string
  name: string
  light: string
  dark: string
}

export const ACCENTS: Accent[] = [
  { id: 'default', name: '默认蓝', light: '#0067c0', dark: '#4cc2ff' },
  { id: 'ice', name: '冰蓝', light: '#2a78a8', dark: '#9ed8f5' },
  { id: 'graphite', name: '石墨', light: '#303236', dark: '#e3e5e8' },
  { id: 'teal', name: '青', light: '#00796b', dark: '#5fd3c4' },
  { id: 'sakura', name: '樱', light: '#b83a72', dark: '#f4a6c6' },
]

export const DEFAULT_ACCENT = 'default'
// 跟随背景：颜色从背景里取，没有背景图或纯色时和默认蓝一样
export const AUTO_ACCENT = 'auto'

export const isAccentId = (id: unknown): id is string =>
  typeof id === 'string' && (id === AUTO_ACCENT || ACCENTS.some((a) => a.id === id))

export const accentName = (id: string): string =>
  id === AUTO_ACCENT ? '跟随背景' : (ACCENTS.find((a) => a.id === id)?.name ?? '')

const hexToRgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')

// 非默认强调色要覆盖的 CSS 变量；默认色返回空对象。auto 时传入从背景算出来的一对颜色
export function accentVariables(
  id: string,
  dark: boolean,
  auto?: { light: string; dark: string } | null,
): Record<string, string> {
  if (id === AUTO_ACCENT) return auto ? colorVariables(dark ? auto.dark : auto.light, dark) : {}
  const accent = ACCENTS.find((a) => a.id === id)
  if (!accent || accent.id === DEFAULT_ACCENT) return {}
  return colorVariables(dark ? accent.dark : accent.light, dark)
}

function colorVariables(color: string, dark: boolean): Record<string, string> {
  return {
    '--accent-color': color,
    '--accent-color-rgb': hexToRgb(color),
    // 其余都从 --accent-color 算，强调色渐变时跟着一起变
    '--button-primary-bg-color': 'var(--accent-color)',
    // 深色照 Fluent：悬停 90%、按下 80% 不透明度，往弹窗外框的底色靠
    '--button-primary-hover-bg-color': dark
      ? 'color-mix(in srgb, var(--accent-color) 90%, #1e1f22)'
      : 'color-mix(in srgb, var(--accent-color), #fff 10%)',
    '--button-primary-active-bg-color': dark
      ? 'color-mix(in srgb, var(--accent-color) 80%, #1e1f22)'
      : 'color-mix(in srgb, var(--accent-color), #000 8%)',
    '--button-primary-under': 'color-mix(in srgb, var(--accent-color), #000 40%)',
    '--button-primary-text-color': dark ? '#202124' : '#ffffff',
  }
}

export const ACCENT_VARIABLE_NAMES = Object.keys(accentVariables('ice', false))
