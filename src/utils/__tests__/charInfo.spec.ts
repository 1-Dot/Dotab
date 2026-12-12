import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { charName, describeChars, describeName, parseCharQuery, parseNameTable } from '../charInfo'
import { qrWebLink } from '../linkText'

const table = parseNameTable(readFileSync(resolve(process.cwd(), 'public/data/unicode-names.txt'), 'utf8'))

describe('character lookup', () => {
  it('reads code point forms', () => {
    expect(parseCharQuery('u+2764')).toEqual({ text: '❤', fromCode: true })
    expect(parseCharQuery('U+1F44D U+1F3FD')).toEqual({ text: '👍🏽', fromCode: true })
    expect(parseCharQuery('\\u{1F600}')?.text).toBe('😀')
    expect(parseCharQuery('&#x4E2D;')?.text).toBe('中')
    expect(parseCharQuery('u+D800')).toBeNull()
    expect(parseCharQuery('u+110000')).toBeNull()
    expect(parseCharQuery('u+')).toBeNull()
  })

  it('looks up single symbols, and letters only when pasted', () => {
    expect(parseCharQuery('❤️')).toEqual({ text: '❤️', fromCode: false })
    expect(parseCharQuery('👨‍👩‍👧')?.text).toBe('👨‍👩‍👧')
    expect(parseCharQuery('​')).toEqual({ text: '​', fromCode: false })
    expect(parseCharQuery('猫')).toBeNull()
    expect(parseCharQuery('猫', true)).toEqual({ text: '猫', fromCode: false })
    expect(parseCharQuery('a')).toBeNull()
    expect(parseCharQuery('+')).toBeNull()
    expect(parseCharQuery('+', true)?.text).toBe('+')
    expect(parseCharQuery('ab', true)).toBeNull()
    expect(parseCharQuery(' ', true)?.text).toBe(' ')
  })

  it('shows code points and UTF-8 bytes', () => {
    expect(describeChars('❤️')).toMatchObject({ code: 'U+2764 U+FE0F', utf8: 'E2 9D A4 EF B8 8F' })
    expect(describeChars('A')).toMatchObject({ code: 'U+0041', utf8: '41' })
    expect(describeChars('😀').utf8).toBe('F0 9F 98 80')
  })

  it('names characters, including generated ones', () => {
    expect(table.size).toBeGreaterThan(30000)
    expect(charName(0x2764, table)).toBe('HEAVY BLACK HEART')
    expect(charName(0x41, table)).toBe('LATIN CAPITAL LETTER A')
    expect(charName(0x1f600, table)).toBe('GRINNING FACE')
    expect(charName(0x4e2d, table)).toBe('CJK UNIFIED IDEOGRAPH-4E2D')
    expect(charName(0xac00, table)).toBe('HANGUL SYLLABLE GA')
    expect(charName(0xd7a3, table)).toBe('HANGUL SYLLABLE HIH')
    expect(charName(0x0a, table)).toBe('LINE FEED (LF)')
    expect(describeName([0x2764, 0xfe0f], table)).toBe('HEAVY BLACK HEART')
    expect(describeName([0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467], table)).toBe('MAN + WOMAN + GIRL')
    expect(describeName([0x1f44d, 0x1f3fd], table)).toBe('THUMBS UP SIGN + EMOJI MODIFIER FITZPATRICK TYPE-4')
  })

  it('waits for the table when a name is not built in', () => {
    expect(describeName([0x2764], null)).toBeNull()
    expect(describeName([0x4e2d], null)).toBe('CJK UNIFIED IDEOGRAPH-4E2D')
  })
})

describe('QR content', () => {
  it('opens only web links', () => {
    expect(qrWebLink(' https://example.com/a?b=1 ')?.href).toBe('https://example.com/a?b=1')
    expect(qrWebLink('WIFI:S:home;T:WPA;P:secret;;')).toBeNull()
    expect(qrWebLink('javascript:alert(1)')).toBeNull()
    expect(qrWebLink('hello world')).toBeNull()
  })
})
