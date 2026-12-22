import { describe, expect, it } from 'vitest'
import { LIFT_CHROMA, LIFT_KEEP, LIFT_TARGET, contrastBoost, liftColors, meanLuminance } from '../colorLift'

const solid = (w: number, h: number, rgb: [number, number, number]) => {
  const px = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) px.set([...rgb, 255], i * 4)
  return px
}

// 按定义一步一步写的提亮（SetLum、ClipColor、收彩度、混合），很慢，用来核对合并成一步的写法
const byDefinition = (px: Uint8ClampedArray, dark: boolean, alpha: number) => {
  const out = new Uint8ClampedArray(px)
  const lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b
  const mean = meanLuminance(px) / 255
  for (let i = 0; i < px.length; i += 4) {
    const from = [px[i]! / 255, px[i + 1]! / 255, px[i + 2]! / 255] as const
    const l = lum(...from)
    const nl = Math.min(1, Math.max(0, (dark ? LIFT_TARGET.dark : LIFT_TARGET.light) + (l - mean) * LIFT_KEEP))
    let to = from.map((c) => c + nl - l)
    const [mn, mx] = [Math.min(...to), Math.max(...to)]
    if (mn < 0) to = to.map((c) => nl + ((c - nl) * nl) / (nl - mn))
    if (mx > 1) to = to.map((c) => nl + ((c - nl) * (1 - nl)) / (mx - nl))
    to = to.map((c) => nl + (c - nl) * (dark ? LIFT_CHROMA.dark : LIFT_CHROMA.light))
    for (let k = 0; k < 3; k++) out[i + k] = Math.round((from[k]! + (to[k]! - from[k]!) * alpha) * 255)
  }
  return out
}

describe('color lift', () => {
  it('matches the step-by-step definition on every kind of colour', () => {
    const px = new Uint8ClampedArray(18 ** 3 * 4)
    let i = 0
    for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255; g += 15) for (let b = 0; b <= 255; b += 15) px.set([r, g, b, 255], 4 * i++)
    for (const dark of [false, true]) {
      for (const alpha of [0.35, 0.95]) {
        const fast = new Uint8ClampedArray(px)
        liftColors(fast, px.length / 4, 1, { dark, alphaOfRow: () => alpha })
        const slow = byDefinition(px, dark, alpha)
        expect(fast.every((v, k) => Math.abs(v - slow[k]!) <= 1)).toBe(true)
      }
    }
  })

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
