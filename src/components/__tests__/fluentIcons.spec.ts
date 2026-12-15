import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fluentIconBody, fluentIcons } from '../../utils/fluentIcons'

const SRC = resolve(__dirname, '../..')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'assets' || name === '__tests__' ? [] : sourceFiles(path)
    return /\.(vue|ts|scss)$/.test(name) ? [path] : []
  })
}

describe('Fluent 图标', () => {
  const files = sourceFiles(SRC).map((path) => ({ path, text: readFileSync(path, 'utf8') }))

  it('源码里不再有 Segoe 图标字体的字符', () => {
    for (const { path, text } of files) {
      expect(text, path).not.toMatch(/[-]|&#x[EF][0-9A-F]{3};|font-icon/i)
    }
  })

  it('用到的每个图标都有对应的官方 SVG', () => {
    const used = new Set<string>()
    for (const { text } of files) {
      for (const m of text.matchAll(/<FluentIcon\b([^>]*)\/>/g)) {
        const attrs = m[1]!
        const size = attrs.match(/:size="(\d+)"/)?.[1] ?? '20'
        const variant = /\bfilled\b/.test(attrs) ? 'filled' : 'regular'
        // name="x" 直接写死；:name="a ? 'x' : 'y'" 取里面写死的几个；其他动态的另外测
        const names = attrs.match(/(?<!:)\bname="([a-z_0-9]+)"/)?.[1]
          ? [attrs.match(/(?<!:)\bname="([a-z_0-9]+)"/)![1]!]
          : [...(attrs.match(/:name="([^"]*)"/)?.[1] ?? '').matchAll(/'([a-z_0-9]+)'/g)].map((x) => x[1]!)
        for (const name of names) used.add(`${name}_${size}_${variant}`)
      }
    }
    // 设置侧栏的分区图标写在数据里
    for (const name of ['person', 'color', 'image_multiple', 'search', 'library', 'info']) used.add(`${name}_20_regular`)
    expect(used.size).toBeGreaterThan(20)
    for (const key of used) expect(fluentIcons[key], key).toBeTruthy()
  })

  it('只取 SVG 里的图形，颜色跟随文字', () => {
    const body = fluentIconBody('<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">\n<path d="M1 1" fill="#212121"/>\n</svg>\n')
    expect(body).toBe('<path d="M1 1"/>')
  })
})
