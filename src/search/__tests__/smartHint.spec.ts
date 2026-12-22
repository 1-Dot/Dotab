import { describe, expect, it } from 'vitest'
import { detectSmart, smartEnter, smartTab, type SmartContext } from '../smartHint'

const ctx = (query: string, extra: Partial<SmartContext> = {}): SmartContext => ({
  query,
  pasted: false,
  rates: null,
  ratesFailed: false,
  now: new Date('2026-12-16T00:00:00Z'),
  pastedLink: null,
  yieldToSuggest: () => false,
  charName: () => ({ name: null, pending: false }),
  ...extra,
})
const sel = { color: 0, char: 0, media: 0 }

describe('detectSmart 的优先级', () => {
  it('空输入、只有空格时没有提示', () => {
    expect(detectSmart(ctx(''))).toBeNull()
    expect(detectSmart(ctx('   '))).toBeNull()
  })

  it('认出 JSON、颜色、算式', () => {
    expect(detectSmart(ctx('{"a":1}'))?.kind).toBe('json')
    expect(detectSmart(ctx('#ff0000'))?.kind).toBe('color')
    expect(detectSmart(ctx('1+2*3'))).toEqual({ kind: 'calc', value: '7' })
  })

  it('码点查字符排在最前面', () => {
    const smart = detectSmart(ctx('u+2764'))
    expect(smart?.kind).toBe('char')
    if (smart?.kind === 'char') expect(smart.explicit).toBe(true)
  })

  it('粘贴的链接排在算式和颜色后面', () => {
    expect(detectSmart(ctx('看这个 example.com', { pastedLink: 'https://example.com/' }))?.kind).toBe('link')
    expect(detectSmart(ctx('1+1', { pastedLink: 'https://example.com/' }))?.kind).toBe('calc')
  })

  it('有补全或关键词时时区提示让开，而且只在走到最后才问', () => {
    let asked = 0
    const yieldToSuggest = () => {
      asked++
      return true
    }
    expect(detectSmart(ctx('1+1', { yieldToSuggest }))?.kind).toBe('calc')
    expect(asked).toBe(0)
    expect(detectSmart(ctx('tokyo', { yieldToSuggest }))).toBeNull()
    expect(asked).toBe(1)
  })

  it('汇率还没取到时显示正在取，回车不搜索', () => {
    const smart = detectSmart(ctx('100 usd to cny'))
    expect(smart).toMatchObject({ kind: 'convert', text: '正在取汇率…', copy: null, explicit: true })
    expect(smartEnter(smart, sel)).toEqual({ type: 'stop' })
    expect(smartTab(smart)).toBe('pass')
  })
})

describe('回车和 Tab', () => {
  it('颜色：回车复制选中的写法，Tab 换写法', () => {
    const smart = detectSmart(ctx('#ff0000'))
    expect(smartEnter(smart, sel)).toEqual({ type: 'copy', text: 'rgb(255 0 0)' })
    expect(smartTab(smart)).toEqual({ type: 'cycle', which: 'color' })
  })

  it('拍速、时间码、曲线：回车复制选中的，Tab 换下一种', () => {
    const tempo = detectSmart(ctx('172bpm'))
    expect(smartTab(tempo)).toEqual({ type: 'cycle', which: 'media' })
    expect(smartEnter(tempo, sel)).toEqual({ type: 'copy', text: '348.837' })
    expect(smartEnter(tempo, { ...sel, media: 1 })).toEqual({ type: 'copy', text: '20.93' })

    expect(smartEnter(detectSmart(ctx('01:23+0:45')), sel)).toEqual({ type: 'copy', text: '02:08' })

    const curve = detectSmart(ctx('cubic-bezier(0.2, 0, 0, 1)', { pasted: true }))
    expect(smartTab(curve)).toEqual({ type: 'cycle', which: 'media' })
    expect(smartEnter(curve, { ...sel, media: 1 })).toEqual({ type: 'copy', text: 'Easing.bezier(0.2, 0, 0, 1)' })
  })

  it('算式：回车复制，Tab 填回输入框', () => {
    const smart = detectSmart(ctx('2*3'))
    expect(smartEnter(smart, sel)).toEqual({ type: 'copy', text: '6' })
    expect(smartTab(smart)).toEqual({ type: 'fill', text: '6' })
  })

  it('JSON：回车复制格式化，Tab 复制压缩', () => {
    const smart = detectSmart(ctx('{"a": 1}'))
    expect(smartEnter(smart, sel)).toMatchObject({ type: 'copy', message: '已复制格式化的 JSON' })
    expect(smartTab(smart)).toEqual({ type: 'copy', text: '{"a":1}', message: '已复制压缩的 JSON' })
  })

  it('粘贴的链接：回车打开，Shift+回车（ignoreLink）照常搜索，Tab 不管', () => {
    const smart = detectSmart(ctx('看这个 example.com', { pastedLink: 'https://example.com/' }))
    expect(smartEnter(smart, sel)).toEqual({ type: 'open', href: 'https://example.com/' })
    expect(smartEnter(smart, sel, true)).toBeNull()
    expect(smartTab(smart)).toBeNull()
  })

  it('粘贴的单个汉字：回车照常搜索，Tab 复制码点', () => {
    const smart = detectSmart(ctx('猫', { pasted: true }))
    expect(smart?.kind).toBe('char')
    expect(smartEnter(smart, sel)).toBeNull()
    expect(smartTab(smart)).toEqual({ type: 'copy', text: 'U+732B', message: '已复制码点 U+732B' })
  })

  it('没有提示时都不管', () => {
    expect(smartEnter(null, sel)).toBeNull()
    expect(smartTab(null)).toBeNull()
  })
})
