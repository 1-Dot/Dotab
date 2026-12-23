import { afterEach, describe, expect, it } from 'vitest'
import { forceable, openStates } from '../states'

afterEach(() => {
  document.head.replaceChildren()
  document.body.replaceChildren()
})

describe('forceable', () => {
  it('每种状态各配一个类，原来的写法照旧有效', () => {
    expect(forceable('.a:hover')).toBe('.a:is(:hover, .sg-hover)')
    expect(forceable('.a:active .b')).toBe('.a:is(:active, .sg-active) .b')
    expect(forceable('.a:hover::after')).toBe('.a:is(:hover, .sg-hover)::after')
  })

  it('focus、focus-visible、focus-within 不会认混', () => {
    expect(forceable('.a:focus')).toBe('.a:is(:focus, .sg-focus)')
    expect(forceable('.a:focus-visible')).toBe('.a:is(:focus-visible, .sg-focus-visible)')
    expect(forceable('.a:focus-within')).toBe('.a:is(:focus-within, .sg-focus-within)')
  })

  it('嵌在 :not()、:has() 里的和同一条里的好几处都改', () => {
    expect(forceable('.a:not(:hover)')).toBe('.a:not(:is(:hover, .sg-hover))')
    expect(forceable('.a.active:hover, .a:active')).toBe('.a.active:is(:hover, .sg-hover), .a:is(:active, .sg-active)')
  })

  it('类名里带 hover、active 的不动', () => {
    expect(forceable('.is-active .link-hover')).toBe('.is-active .link-hover')
  })
})

describe('openStates', () => {
  const load = (css: string) => {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    document.body.innerHTML = '<button class="a sg-hover"></button><button class="a"></button>'
    return Array.from(document.querySelectorAll('button'), (el) => () => getComputedStyle(el).opacity)
  }

  it('加上类就是那个状态，没加的不变', () => {
    const [forced, plain] = load('.a { opacity: 1 } .a:hover { opacity: 0.5 }')
    expect(openStates()).toEqual([])
    expect([forced(), plain()]).toEqual(['0.5', '1'])
  })

  it('先后顺序不变：写在后面的照旧压过前面的', () => {
    const [forced] = load('.a:hover { opacity: 0.5 } .a:not(.b) { opacity: 0.8 }')
    openStates()
    expect(forced()).toBe('0.8')
  })

  it('@media 里面的也改，跑第二遍不会套两层', () => {
    load('@media screen { .a:hover { opacity: 0.5 } }')
    openStates()
    openStates()
    const media = document.styleSheets[0].cssRules[0] as CSSMediaRule
    expect((media.cssRules[0] as CSSStyleRule).selectorText).toBe('.a:is(:hover, .sg-hover)')
  })
})
