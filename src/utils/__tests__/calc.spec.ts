import { describe, expect, it } from 'vitest'
import { evaluateExpression } from '../calc'

describe('evaluateExpression', () => {
  it('follows operator precedence and brackets', () => {
    expect(evaluateExpression('128*3+6')).toBe('390')
    expect(evaluateExpression('(1+2)*3')).toBe('9')
    expect(evaluateExpression('2^3^2')).toBe('512')
    expect(evaluateExpression('-2^2')).toBe('4')
    expect(evaluateExpression('10 - 2 - 3')).toBe('5')
  })

  it('accepts × ÷ x and decimals, and hides float noise', () => {
    expect(evaluateExpression('6×7')).toBe('42')
    expect(evaluateExpression('9÷4')).toBe('2.25')
    expect(evaluateExpression('3x4')).toBe('12')
    expect(evaluateExpression('0.1+0.2')).toBe('0.3')
    expect(evaluateExpression('.5*4')).toBe('2')
  })

  it('ignores things that are not a calculation', () => {
    expect(evaluateExpression('42')).toBeNull()
    expect(evaluateExpression('1.5')).toBeNull()
    expect(evaluateExpression('192.168.1.1')).toBeNull()
    expect(evaluateExpression('2024-12-11')).toBeNull()
    expect(evaluateExpression('12/11/2024')).toBeNull()
    expect(evaluateExpression('vue 3')).toBeNull()
    expect(evaluateExpression('1+')).toBeNull()
    expect(evaluateExpression('(1+2')).toBeNull()
    expect(evaluateExpression('1/0')).toBeNull()
    expect(evaluateExpression('1..2+3')).toBeNull()
  })
})
