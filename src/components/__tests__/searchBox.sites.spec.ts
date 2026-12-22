// 搜索框对照测试（三）：关键词和站内搜索标签
import { afterEach, describe, expect, it } from 'vitest'
import { mountSearchBox, type Rig, type RigOptions } from './searchBoxRig'

let box: Rig
const open = async (options: RigOptions = {}) => {
  box = await mountSearchBox(options)
  await box.focus()
}
afterEach(() => box.unmount())

const BILI = 'https://search.bilibili.com/all?keyword='
const YT = 'https://www.youtube.com/results?search_query='

describe('进站内搜索', () => {
  it('关键词加空格：出标签、清空、占位文字换成“搜索...”；退格还原关键词', async () => {
    await open()
    await box.type('yt')
    expect(box.hint).toBe('空格在 YouTube 中搜索')
    await box.type(' ')
    expect([box.chips, box.text, box.placeholder]).toEqual([['YouTube'], '', '搜索...'])
    await box.keys('Backspace')
    expect([box.chips, box.caret]).toEqual([[], 'yt|'])
  })

  it('单字母的 b 能用，只是不提示', async () => {
    await open()
    await box.type('b')
    expect(box.hint).toBe('')
    await box.type(' ')
    expect(box.chips).toEqual(['bilibili'])
  })

  it('全角空格也算；so、pin 这类单词只能按 Tab', async () => {
    await open()
    await box.type('gh　')
    expect(box.chips).toEqual(['GitHub'])
    await box.keys('Escape')
    await box.type('so')
    expect(box.hint).toContain('Tab在 Stack Overflow 中搜索')
    await box.type(' ')
    expect([box.chips, box.text]).toEqual([[], 'so '])
    await box.keys('Backspace', 'Tab')
    expect(box.chips).toEqual(['Stack Overflow'])
  })

  it('关键词前面还有字、或者粘贴进来的，空格不进', async () => {
    await open()
    await box.type('a yt ')
    expect([box.chips, box.text]).toEqual([[], 'a yt '])
    await box.keys('Escape')
    await box.paste('yt ')
    expect(box.chips).toEqual([])
  })

  it('打到能认出的网站，Tab 进去；退格退出时不还原', async () => {
    await open()
    await box.type('yo')
    await box.keys('Tab')
    expect([box.chips, box.text]).toEqual([['YouTube'], ''])
    await box.keys('Backspace')
    expect([box.chips, box.text]).toEqual([[], ''])
  })

  it('没有快捷方式的网站也能 Tab 进', async () => {
    await open({ shortcuts: [] })
    await box.type('redd')
    expect(box.hint).toContain('Tab在 Reddit 中搜索')
    await box.keys('Tab')
    expect(box.chips).toEqual(['Reddit'])
  })
})

describe('在站里搜', () => {
  it('回车在这一页打开并去掉标签；Alt+回车开新标签页，标签和字都留着', async () => {
    await open()
    await box.type('yt 猫 咪')
    await box.keys('Alt+Enter')
    expect(box.done()).toEqual([`新标签页 ${YT}${encodeURIComponent('猫 咪')}`])
    expect([box.chips, box.text]).toEqual([['YouTube'], '猫 咪'])
    await box.keys('Enter')
    expect(box.done()).toEqual([`打开 ${YT}${encodeURIComponent('猫 咪')}`])
    expect([box.chips, box.text]).toEqual([[], ''])
  })

  it('里面不算算式、不补网址、不认快捷方式和关键词', async () => {
    await open({ history: [{ url: 'https://docs.example.com/', title: 'Docs', visitCount: 40, typedCount: 12 }] })
    await box.type('b do')
    expect([box.caret, box.ghost, box.hint, box.matched]).toEqual(['do|', '', '', null])
    await box.keys('Escape', 'Escape', 'Escape')
    await box.type('b 1+2')
    expect(box.hint).toBe('')
    await box.keys('Enter')
    expect(box.done()).toEqual([`打开 ${BILI}1%2B2`])
  })

  it('网址也当搜索词；Ctrl+回车一样', async () => {
    await open()
    await box.type('b example.com')
    await box.keys('Ctrl+Enter')
    expect(box.done()).toEqual([`打开 ${BILI}example.com`])
  })

  it('推荐里只有联想词，不混进浏览记录；选中就在站里搜', async () => {
    await open({ history: [{ url: 'https://cat.example.com/', title: 'cat', visitCount: 9 }], suggest: { cat: ['cat video', 'cat song'] } })
    await box.type('yt cat')
    expect(box.rows).toEqual(['cat video', 'cat song'])
    await box.keys('ArrowDown', 'ArrowDown', 'Shift+Enter')
    expect(box.done()).toEqual([`新标签页（后台） ${YT}cat%20song`])
    await box.keys('Enter')
    expect(box.done()).toEqual([`打开 ${YT}cat%20song`])
    expect(box.chips).toEqual([])
  })

  it('空着按回车什么也不做', async () => {
    await open()
    await box.type('yt ')
    await box.keys('Enter')
    expect([box.done(), box.chips]).toEqual([[], ['YouTube']])
  })

  it('在 npm 里打包名，回车直达包页面；Shift+回车在站里搜', async () => {
    await open()
    await box.type('npm vue')
    expect(box.rows[0]).toBe('打开npm 包 vue')
    await box.keys('Shift+Enter')
    expect(box.done()).toEqual(['打开 https://www.npmjs.com/search?q=vue'])
    await box.type('npm vue')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://www.npmjs.com/package/vue'])
    expect([box.chips, box.text]).toEqual([[], ''])
  })

  it('B站联想要权限：底部问一句，点叉不再问，不给权限说一声', async () => {
    await open({ suggest: { mao: ['mao mi'] } })
    await box.type('b mao')
    expect(document.querySelector('.suggest-offer')?.textContent).toContain('用 bilibili 自己的联想词')
    await box.tap('.offer-accept')
    expect(box.done()).toEqual(['提示 没有拿到权限，bilibili 标签下继续用搜索引擎的联想'])
    await box.tap('.offer-dismiss')
    expect(document.querySelector('.suggest-offer')).toBeNull()
  })
})

describe('叠几个标签', () => {
  it('有标签后打关键词或名字按 Tab 再加一个，字清掉；空格照常打字', async () => {
    await open()
    await box.type('yt bili')
    expect(box.hint).toBe('Tab同时在 bilibili 中搜索')
    await box.keys('Tab')
    expect([box.chips, box.text]).toEqual([['YouTube', 'bilibili'], ''])
    await box.type('gh ')
    expect([box.chips.length, box.text]).toEqual([2, 'gh '])
    await box.keys('Backspace', 'Tab')
    expect(box.chips).toEqual(['YouTube', 'bilibili', 'GitHub'])
    await box.keys('Backspace')
    expect([box.chips, box.text]).toEqual([['YouTube', 'bilibili'], 'gh'])
  })

  it('已经有的站不重复加，Tab 照常移走', async () => {
    await open()
    await box.type('yt yt')
    expect(box.hint).toBe('')
    await box.keys('Tab')
    expect([box.chips, box.done()]).toEqual([['YouTube'], ['Tab 移走焦点']])
  })

  it('满四个就不能再加', async () => {
    await open()
    await box.type('yt ')
    for (const word of ['b', 'gh', 'zh']) {
      await box.type(word)
      await box.keys('Tab')
    }
    expect(box.chips.length).toBe(4)
    await box.type('npm')
    expect(box.hint).toBe('↵打开 4 个标签页')
    await box.keys('Tab')
    expect([box.chips.length, box.text]).toEqual([4, 'npm'])
  })

  it('回车每个站各开一个：第一个在这一页，其余在后台', async () => {
    await open()
    await box.type('yt b')
    await box.keys('Tab')
    await box.type('cat')
    expect(box.hint).toBe('↵打开 2 个标签页')
    await box.keys('Alt+Enter')
    expect(box.done()).toEqual([`新标签页 ${YT}cat @4`, `新标签页（后台） ${BILI}cat @5`])
    expect(box.chips.length).toBe(2)
    await box.keys('Enter')
    expect(box.done()).toEqual([`新标签页（后台） ${BILI}cat @4`, `打开 ${YT}cat`])
    expect([box.chips, box.text]).toEqual([[], ''])
  })

  it('选中一条联想也是每个站各开一个，编号不直达', async () => {
    await open({ suggest: { cat: ['cat song'] } })
    await box.type('yt b')
    await box.keys('Tab')
    await box.type('cat')
    await box.keys('ArrowDown', 'Shift+Enter')
    expect(box.done()).toEqual([`新标签页（后台） ${YT}cat%20song @4`, `新标签页（后台） ${BILI}cat%20song @5`])
    await box.keys('Enter')
    expect(box.done()).toEqual([`新标签页（后台） ${BILI}cat%20song @4`, `打开 ${YT}cat%20song`])
  })

  it('点哪个标签去掉哪个，字留着，光标回到框里', async () => {
    await open()
    await box.type('yt b')
    await box.keys('Tab')
    await box.type('cat')
    await box.blur()
    await box.tap('.site-search-chip', 0)
    expect([box.chips, box.text, box.focused]).toEqual([['bilibili'], 'cat', true])
  })

  it('Esc 一次去掉全部标签，字留着；再按清空', async () => {
    await open()
    await box.type('yt b')
    await box.keys('Tab')
    await box.type('cat')
    await box.keys('Escape')
    expect([box.chips, box.text]).toEqual([[], 'cat'])
    await box.keys('Escape')
    expect(box.text).toBe('')
  })
})

describe('从别处加标签（把快捷方式拖进来、右键菜单）', () => {
  it('第一个标签清空输入框，之后再加字留着；光标进框', async () => {
    await open()
    await box.type('abc')
    await box.blur()
    await box.addSite('YouTube', YT + '{query}')
    expect([box.chips, box.text, box.focused]).toEqual([['YouTube'], '', true])
    await box.type('abc')
    await box.addSite('bilibili', BILI + '{query}')
    expect([box.chips, box.text]).toEqual([['YouTube', 'bilibili'], 'abc'])
  })

  it('有标签时不提示刚复制的链接', async () => {
    await open({ clipboard: 'https://example.com/copied' })
    expect(box.clip).not.toBe('')
    await box.type('yt ')
    expect(box.clip).toBe('')
    await box.keys('Enter')
    expect(box.done()).toEqual([])
  })

  it('去掉标签后原来收起的灰字又出来', async () => {
    await open()
    await box.type('yo')
    await box.keys('Escape')
    expect(box.ghost).toBe('')
    await box.keys('Tab')
    await box.type('yo')
    await box.keys('Escape')
    expect([box.chips, box.text, box.ghost]).toEqual([[], 'yo', 'uTube'])
  })
})

describe('快捷方式自己的搜索网址', () => {
  const shortcuts = [
    { id: 'gh', name: 'GitHub', url: 'https://github.com/', search: 'https://github.com/search?type=code&q={query}' },
    { id: 'yt', name: 'YouTube', url: 'https://www.youtube.com/', search: '' },
    { id: 'docs', name: 'Docs', url: 'https://docs.example.com/start', search: 'https://docs.example.com/find/{query}' },
  ]

  it('打名字按 Tab、打关键词按空格，搜的都是改过的网址', async () => {
    await open({ shortcuts })
    await box.type('doc')
    await box.keys('Tab')
    expect(box.chips).toEqual(['Docs'])
    await box.type('a/b')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://docs.example.com/find/a%2Fb'])
    box.unmount()

    await open({ shortcuts })
    await box.type('gh ')
    expect(box.chips).toEqual(['GitHub'])
    await box.type('ref')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://github.com/search?type=code&q=ref'])
  })

  it('关掉搜索的，打名字不再提示站内搜索；关键词照旧', async () => {
    await open({ shortcuts })
    await box.type('youtu')
    expect(box.hint).not.toContain('搜索')
    await box.keys('Tab')
    expect(box.chips).toEqual([])
    box.unmount()
    await open({ shortcuts })
    await box.type('yt ')
    expect(box.chips).toEqual(['YouTube'])
  })
})
