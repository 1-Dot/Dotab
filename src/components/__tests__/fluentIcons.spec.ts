import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COLOR_SUBSTITUTE, SOURCE_SIZE, fluentIconBody, fluentIcons } from '../../utils/fluentIcons'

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
    expect(used.size).toBeGreaterThan(20)
    for (const key of used) expect(fluentIcons[key], key).toBeTruthy()
  })

  it('线条加粗用的小一号图形，以及交互时换上的 Filled，都在', () => {
    const regular = Object.keys(fluentIcons).filter((key) => key.endsWith('_regular'))
    for (const key of regular) {
      const [, name, size] = key.match(/^(.+)_(\d+)_regular$/)!
      const small = SOURCE_SIZE[Number(size)]!
      if (!fluentIcons[`${name}_${small}_regular`]) continue // 没有小一号的照原尺寸
      expect(fluentIcons[`${name}_${small}_filled`], `${name}_${small}_filled`).toBeTruthy()
    }
  })

  it('设置侧栏的分区图标都有 Color 版（没有同名的用替代）', () => {
    for (const name of ['person', 'color', 'image_multiple', 'search', 'library', 'info']) {
      expect(fluentIcons[`${COLOR_SUBSTITUTE[name] ?? name}_20_color`], name).toBeTruthy()
    }
  })

  it('只取 SVG 里的图形，颜色跟随文字', () => {
    const body = fluentIconBody('<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">\n<path d="M1 1" fill="#212121"/>\n</svg>\n')
    expect(body).toBe('<path d="M1 1"/>')
    expect(fluentIconBody('<svg><path d="M1 1" fill="#0F6CBD"/></svg>', true)).toBe('<path d="M1 1" fill="#0F6CBD"/>')
  })
})
