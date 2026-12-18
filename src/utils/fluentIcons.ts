// Fluent UI System Icons（https://github.com/microsoft/fluentui-system-icons，MIT）
// 文件名是官方的 ic_fluent_<名字>_<尺寸>_<regular|filled|color>.svg，内容原样不改。
// 这里只取出 <svg> 里面的图形；Regular 和 Filled 去掉写死的 #212121，让图标跟随文字颜色，Color 保留原色。

export type FluentIconSize = 12 | 16 | 20 | 24 | 28 | 32

const files = import.meta.glob<string>('../assets/fluent-icons/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export function fluentIconBody(svg: string, keepColor = false): string {
  const body = svg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .trim()
  return keepColor ? body : body.replace(/\sfill="#[0-9a-fA-F]{3,8}"/g, '')
}

export function fluentIconKey(name: string, size: number, filled = false): string {
  return `${name}_${size}_${filled ? 'filled' : 'regular'}`
}

export const fluentIcons: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, svg]) => {
    const key = path.slice(path.lastIndexOf('/ic_fluent_') + '/ic_fluent_'.length, -'.svg'.length)
    return [key, fluentIconBody(svg, key.endsWith('_color'))]
  }),
)

// 线条粗一点：用小一号的官方图形放大到原尺寸显示（20 的位置画 16 的图形），线条约 1.25px。
// 小一号没有的（不少图标没有 12）就照原尺寸
export const SOURCE_SIZE: Record<number, number> = { 12: 12, 16: 12, 20: 16, 24: 20, 28: 24, 32: 28 }

// 官方没有同名 Color 图标时，换成意思最近的 Color 图标（设置侧栏用）
export const COLOR_SUBSTITUTE: Record<string, string> = {
  color: 'design_ideas',
  image_multiple: 'image',
  search: 'search_sparkle',
  info: 'question_circle',
}
