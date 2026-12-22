import { describe, expect, it } from 'vitest'
import { DESIGN_BLUR, SOFT_PATH, sigmaAt, softBlur } from '../blurPath'
import { blurLevels } from '../progressiveBlur'
import { coverRect } from '../cover'
import { parseSettings } from '../../model/settings'

describe('progressive blur', () => {
  it('maps the design (Figma Start 64, End 0) to σ ≈ 36.4 at the top and 0 at the bottom', () => {
    expect(DESIGN_BLUR.top).toBeCloseTo(36.35, 1)
    expect(DESIGN_BLUR.bottom).toBe(0)
  })

  it('follows the design path: full blur down to 37.9% of the height, clear from 66.4%', () => {
    expect(DESIGN_BLUR.from).toBeCloseTo(0.379, 3)
    expect(DESIGN_BLUR.to).toBeCloseTo(0.664, 3)
  })

  it('softens the path: same start and strength, eased to 85% and a light blur (Figma 8) at the bottom', () => {
    const o = softBlur(DESIGN_BLUR.top)
    expect(o.top).toBeCloseTo(36.35, 1)
    expect(o.bottom).toBeCloseTo(8 * 0.568, 2)
    expect(o.from).toBeCloseTo(0.379, 3)
    expect(o.to).toBeCloseTo(0.85, 3)
    expect(SOFT_PATH.curve).toBe('even')
    expect(softBlur(0).bottom).toBe(0)
  })

  it('knows the blur at any height, so only the clear part is drawn at full density', () => {
    const o = softBlur(DESIGN_BLUR.top)
    expect(sigmaAt(o, 0.2)).toBe(o.top)
    expect(sigmaAt(o, 0.9)).toBe(o.bottom)
    // 按看起来均匀的方式走：中点的 log(σ + 1) 正好是两头的平均
    const mid = sigmaAt(o, (o.from! + o.to!) / 2)
    expect(Math.log(mid + 1)).toBeCloseTo((Math.log(o.top + 1) + Math.log(o.bottom + 1)) / 2, 6)
    expect(sigmaAt({ top: 10, bottom: 0 }, 0.25)).toBeCloseTo(7.5, 6)
  })

  it('steps blur levels finely enough that neighbours never differ by more than 1.3x (or 0.75px)', () => {
    const levels = blurLevels(0, DESIGN_BLUR.top)
    expect(levels[0]).toBe(0)
    expect(levels.at(-1)).toBe(DESIGN_BLUR.top)
    for (let i = 1; i < levels.length; i++) {
      const prev = levels[i - 1]!
      const next = levels[i]!
      expect(next).toBeGreaterThan(prev)
      expect(next - prev <= 0.75 + 1e-9 || next / prev <= 1.25 + 1e-9).toBe(true)
    }
  })

  it('places the image like background-size: cover, centered', () => {
    expect(coverRect(3840, 2160, 1920, 1080)).toEqual({ x: 0, y: 0, w: 1920, h: 1080 })
    const r = coverRect(1000, 1000, 1920, 1080)
    expect(r.w).toBe(1920)
    expect(r.h).toBe(1920)
    expect(r.y).toBe(-420)
  })
})

describe('background overlay setting', () => {
  it('is on unless turned off', () => {
    expect(parseSettings({}).backgroundOverlay).toBe(true)
    expect(parseSettings({ backgroundOverlay: false }).backgroundOverlay).toBe(false)
    expect(parseSettings({ backgroundOverlay: 'no' }).backgroundOverlay).toBe(true)
  })
})
