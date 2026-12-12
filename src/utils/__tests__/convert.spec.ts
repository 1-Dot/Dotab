import { describe, expect, it } from 'vitest'
import { formatAmount, localCurrency, parseConversion } from '../convert'

const unit = (q: string) => {
  const c = parseConversion(q, 'CNY')
  return c?.kind === 'unit' ? `${formatAmount(c.result)} ${c.to}${c.explicit ? '' : ' (implicit)'}` : null
}

describe('parseConversion', () => {
  it('converts units with an explicit target', () => {
    expect(unit('5 ft in cm')).toBe('152.4 cm')
    expect(unit('5ft to cm')).toBe('152.4 cm')
    expect(unit('5 in to cm')).toBe('12.7 cm')
    expect(unit('5 英尺换成厘米')).toBe('152.4 cm')
    expect(unit('100 f in c')).toBe('37.777778 °C')
    expect(unit('1 GiB in MB')).toBe('1,073.741824 MB')
    expect(unit('2 斤 to kg')).toBe('1 kg')
    expect(unit('60 mph in km/h')).toBe('96.56064 km/h')
  })

  it('picks a default target when only the source is given', () => {
    expect(unit('6 ft')).toBe('1.8288 m (implicit)')
    expect(unit('30度')).toBe('86 °F (implicit)')
    expect(unit('10 lb')).toBe('4.535924 kg (implicit)')
  })

  it('ignores things that are not conversions', () => {
    for (const q of ['4k', '3d', '16gb', '1080p', 'hello', '5', '5 apples', 'ft', '2 ft in kg', '3 g']) {
      expect(unit(q), q).toBeNull()
    }
  })

  it('reads currencies', () => {
    expect(parseConversion('100 usd', 'CNY')).toMatchObject({ kind: 'currency', amount: 100, from: 'USD', to: 'CNY', explicit: false })
    expect(parseConversion('100 usd to jpy', 'CNY')).toMatchObject({ from: 'USD', to: 'JPY', explicit: true })
    expect(parseConversion('100美元换人民币', 'CNY')).toMatchObject({ from: 'USD', to: 'CNY', explicit: true })
    expect(parseConversion('$1,250.5', 'CNY')).toMatchObject({ amount: 1250.5, from: 'USD', to: 'CNY' })
    expect(parseConversion('100 cny', 'CNY')).toMatchObject({ from: 'CNY', to: 'USD' })
    expect(parseConversion('50 欧元', 'CNY')).toMatchObject({ from: 'EUR', to: 'CNY' })
  })

  it('guesses the home currency from the language', () => {
    expect(localCurrency('zh-CN')).toBe('CNY')
    expect(localCurrency('zh-TW')).toBe('TWD')
    expect(localCurrency('ja')).toBe('JPY')
    expect(localCurrency('en-US')).toBe('USD')
  })
})
