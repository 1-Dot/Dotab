// 搜索框对照测试（一）：打字、行内补全、灰字、输入法、粘贴、右边的提示
import { afterEach, describe, expect, it } from 'vitest'
import { mountSearchBox, type Rig, type RigOptions } from './searchBoxRig'

let box: Rig
const open = async (options: RigOptions = {}) => {
  box = await mountSearchBox(options)
  await box.focus()
}
afterEach(() => box.unmount())

const VISITED = [
  { url: 'https://github.com/', title: 'GitHub', visitCount: 40, typedCount: 12 },
  { url: 'https://gitlab.com/', title: 'GitLab', visitCount: 3, typedCount: 1 },
  { url: 'https://github.com/1-Dot/Dotab', title: 'Dotab', visitCount: 9, typedCount: 0 },
]
// 没有快捷方式时只看浏览记录的补全
const plain: RigOptions = { shortcuts: [], history: VISITED }

describe('行内补全：常去的网址直接补进输入框', () => {
  it('补出来的部分选中，提示回车打开，补的那个排第一行', async () => {
    await open(plain)
    await box.type('gi')
    expect(box.caret).toBe('gi[thub.com]')
    expect(box.hint).toContain('↵打开')
    expect(box.rows[0]).toBe('GitHub')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://github.com/'])
    expect(box.text).toBe('')
  })

  it('接着打的正好是下一个字：补全当场留着，不闪', async () => {
    await open(plain)
    await box.type('gi')
    await box.press('t')
    expect(box.caret).toBe('git[hub.com]')
    await box.wait()
    expect(box.caret).toBe('git[hub.com]')
  })

  it('打的字岔开了就换一个补，都对不上就不补', async () => {
    await open(plain)
    await box.type('gitl')
    expect(box.caret).toBe('gitl[ab.com]')
    await box.type('x')
    expect(box.caret).toBe('gitlx|')
    expect(box.hint).toBe('')
  })

  it('一直打到最后一个字：等于收下，回车照样打开那个网址', async () => {
    await open({ shortcuts: [], history: [{ url: 'http://www.nas.example.org/', title: 'NAS', visitCount: 9, typedCount: 4 }] })
    await box.type('nas.example.org')
    expect([box.caret, box.hint]).toEqual(['nas.example.org|', '↵打开'])
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 http://www.nas.example.org/'])
  })

  it('大小写照你打的留着', async () => {
    await open(plain)
    await box.type('Gi')
    expect(box.caret).toBe('Gi[thub.com]')
  })

  it('退格只删掉补出来的部分，这次不再补；再打字又补', async () => {
    await open(plain)
    await box.type('gi')
    await box.keys('Backspace')
    expect(box.caret).toBe('gi|')
    await box.keys('Backspace')
    expect(box.caret).toBe('g|')
    await box.type('i')
    expect(box.caret).toBe('gi[thub.com]')
  })

  it('打错字再退格：不会把网址补回来', async () => {
    await open(plain)
    await box.type('gitx')
    await box.keys('Backspace')
    expect(box.caret).toBe('git|')
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 git'])
  })

  it('→ 收下补全：列表跟着整个网址走，回车打开', async () => {
    await open(plain)
    await box.type('gi')
    await box.keys('ArrowRight')
    expect(box.caret).toBe('github.com|')
    expect(box.rows).toEqual(['GitHub', 'Dotab'])
    expect(box.hint).toContain('↵打开')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://github.com/'])
  })

  it('End 收下后接着打路径，补整个网页', async () => {
    await open(plain)
    await box.type('gi')
    await box.keys('End')
    await box.type('/')
    expect(box.caret).toBe('github.com/[1-Dot/Dotab]')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://github.com/1-Dot/Dotab'])
  })

  it('点一下输入框也算收下', async () => {
    await open(plain)
    await box.type('gi')
    await box.click(10)
    expect(box.caret).toBe('github.com|')
    await box.keys('Escape')
    expect(box.text).toBe('')
  })

  it('光标不在最后时不补', async () => {
    await open(plain)
    await box.type('it')
    await box.keys('Home')
    await box.type('g')
    expect(box.caret).toBe('g|it')
  })

  it('Esc 先去掉补出来的字，再清空，再离开输入框', async () => {
    await open(plain)
    await box.type('gi')
    await box.keys('Escape')
    expect(box.caret).toBe('gi|')
    await box.wait(1000)
    expect(box.caret).toBe('gi|')
    await box.keys('Escape')
    expect(box.text).toBe('')
    expect(box.focused).toBe(true)
    await box.keys('Escape')
    expect(box.focused).toBe(false)
  })

  it('设置里关掉补全就不补', async () => {
    await open({ ...plain, settings: { suggest: { autofill: false } } })
    await box.type('gi')
    expect(box.caret).toBe('gi|')
    expect(box.rows[0]).toBe('GitHub')
  })

  it('选过一次的网页，下次打同样的字直接补它', async () => {
    await open({ shortcuts: [], history: [{ url: 'https://www.figma.com/files/team', title: 'Team files', visitCount: 1 }] })
    await box.type('team')
    expect(box.caret).toBe('team|')
    await box.keys('ArrowDown', 'Alt+Enter')
    expect(box.done()).toEqual(['新标签页 https://www.figma.com/files/team'])
    await box.keys('Escape', 'Escape')
    await box.type('fig')
    expect(box.rows[0]).toBe('Team files')
  })
})

describe('灰字补全：快捷方式的名字', () => {
  it('显示剩下的字，图标下亮小点，回车打开', async () => {
    await open()
    await box.type('yo')
    expect([box.text, box.ghost, box.matched]).toEqual(['yo', 'uTube', 'yt'])
    expect(box.hint).toBe('Tab在 YouTube 中搜索↵打开')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://www.youtube.com/'])
    expect(box.matched).toBe(null)
  })

  it('→ 把名字补全，End 不补', async () => {
    await open()
    await box.type('yo')
    await box.keys('End')
    expect(box.text).toBe('yo')
    await box.keys('ArrowRight')
    expect([box.caret, box.ghost]).toEqual(['YouTube|', ''])
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://www.youtube.com/'])
  })

  it('第一下退格只收起灰字，第二下才删字；收起后回车是搜索', async () => {
    await open()
    await box.type('yo')
    await box.keys('Backspace')
    expect([box.text, box.ghost, box.matched]).toEqual(['yo', '', null])
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 yo'])
    await box.type('yo')
    await box.keys('Delete', 'Backspace')
    expect(box.text).toBe('y')
  })

  it('Esc 先收起灰字，再清空', async () => {
    await open()
    await box.type('yo')
    await box.keys('Escape')
    expect([box.text, box.ghost]).toEqual(['yo', ''])
    await box.keys('Escape')
    expect(box.text).toBe('')
  })

  it('光标挪到中间时灰字让开', async () => {
    await open()
    await box.type('yo')
    await box.keys('ArrowLeft')
    expect(box.ghost).toBe('')
    await box.keys('End')
    expect(box.ghost).toBe('uTube')
  })

  it('按域名匹配的没有灰字，回车照样打开', async () => {
    await open({ shortcuts: [{ id: 'm', name: '我的邮箱', url: 'https://mail.example.org/inbox' }] })
    await box.type('mail')
    expect([box.ghost, box.matched]).toEqual(['', 'm'])
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://mail.example.org/inbox'])
  })

  it('同一个网站：用快捷方式的灰字，不补网址', async () => {
    await open({ history: VISITED })
    await box.paste('gi')
    expect([box.caret, box.ghost]).toEqual(['gi|', 'tHub'])
  })

  it('打第一个字母时已经补上网址的，接着打也留着它', async () => {
    await open({ history: VISITED })
    await box.type('gi')
    expect([box.caret, box.ghost, box.matched]).toEqual(['gi[thub.com]', '', 'gh'])
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://github.com/'])
  })

  it('不同网站：明显更常去的网址优先', async () => {
    await open({ history: VISITED, shortcuts: [{ id: 'g', name: 'Gitea', url: 'https://git.example.com/' }] })
    await box.type('gi')
    expect([box.caret, box.ghost]).toEqual(['gi[thub.com]', ''])
  })

  it('失焦时灰字、提示和小点都收起', async () => {
    await open()
    await box.type('yo')
    await box.blur()
    expect([box.ghost, box.hint, box.matched, box.rows]).toEqual(['', '', null, []])
    await box.focus()
    expect(box.matched).toBe('yt')
  })
})

describe('输入法', () => {
  it('组字时不补全、不提示，列表停在组字前', async () => {
    await open({ ...plain, suggest: { a: ['apple'], a你好: ['a你好 歌词'] } })
    await box.type('a')
    expect(box.rows).toEqual(['apple'])
    await box.compose(['ni', 'ni hao'], '你好', false)
    expect([box.rows, box.hint, box.ghost]).toEqual([['apple'], '', ''])
    await box.endComposition('你好')
    expect([box.text, box.rows]).toEqual(['a你好', ['a你好 歌词']])
  })

  it('组字中按回车交给输入法', async () => {
    await open()
    await box.compose(['yo'], 'yo', false)
    await box.keys('Enter', 'Escape', 'ArrowDown')
    expect(box.done()).toEqual([])
    expect(box.text).toBe('yo')
  })

  it('用输入法打出来的英文，定下来以后照样补网址', async () => {
    await open(plain)
    await box.compose(['g', 'gi'], 'gi')
    expect(box.caret).toBe('gi[thub.com]')
  })

  it('用输入法打出来的快捷方式名字也有灰字', async () => {
    await open()
    await box.compose(['yo'], 'yo')
    expect(box.ghost).toBe('uTube')
  })
})

describe('算式、颜色、字符、换算', () => {
  it('算式：回车复制结果，输入框不变；Tab 把结果填回去', async () => {
    await open()
    await box.type('1+2*3')
    expect(box.hint).toBe('= 7↵复制')
    await box.keys('Enter')
    expect(box.done()).toEqual(['复制 7', '提示 已复制 7'])
    expect(box.text).toBe('1+2*3')
    await box.keys('Tab')
    expect(box.caret).toBe('7|')
    await box.type('*2')
    expect(box.hint).toBe('= 14↵复制')
  })

  it('粘贴的算式按 Tab：结果接着算，不当成粘贴的单个字符', async () => {
    await open()
    await box.paste('1+2*3')
    await box.keys('Tab')
    expect([box.caret, box.hint]).toEqual(['7|', ''])
  })

  it('颜色：Tab 换写法，回车复制选中的；改了字回到第一种', async () => {
    await open()
    await box.type('#ff0000')
    expect(box.hintPick).toBe('rgb(255 0 0)')
    await box.keys('Tab')
    const second = box.hintPick
    expect(second).toContain('oklch')
    await box.keys('Enter')
    expect(box.done()[0]).toBe('复制 ' + second)
    await box.keys('Backspace')
    await box.type('1')
    expect(box.hintPick).toBe('rgb(255 0 1)')
  })

  it('颜色：点一下某种写法就复制它', async () => {
    await open()
    await box.type('#ff0000')
    await box.tap('.hint-color-item', 1)
    expect(box.done()[0]).toContain('复制 oklch')
  })

  it('拍速：Tab 在毫秒和帧数间换，回车复制选中的数字；改了字回到第一种', async () => {
    await open()
    await box.type('172bpm')
    expect(box.hint).toBe('348.837 ms20.93 帧 @6010.465 帧 @30↵复制')
    expect(box.hintPick).toBe('348.837 ms')
    await box.keys('Enter', 'Tab', 'Enter')
    expect(box.done()).toEqual(['复制 348.837', '提示 已复制 348.837', '复制 20.93', '提示 已复制 20.93'])
    expect(box.text).toBe('172bpm')
    await box.type(' 24fps')
    expect(box.hintPick).toBe('348.837 ms')
    await box.keys('Tab')
    expect(box.hintPick).toBe('8.372 帧 @24')
    await box.keys('Tab')
    expect(box.hintPick).toBe('348.837 ms')
  })

  it('时间码加减：回车复制；单个时间码、起止时间照常搜索', async () => {
    await open()
    await box.type('01:23+0:45')
    expect(box.hintPick).toBe('02:08')
    await box.keys('Enter')
    expect(box.done()[0]).toBe('复制 02:08')
    await box.keys('Escape')
    await box.type('9:00-17:00')
    expect(box.hint).toBe('')
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 9:00-17:00'])
  })

  it('粘贴曲线：小点照着跑，Tab 换平台，回车和点一下都能复制', async () => {
    await open()
    await box.paste('cubic-bezier(0.34, 1.56, 0.64, 1)')
    expect(document.querySelector('.search-hint .curve-preview')).not.toBeNull()
    expect(box.hint).toBe('ComposeRemotion↵复制')
    await box.keys('Enter', 'Tab', 'Enter')
    expect(box.done().filter((l) => l.startsWith('复制'))).toEqual([
      '复制 CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)',
      '复制 Easing.bezier(0.34, 1.56, 0.64, 1)',
    ])
    await box.tap('.hint-color-item', 0)
    expect(box.done()[0]).toBe('复制 CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)')
  })

  it('码点：回车复制字符，Tab 在几种写法间换；名称读好后出现', async () => {
    await open({ fetches: { 'unicode-names': '2764;HEAVY BLACK HEART' } })
    await box.type('u+2764')
    expect(box.hintPick).toBe('❤')
    await box.keys('Enter', 'Tab', 'Enter')
    expect(box.done().filter((l) => l.startsWith('复制'))).toEqual(['复制 ❤', '复制 U+2764'])
  })

  it('粘贴的单个汉字：Tab 复制码点，回车照常搜索', async () => {
    await open({ fetches: { 'unicode-names': '' } })
    await box.paste('猫')
    expect(box.hint).toContain('Tab复制码点')
    await box.keys('Tab')
    expect(box.done()[0]).toBe('复制 U+732B')
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 猫'])
  })

  it('打出来的单个汉字没有字符提示', async () => {
    await open()
    await box.compose(['mao'], '猫')
    expect(box.hint).toBe('')
  })

  it('写了目标单位的换算回车复制；没写的回车照常搜索，Tab 复制', async () => {
    await open()
    await box.type('10 inch in cm')
    expect(box.hint).toBe('= 25.4 cm↵复制')
    await box.keys('Enter')
    expect(box.done()[0]).toBe('复制 25.4')
    await box.keys('Escape')
    await box.type('10 inch')
    expect(box.hint).toContain('Tab复制')
    await box.keys('Tab')
    expect(box.done()[0]).toContain('复制 25.4')
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 10 inch'])
  })

  it('汇率：第一次出现时才取，取到后出结果', async () => {
    await open({ fetches: { 'er-api': { result: 'success', rates: { USD: 1, CNY: 7 }, time_last_update_unix: 1797811200 } } })
    await box.type('100 usd to cny')
    expect(box.hint).toContain('≈ 700')
    await box.keys('Enter')
    expect(box.done()[0]).toBe('复制 700.00')
  })

  it('汇率取不到时说一声，回车什么也不做', async () => {
    await open({ fetches: { 'er-api': null, frankfurter: null } })
    await box.type('100 usd to cny')
    expect(box.hint).toBe('没能取到汇率')
    await box.keys('Enter')
    expect(box.done()).toEqual([])
  })

  it('时区只看一眼，回车照常搜索；时间会自己走', async () => {
    await open()
    await box.type('tokyo')
    expect(box.hint).toContain('13:00')
    await box.wait(60_000)
    expect(box.hint).toContain('13:01')
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 tokyo'])
  })
})

describe('JSON', () => {
  it('粘贴后就地显示排好的，不出推荐，也不发给搜索引擎', async () => {
    await open()
    await box.paste('{"a":1}')
    expect(box.json).toBe('{\n  "a": 1\n}')
    expect(box.rows).toEqual([])
    expect(box.asked).toEqual([])
    await box.keys('Enter', 'Tab')
    expect(box.done().filter((l) => l.startsWith('复制'))).toEqual(['复制 {\n  "a": 1\n}', '复制 {"a":1}'])
    await box.tap('.json-actions .btn--secondary')
    expect(box.done()[0]).toBe('复制 {"a":1}')
    await box.keys('Escape')
    expect([box.text, box.json]).toEqual(['', ''])
  })

  it('格式不对时回车和 Tab 都不动', async () => {
    await open()
    await box.paste('{"a":1,}')
    const text = box.text
    await box.keys('Enter', 'Tab')
    expect(box.done()).toEqual([])
    expect(box.text).toBe(text)
  })
})

describe('粘贴的链接', () => {
  it('文字里夹着链接：回车打开它，Shift+回车搜整段，Tab 出二维码', async () => {
    await open()
    await box.paste('看看这个 https://example.com/a 很好笑')
    expect(box.hint).toBe('↵打开 example.com/a⇧↵搜索Tab二维码')
    await box.keys('Tab')
    expect(box.qr).toBe('example.com/a')
    await box.keys('Tab')
    expect(box.qr).toBe('')
    await box.keys('Shift+Enter')
    expect(box.done()).toEqual(['搜索 看看这个 https://example.com/a 很好笑'])
    await box.paste('看看这个 https://example.com/a 很好笑')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://example.com/a'])
  })

  it('粘贴完再打字就不算了', async () => {
    await open()
    await box.paste('看看 https://example.com/a ')
    await box.type('好')
    expect(box.hint).toBe('')
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 看看 https://example.com/a 好'])
  })

  it('删几个字、链接还在就还算', async () => {
    await open()
    await box.paste('https://example.com/a 看看')
    await box.keys('Backspace')
    expect(box.hint).toContain('打开 example.com/a')
  })

  it('整段就是链接时不提示搜索；打开时去掉跟踪参数', async () => {
    await open()
    await box.paste('https://example.com/a?utm_source=x&id=3')
    expect(box.hint).toBe('↵打开 example.com/aTab二维码')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://example.com/a?id=3'])
  })

  it('把文字或链接拖进来：和粘贴一样', async () => {
    await open()
    await box.drop({ 'text/uri-list': '# 注释\nhttps://example.com/b', 'text/plain': '别的' })
    expect(box.text).toBe('https://example.com/b')
    expect(box.focused).toBe(true)
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://example.com/b'])
  })

  it('拖进来的文字接在已经打的字后面，换行收成空格', async () => {
    await open()
    await box.drop({ 'text/plain': '  渐进模糊\n怎么写 ' })
    expect(box.caret).toBe('渐进模糊 怎么写|')
    await box.drop({ 'text/plain': 'CSS' })
    expect(box.caret).toBe('渐进模糊 怎么写 CSS|')
    expect(box.done()).toEqual([])
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 渐进模糊 怎么写 CSS'])
  })

  it('拖进来的文字本身是网址：回车打开它', async () => {
    await open()
    await box.drop({ 'text/plain': 'https://example.com/c' })
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://example.com/c'])
  })

  it('拖进空白文字：框里的字不变，也不抢光标', async () => {
    await open()
    await box.type('abc')
    await box.blur()
    await box.drop({ 'text/plain': ' \n ' })
    expect(box.text).toBe('abc')
    expect(box.focused).toBe(false)
  })

  it('只从别处拿一份文字；框里自己选中的字交给浏览器挪', async () => {
    await open()
    await box.type('hello world')
    const drag = (type: string, target: Element) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      const dataTransfer = { types: ['text/plain'], dropEffect: 'move', getData: () => 'world' }
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
      target.dispatchEvent(event)
      return { taken: event.defaultPrevented, effect: dataTransfer.dropEffect }
    }
    const wrapper = box.input.closest('.search-box-wrapper')!
    expect(drag('dragover', wrapper)).toEqual({ taken: true, effect: 'copy' })
    drag('dragleave', wrapper)

    drag('dragstart', box.input)
    expect(drag('dragover', box.input).taken).toBe(false)
    expect(drag('drop', box.input).taken).toBe(false)
    expect(box.text).toBe('hello world')
    drag('dragend', box.input)
    expect(drag('dragover', wrapper).taken).toBe(true)
  })

  it('推荐行拖回搜索框：什么也不做', async () => {
    await open()
    await box.drop({ 'application/x-dotab-suggestion': 'https://a.com', 'text/plain': 'https://a.com' })
    expect(box.text).toBe('')
  })
})

describe('网址的二维码', () => {
  it('打出网址后 Tab 开关，Esc 先关二维码，改了字也关', async () => {
    await open()
    await box.type('example.com/x')
    expect(box.hint).toBe('Tab二维码')
    await box.keys('Tab')
    expect([box.qr, box.rows]).toEqual(['example.com/x', []])
    await box.keys('Escape')
    expect([box.qr, box.text]).toEqual(['', 'example.com/x'])
    await box.keys('Tab')
    await box.type('y')
    expect(box.qr).toBe('')
  })
})

describe('刚复制的链接', () => {
  const copied: RigOptions = { clipboard: 'https://example.com/copied?utm_source=x' }

  it('空框时提示，回车打开；占位文字让开', async () => {
    await open(copied)
    expect(box.clip).toContain('打开刚复制的链接 example.com/copied')
    expect(box.placeholder).toBe('')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://example.com/copied'])
    expect(box.clip).toBe('')
  })

  it('打了字就收起，清空又回来；点叉不再提示', async () => {
    await open(copied)
    await box.type('a')
    expect(box.clip).toBe('')
    await box.keys('Backspace')
    expect(box.clip).not.toBe('')
    await box.tap('.clip-close')
    expect([box.clip, box.placeholder]).toEqual(['', 'What are you looking for today?'])
  })

  it('Alt+回车在新标签页打开', async () => {
    await open(copied)
    await box.keys('Alt+Enter')
    expect(box.done()).toEqual(['新标签页 https://example.com/copied'])
  })

  it('组字时也收起', async () => {
    await open(copied)
    await box.compose(['ni'], '你', false)
    expect(box.clip).toBe('')
  })
})

describe('发给搜索引擎的字', () => {
  it('太长的、像密钥的不发', async () => {
    await open()
    await box.paste('x'.repeat(201))
    await box.keys('Escape')
    await box.paste('base64 解码 aGVsbG8=')
    await box.keys('Escape')
    await box.type('vue')
    expect(box.asked).toEqual(['vue'])
  })
})
