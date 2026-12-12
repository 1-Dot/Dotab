import { describe, expect, it } from 'vitest'
import { deriveAccent, pickSeed, sourceKey } from '../autoAccent'
import { contrastRatio, parseColor } from '../color'

const image = (colors: [number, number, number][], counts: number[]) => {
  const data: number[] = []
  colors.forEach((c, i) => {
    for (let n = 0; n < counts[i]; n++) data.push(c[0], c[1], c[2], 255)
  })
  return data
}

describe('auto accent', () => {
  it('picks the colorful part over a large gray area', () => {
    const seed = pickSeed(image([[128, 128, 128], [230, 120, 40]], [900, 100]))!
    expect(seed.c).toBeGreaterThan(0.08)
    expect(seed.h).toBeGreaterThan(30)
    expect(seed.h).toBeLessThan(80)
  })

  it('returns a neutral seed for a gray image', () => {
    const seed = pickSeed(image([[30, 30, 30], [200, 200, 200]], [500, 500]))!
    expect(seed.c).toBe(0)
  })

  it('derives accents that pass contrast in both modes', () => {
    for (const hex of ['#ffeb3b', '#7fb3d5', '#0b3d0b', '#ff00ff', '#888888']) {
      const rgb = parseColor(hex)!
      const seed = pickSeed([rgb.r, rgb.g, rgb.b, 255])!
      const { light, dark } = deriveAccent(seed)
      expect(contrastRatio(parseColor(light)!, { r: 255, g: 255, b: 255 })).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(parseColor(dark)!, { r: 0x20, g: 0x21, b: 0x24 })).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('makes stable keys', () => {
    expect(sourceKey('abc')).toBe(sourceKey('abc'))
    expect(sourceKey('abc')).not.toBe(sourceKey('abd'))
  })
})
