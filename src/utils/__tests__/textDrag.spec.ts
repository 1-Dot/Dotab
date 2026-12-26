import { describe, expect, it } from 'vitest'
import { isTextDrag } from '../textDrag'

describe('isTextDrag', () => {
  it('只有文字才算，带文字的链接、图片和文件不算', () => {
    expect(isTextDrag(['text/plain'])).toBe(true)
    expect(isTextDrag(['text/plain', 'text/html'])).toBe(true)
    expect(isTextDrag(['text/uri-list', 'text/plain', 'text/html'])).toBe(false)
    expect(isTextDrag(['text/plain', 'Files'])).toBe(false)
    expect(isTextDrag(['text/html'])).toBe(false)
    expect(isTextDrag([])).toBe(false)
  })
})
