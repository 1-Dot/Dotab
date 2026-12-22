import { describe, expect, it } from 'vitest'
import { curveRange, formatCurve, parseCurve, type Bezier } from '../bezier'

const BACK: Bezier = [0.34, 1.56, 0.64, 1]

describe('认出曲线', () => {
  it('三种写法', () => {
    expect(parseCurve('cubic-bezier(0.34, 1.56, 0.64, 1)')).toEqual({ curve: BACK, format: 'css' })
    expect(parseCurve('cubic-bezier(.34,1.56,.64,1);')).toEqual({ curve: BACK, format: 'css' })
    expect(parseCurve('CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)')).toEqual({ curve: BACK, format: 'compose' })
    expect(parseCurve('CubicBezierEasing(\n  0.34f,\n  1.56f,\n  0.64f,\n  1.0F,\n)')).toEqual({ curve: BACK, format: 'compose' })
    expect(parseCurve('Easing.bezier(0.34, 1.56, 0.64, 1)')).toEqual({ curve: BACK, format: 'remotion' })
    expect(parseCurve('cubic-bezier(0.36, 0, 0.66, -0.56)')?.curve).toEqual([0.36, 0, 0.66, -0.56])
  })

  it('整行代码', () => {
    for (const text of [
      '--ease-back: cubic-bezier(0.34, 1.56, 0.64, 1);',
      'transition: opacity 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);',
      'transition: transform .2s cubic-bezier(0.34, 1.56, 0.64, 1) 40ms;',
      "easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',",
      '"cubic-bezier(0.34, 1.56, 0.64, 1)"',
      'const back = Easing.bezier(0.34, 1.56, 0.64, 1)',
      'private val Back = CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)',
    ]) {
      expect(parseCurve(text)?.curve, text).toEqual(BACK)
    }
  })

  it('不完整、不合法、夹在句子里的不管', () => {
    for (const text of [
      'cubic-bezier',
      'cubic-bezier(0.4, 0, 0.2)',
      'cubic-bezier(0.4, 0, 0.2, 1',
      'cubic-bezier(0.4, 0, 0.2, 1, 1)',
      'cubic-bezier(0.4, 0, 0.2, )',
      'cubic-bezier(1.4, 0, 0.2, 1)',
      'cubic-bezier(0.4, 0, -0.2, 1)',
      'cubic-bezier(0.4f, 0, 0.2, 1)',
      'cubic-bezier(a, b, c, d)',
      'cubic-bezier(0.4, 0, 0.2, 1) 怎么用',
      'what is cubic-bezier(0.4, 0, 0.2, 1)',
      'transition: opacity 0.2s cubic-bezier(0.4, 0, 1, 1), transform 0.2s cubic-bezier(0, 0, 0.2, 1);',
      '0.4, 0, 0.2, 1',
      'ease-in-out',
    ]) {
      expect(parseCurve(text), text).toBeNull()
    }
  })
})

describe('换写法', () => {
  it('各平台的写法，再读回来还是同一条', () => {
    expect(formatCurve(BACK, 'css')).toBe('cubic-bezier(0.34, 1.56, 0.64, 1)')
    expect(formatCurve(BACK, 'compose')).toBe('CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)')
    expect(formatCurve(BACK, 'remotion')).toBe('Easing.bezier(0.34, 1.56, 0.64, 1)')
    for (const format of ['css', 'compose', 'remotion'] as const) {
      expect(parseCurve(formatCurve(BACK, format))).toEqual({ curve: BACK, format })
    }
  })
})

describe('曲线的高低点', () => {
  // 对照：密密地取点
  const sampled = ([, y1, , y2]: Bezier) => {
    let min = 0
    let max = 1
    for (let i = 0; i <= 20000; i++) {
      const t = i / 20000
      const y = 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3
      min = Math.min(min, y)
      max = Math.max(max, y)
    }
    return { min, max }
  }

  it('不出界的曲线就是 0 到 1，出界的和取点算的一致', () => {
    expect(curveRange([0.4, 0, 0.2, 1])).toEqual({ min: 0, max: 1 })
    expect(curveRange([0, 0, 1, 1])).toEqual({ min: 0, max: 1 })
    // 1/3 和 2/3 时二次项正好抵消
    expect(curveRange([0.3, 1 / 3, 0.6, 2 / 3])).toEqual({ min: 0, max: 1 })
    for (const curve of [BACK, [0.36, 0, 0.66, -0.56], [0.68, -0.6, 0.32, 1.6], [0, 3, 1, -2], [0.5, 2, 0.5, 5 / 3]] as Bezier[]) {
      const exact = curveRange(curve)
      const near = sampled(curve)
      expect(exact.min).toBeCloseTo(near.min, 5)
      expect(exact.max).toBeCloseTo(near.max, 5)
    }
  })
})
