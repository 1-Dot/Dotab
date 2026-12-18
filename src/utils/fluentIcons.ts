// Fluent UI System Icons（https://github.com/microsoft/fluentui-system-icons，MIT）
// 文件名是官方的 ic_fluent_<名字>_<尺寸>_<regular|filled>.svg，内容原样不改。
// 这里只取出 <svg> 里面的图形，去掉写死的 #212121，让图标跟随文字颜色。

export type FluentIconSize = 12 | 16 | 20 | 24 | 28 | 32

const files = import.meta.glob<string>('../assets/fluent-icons/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export function fluentIconBody(svg: string): string {
  return svg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/\sfill="#[0-9a-fA-F]{3,8}"/g, '')
    .trim()
}

export function fluentIconKey(name: string, size: number, filled = false): string {
  return `${name}_${size}_${filled ? 'filled' : 'regular'}`
}

export const fluentIcons: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, svg]) => [
    path.slice(path.lastIndexOf('/ic_fluent_') + '/ic_fluent_'.length, -'.svg'.length),
    fluentIconBody(svg),
  ]),
)

// 线条粗一点：用小一号的官方图形放大到原尺寸显示（20 的位置画 16 的图形），线条约 1.25px。
// 小一号没有的（不少图标没有 12）就照原尺寸
export const SOURCE_SIZE: Record<number, number> = { 12: 12, 16: 12, 20: 16, 24: 20, 28: 24, 32: 28 }

