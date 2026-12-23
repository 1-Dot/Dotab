import { describe, expect, it } from 'vitest'
import { lookFromQuery, lookToQuery, type Look } from '../look'

describe('外壳和框之间传的样子', () => {
  it('写进网址再读出来是同一个', () => {
    const plain: Look = { theme: 'light', accent: 'ice', auto: null }
    const auto: Look = { theme: 'dark', accent: 'auto', auto: { light: '#0067c0', dark: '#4cc2ff' } }
    expect(lookFromQuery(`?${lookToQuery(plain)}`)).toEqual(plain)
    expect(lookFromQuery(`?${lookToQuery(auto)}`)).toEqual(auto)
  })

  it('没写深浅色就是外壳', () => {
    expect(lookFromQuery('')).toBeNull()
    expect(lookFromQuery('?theme=blue')).toBeNull()
  })

  it('不认识的强调色和颜色不用', () => {
    const look = lookFromQuery('?theme=dark&accent=nope&light=red&dark=%23fff')
    expect(look?.auto).toBeNull()
    expect(look?.accent).not.toBe('nope')
  })
})
