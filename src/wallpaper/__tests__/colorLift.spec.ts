import { describe, expect, it } from 'vitest'
import { contrastBoost, liftColors } from '../colorLift'

const solid = (w: number, h: number, rgb: [number, number, number]) => {
  const px = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) px.set([...rgb, 255], i * 4)
  return px
}

describe('color lift', () => {
  it('brightens a dark colour but keeps its hue (light mode)', () => {
    const px = solid(4, 4, [120, 40, 30])
    liftColors(px, 4, 4, { dark: false, alphaOfRow: () => 1 })
    const [r, g, b] = [px[0]!, px[1]!, px[2]!]
    expect(0.3 * r + 0.59 * g + 0.11 * b).toBeGreaterThan(200)
    expect(r).toBeGreaterThan(g)
    expect(g).toBeGreaterThanOrEqual(b)
  })

  it('darkens in dark mode and leaves rows with no alpha alone', () => {
    const px = solid(2, 2, [230, 230, 240])
    liftColors(px, 2, 2, { dark: true, alphaOfRow: (y) => (y === 0 ? 1 : 0) })
    expect(px[0]!).toBeLessThan(80)
    expect(px[8]!).toBe(230)
  })

  it('raises the strength until text reaches 4.5:1 on a dark image, and not on a bright one', () => {
    const dark = solid(40, 30, [20, 20, 20])
    expect(contrastBoost(dark, 40, 30, () => 0.3, false)).toBeGreaterThan(1)
    const bright = solid(40, 30, [240, 240, 240])
    expect(contrastBoost(bright, 40, 30, () => 0.3, false)).toBe(1)
  })
})
