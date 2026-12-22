import { describe, expect, it } from 'vitest'
import {
  activeFill,
  blurBox,
  composeText,
  dropFill,
  emptyBox,
  endCompose,
  fillUntouched,
  focusBox,
  keepPreview,
  leavePreview,
  moveCaret,
  nextPick,
  offerFill,
  previewRow,
  setQr,
  setText,
  shownText,
  sitesChanged,
  startCompose,
  typeText,
  type BoxState,
} from '../boxState'

const at = (n: number, end = n) => ({ start: n, end })
const GITHUB = { text: 'github.com', url: 'https://github.com/' }

// 从一个有焦点的空框开始，一个字一个字打
const typed = (text: string, from: BoxState = focusBox(emptyBox(), at(0))) =>
  [...text].reduce((s, ch) => {
    const value = shownText(s).slice(0, s.caret.start) + ch
    return typeText(s, { value, type: 'insertText', caret: at(value.length) })
  }, from)
const filled = () => offerFill(typed('gi'), GITHUB)!

describe('行内补全', () => {
  it('补出来的部分选中，你打的字另外记着', () => {
    const s = filled()
    expect([shownText(s), s.typed, s.caret]).toEqual(['github.com', 'gi', at(2, 10)])
    expect(fillUntouched(s)).toBe(true)
  })

  it('顺着打，补全往下走；岔开就去掉；打到头等于收下', () => {
    const next = typed('t', filled())
    expect([shownText(next), next.typed, next.caret]).toEqual(['github.com', 'git', at(3, 10)])
    expect(activeFill(typed('x', next))).toBe(null)
    const all = typed('thub.com', filled())
    expect([shownText(all), all.typed, all.caret, activeFill(all)?.url]).toEqual(['github.com', 'github.com', at(10), GITHUB.url])
  })

  it('光标一动就算收下，之后还记得要打开哪个网址', () => {
    const s = moveCaret(filled(), at(10))
    expect([s.typed, activeFill(s)?.url, fillUntouched(s)]).toEqual(['github.com', GITHUB.url, false])
    expect(moveCaret(filled(), at(2, 10)).typed).toBe('gi')
  })

  it('删除、Esc 之后这次不再补；没焦点、光标不在最后、对不上也不补', () => {
    expect(offerFill(typeText(typed('gix'), { value: 'gi', type: 'deleteContentBackward', caret: at(2) }), GITHUB)).toBe(null)
    const dropped = dropFill(filled())
    expect([shownText(dropped), offerFill(dropped, GITHUB)]).toEqual(['gi', null])
    expect(offerFill(blurBox(typed('gi')), GITHUB)).toBe(null)
    expect(offerFill({ ...typed('gi'), caret: at(1) }, GITHUB)).toBe(null)
    expect(offerFill(typed('ga'), GITHUB)).toBe(null)
    expect(offerFill(typed(''), GITHUB)).toBe(null)
  })

  it('已经补过的：一样的不重来，变了就换，动过就不换', () => {
    expect(offerFill(filled(), GITHUB)).toBe(null)
    const other = { text: 'gitlab.com', url: 'https://gitlab.com/' }
    expect(shownText(offerFill(filled(), other)!)).toBe('gitlab.com')
    expect(offerFill(moveCaret(filled(), at(10)), other)).toBe(null)
  })
})

describe('预览推荐', () => {
  const row = { key: 's:gift', text: 'gift' }

  it('框里先显示那一行，回来时连补全一起还原', () => {
    const s = previewRow(filled(), row)
    expect([shownText(s), s.typed, activeFill(s), s.caret]).toEqual(['gift', 'gi', null, at(4)])
    const back = leavePreview(s)
    expect([shownText(back), back.caret]).toEqual(['github.com', at(2, 10)])
  })

  it('留下来就成了你打的字；打字、失焦、组字都算留下', () => {
    const s = previewRow(filled(), row)
    for (const next of [keepPreview(s), blurBox(s), composeText(startCompose(s))]) {
      expect([shownText(next), next.typed, next.preview, next.fill]).toEqual(['gift', 'gift', null, null])
    }
    expect(typed('s', s).typed).toBe('gifts')
  })

  it('预览时光标动了，不算收下补全', () => {
    expect(moveCaret(previewRow(filled(), row), at(4)).typed).toBe('gi')
  })
})

describe('输入法', () => {
  it('组字时推荐停在组字前，定下来才算你打的', () => {
    const s = composeText(startCompose(typed('a')))
    expect([s.composing, s.typed]).toEqual([true, 'a'])
    const done = endCompose(s, 'a你好', at(3))
    expect([done.composing, done.typed]).toEqual([false, 'a你好'])
  })
})

describe('粘贴', () => {
  const paste = (value: string) => typeText(typed(''), { value, type: 'insertFromPaste', caret: at(value.length) })

  it('记下文字里的链接；再打字就不算，删字而链接还在的还算', () => {
    const s = paste('看 https://a.com/x 好')
    expect([s.pasted, s.pastedLink]).toEqual([true, 'https://a.com/x'])
    const cut = typeText(s, { value: '看 https://a.com/x ', type: 'deleteContentBackward', caret: at(18) })
    expect([cut.pasted, cut.pastedLink]).toEqual([false, 'https://a.com/x'])
    expect(typed('吗', s).pastedLink).toBe(null)
    expect(setText(s, '').pastedLink).toBe(null)
  })
})

describe('字一变就跟着收起的', () => {
  it('二维码和提示里的选择', () => {
    const s = nextPick(setQr(typed('#fff'), true), 'color', 3)
    expect([s.qrOpen, s.pick.color]).toEqual([true, 1])
    const next = typed('0', s)
    expect([next.qrOpen, next.pick.color]).toEqual([false, 0])
  })

  it('以 u+ 开头的先选字符，别的先选码点；选到头再从第一个来', () => {
    expect([typed('u+41').pick.char, typed('猫').pick.char]).toEqual([0, 1])
    expect(nextPick(typed('猫'), 'char', 2).pick.char).toBe(0)
  })
})

describe('站内搜索标签', () => {
  it('第一个标签清空输入框，后面的留着；都让灰字重新出来', () => {
    const s = { ...typed('yt'), dismissed: true }
    expect([shownText(sitesChanged(s, true)), sitesChanged(s, true).dismissed]).toEqual(['', false])
    expect([shownText(sitesChanged(s, false)), sitesChanged(s, false).dismissed]).toEqual(['yt', false])
  })
})
