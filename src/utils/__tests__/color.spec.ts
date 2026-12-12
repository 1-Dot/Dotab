import { describe, expect, it } from 'vitest'
import { contrastRatio, formatHex, formatOklch, formatRgb, oklchToRgb, parseColor, rgbToOklch } from '../color'

describe('color', () => {
  it('parses common notations', () => {
    expect(formatHex(parseColor('#7FB3D5')!)).toBe('#7FB3D5')
    expect(formatHex(parseColor('7fb3d5')!)).toBe('#7FB3D5')
    expect(formatHex(parseColor('#abc')!)).toBe('#AABBCC')
    expect(formatRgb(parseColor('rgb(127, 179, 213)')!)).toBe('rgb(127 179 213)')
    expect(formatRgb(parseColor('rgba(0 0 0 / 50%)')!)).toBe('rgb(0 0 0 / 0.5)')
    expect(formatHex(parseColor('hsl(0 100% 50%)')!)).toBe('#FF0000')
    expect(formatHex(parseColor(formatOklch(parseColor('#7FB3D5')!))!)).toBe('#7FB3D5')
  })

  it('does not treat words as colors', () => {
    for (const q of ['add', 'cafe', 'facade', 'rgb', 'hello', '#ggg', '123']) expect(parseColor(q), q).toBeNull()
  })

  it('round-trips through OKLCH', () => {
    const c = parseColor('#0067c0')!
    const back = oklchToRgb(rgbToOklch(c))
    expect(formatHex({ ...back, alpha: 1 })).toBe('#0067C0')
    expect(formatOklch(c)).toMatch(/^oklch\(5\d\.\d% 0\.1\d\d 25\d\.\d\)$/)
  })

  it('computes contrast', () => {
    expect(contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 })).toBeCloseTo(21)
  })
})
