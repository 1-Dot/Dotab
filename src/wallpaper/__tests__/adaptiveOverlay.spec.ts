import { describe, expect, it } from 'vitest'
import { designAlpha, overlayGradient, planOverlay } from '../adaptiveOverlay'
import { parseSettings } from '../../model/settings'

// 一张纯色的小图（RGBA）
const solid = (w: number, h: number, rgb: [number, number, number]) => {
  const px = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) px.set([...rgb, 255], i * 4)
  return px
}

// 细格子花纹：一格亮一格暗
const checker = (w: number, h: number, a: number, b: number) => {
  const px = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = (x + y) % 2 ? a : b
      px.set([v, v, v, 255], (y * w + x) * 4)
    }
  return px
}

const alphas = (px: Uint8ClampedArray, dark = false, strength = 1) =>
  planOverlay(px, 64, 36, { dark, adaptive: true, strength }).map((s) => s.alpha)

describe('adaptive overlay', () => {
  it('uses the original design (85% → 50%) when not adaptive', () => {
    const stops = planOverlay(null, 0, 0, { dark: false, adaptive: false, strength: 1 })
    expect(stops[0]!.alpha).toBe(0.85)
    expect(stops.at(-1)!.alpha).toBe(0.5)
    expect(stops[0]!.color).toEqual([247, 247, 247])
    expect(stops.at(-1)!.color).toEqual([255, 255, 255])
  })

  it('covers a bright, plain image lightly, but keeps half of the design as a floor', () => {
    const a = alphas(solid(64, 36, [235, 240, 245]))
    a.forEach((v, i) => {
      expect(v).toBeGreaterThanOrEqual(designAlpha(i / 4) * 0.5 - 1e-3)
      expect(v).toBeLessThan(designAlpha(i / 4) * 0.5 + 0.02)
    })
  })

  it('covers a dark image up to the design in light mode, lightly in dark mode', () => {
    const light = alphas(solid(64, 36, [30, 30, 30]))
    expect(light[0]).toBeGreaterThan(0.5)
    light.forEach((v, i) => expect(v).toBeLessThanOrEqual(designAlpha(i / 4) + 1e-9))
    const dark = alphas(solid(64, 36, [30, 30, 30]), true)
    dark.forEach((v, i) => expect(v).toBeLessThan(designAlpha(i / 4) * 0.5 + 0.02))
  })

  it('covers a busy image more than a plain one of the same brightness', () => {
    const plain = alphas(solid(64, 36, [200, 200, 200]))
    const busy = alphas(checker(64, 36, 140, 255))
    busy.forEach((v, i) => expect(v).toBeGreaterThan(plain[i]!))
  })

  it('scales with strength and never goes fully opaque', () => {
    const base = alphas(solid(64, 36, [235, 240, 245]))
    const half = alphas(solid(64, 36, [235, 240, 245]), false, 0.5)
    half.forEach((v, i) => expect(v).toBeCloseTo(base[i]! / 2, 2))
    const max = planOverlay(null, 0, 0, { dark: false, adaptive: false, strength: 1.5 })
    expect(max[0]!.alpha).toBe(0.95)
  })

  it('writes a CSS gradient with every stop', () => {
    const css = overlayGradient(planOverlay(null, 0, 0, { dark: true, adaptive: false, strength: 1 }))
    expect(css).toBe(
      'linear-gradient(to bottom, rgb(32 33 36 / 0.85) 0%, rgb(32 33 36 / 0.763) 25%, rgb(32 33 36 / 0.675) 50%, rgb(32 33 36 / 0.588) 75%, rgb(32 33 36 / 0.5) 100%)',
    )
  })
})

describe('overlay settings', () => {
  it('defaults to adaptive, 100% strength and the design blur (64)', () => {
    const s = parseSettings({})
    expect(s.overlayAdaptive).toBe(true)
    expect(s.overlayStrength).toBe(100)
    expect(s.overlayBlur).toBe(64)
  })

  it('keeps values in range', () => {
    const s = parseSettings({ overlayAdaptive: false, overlayStrength: 999, overlayBlur: -3.4 })
    expect(s.overlayAdaptive).toBe(false)
    expect(s.overlayStrength).toBe(150)
    expect(s.overlayBlur).toBe(0)
    expect(parseSettings({ overlayStrength: 'x', overlayBlur: 40.6 })).toMatchObject({ overlayStrength: 100, overlayBlur: 41 })
  })
})
