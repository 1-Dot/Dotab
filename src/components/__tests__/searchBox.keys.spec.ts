// 搜索框对照测试（二）：推荐列表、方向键预览、回车和各种修饰键、鼠标
import { afterEach, describe, expect, it } from 'vitest'
import { mountSearchBox, type Rig, type RigOptions } from './searchBoxRig'

let box: Rig
const open = async (options: RigOptions = {}) => {
  box = await mountSearchBox(options)
  await box.focus()
}
afterEach(() => box.unmount())

// vue：一条浏览记录、一条收藏、三条联想
const VUE: RigOptions = {
  history: [{ url: 'https://vuejs.org/guide/?utm_source=x', title: 'Vue 教程', visitCount: 2 }],
  bookmarks: [{ url: 'https://pinia.vuejs.org/', title: 'Pinia' }],
  suggest: { vue: ['vue router', 'vue 3', 'vue.js'] },
}
const VUE_ROWS = ['vue router', 'vue 3', 'vue.js', 'Vue 教程', 'Pinia']

describe('方向键和预览', () => {
  it('↓ 一行行往下，框里显示那一行；到底再按回到你打的字，↑ 反过来', async () => {
    await open(VUE)
    await box.type('vue')
    expect(box.rows).toEqual(VUE_ROWS)
    expect(box.selected).toBe(-1)
    const seen: string[] = []
    for (let i = 0; i < 6; i++) {
      await box.keys('ArrowDown')
      seen.push(`${box.selected} ${box.caret}`)
    }
    expect(seen).toEqual([
      '0 vue router|',
      '1 vue 3|',
      '2 vue.js|',
      '3 https://vuejs.org/guide/?utm_source=x|',
      '4 https://pinia.vuejs.org/|',
      '-1 vue|',
    ])
    await box.keys('ArrowUp')
    expect([box.selected, box.text]).toEqual([4, 'https://pinia.vuejs.org/'])
    await box.keys('ArrowUp')
    expect(box.selected).toBe(3)
  })

  it('预览时列表不变，右边不提示', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowDown')
    await box.wait(1000)
    expect(box.rows).toEqual(VUE_ROWS)
    expect(box.hint).toBe('')
    expect(box.asked).toEqual(['v', 'vu', 'vue'].slice(-box.asked.length))
  })

  it('预览时 Tab、Shift+Tab 也能上下走；没预览时 Tab 不进列表', async () => {
    await open({ ...VUE, shortcuts: [] })
    await box.type('vue')
    await box.keys('Tab')
    expect([box.selected, box.done()]).toEqual([-1, ['Tab 移走焦点']])
    await box.keys('ArrowDown', 'Tab')
    expect(box.selected).toBe(1)
    await box.keys('Shift+Tab', 'Shift+Tab')
    expect([box.selected, box.text]).toEqual([-1, 'vue'])
  })

  it('Esc 回到你打的字，再按清空', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowDown', 'ArrowDown', 'Escape')
    expect([box.selected, box.caret]).toEqual([-1, 'vue|'])
    await box.keys('Escape')
    expect(box.text).toBe('')
  })

  it('有行内补全时，从预览回来连补全一起还原', async () => {
    await open({ shortcuts: [], history: [{ url: 'https://github.com/', title: 'GitHub', visitCount: 40, typedCount: 12 }] })
    await box.type('gi')
    await box.keys('ArrowDown')
    expect(box.caret).toBe('https://github.com/|')
    await box.keys('ArrowUp')
    expect(box.caret).toBe('gi[thub.com]')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://github.com/'])
  })

  it('预览时接着打字、退格，就在那一行的字上改', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowDown')
    await box.type('!')
    expect([box.selected, box.text]).toEqual([-1, 'vue router!'])
    await box.keys('Escape')
    await box.type('vue')
    await box.keys('ArrowDown', 'Backspace')
    expect([box.selected, box.text]).toEqual([-1, 'vue route'])
  })

  it('预览时左右挪光标：那一行的字算你打的', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowDown', 'ArrowLeft')
    expect([box.selected, box.caret]).toEqual([-1, 'vue route|r'])
    await box.keys('Escape')
    expect(box.text).toBe('')
  })

  it('预览时离开输入框：那一行的字留在框里', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowDown')
    await box.blur()
    expect([box.text, box.rows]).toEqual(['vue router', []])
    await box.focus()
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 vue router'])
  })

  it('带 Ctrl、Alt、⌘ 的方向键不动列表', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('Ctrl+ArrowDown', 'Alt+ArrowDown', 'Meta+ArrowUp')
    expect(box.selected).toBe(-1)
  })

  it('选中一行后联想才到：框里的字、选中的行、回车打开的始终是同一个', async () => {
    await open({ ...VUE, suggestDelay: 500 })
    await box.type('vue')
    expect(box.rows).toEqual(['Vue 教程', 'Pinia'])
    await box.press('ArrowDown')
    await box.press('ArrowDown')
    expect(box.text).toBe('https://pinia.vuejs.org/')
    await box.wait(1000)
    expect(box.rows).toEqual(VUE_ROWS)
    expect([box.rows[box.selected], box.text]).toEqual(['Pinia', 'https://pinia.vuejs.org/'])
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://pinia.vuejs.org/'])
  })
})

describe('空搜索框', () => {
  const DEVICES: RigOptions = {
    devices: [
      { deviceName: 'iPhone', tabs: [{ url: 'https://a.example.com/', title: '甲' }, { url: 'https://b.example.com/', title: '乙' }] },
    ],
  }

  it('用鼠标点进来列出其他设备的标签页，只是有焦点时不列', async () => {
    await open(DEVICES)
    expect(box.rows).toEqual([])
    await box.click()
    expect(box.rows).toEqual(['甲', '乙'])
    await box.keys('ArrowDown', 'Enter')
    expect(box.done()).toEqual(['打开 https://a.example.com/'])
  })

  it('打了字再清空就不再列', async () => {
    await open(DEVICES)
    await box.click()
    await box.type('z')
    await box.keys('Backspace')
    expect(box.rows).toEqual([])
  })

  it('没有列表时 ↓ 把焦点交给快捷方式，↑ 不动', async () => {
    await open()
    await box.keys('ArrowUp')
    expect(box.done()).toEqual([])
    await box.keys('ArrowDown')
    expect(box.done()).toEqual(['光标移到快捷方式'])
  })

  it('打了字而没有列表时 ↓ 不动', async () => {
    await open({ settings: { suggest: { engine: false, tabs: false, bookmarks: false, history: false, devices: false } } })
    await box.type('zzz')
    await box.keys('ArrowDown')
    expect(box.done()).toEqual([])
  })

  it('空着按回车、只有空格按回车：什么也不做', async () => {
    await open()
    await box.keys('Enter')
    await box.type('  ')
    await box.keys('Enter', 'Alt+Enter')
    expect(box.done()).toEqual([])
  })
})

describe('回车打开选中的一行', () => {
  it('联想：这一页、Shift 后台、Alt 前台', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowDown', 'Shift+Enter')
    expect(box.done()).toEqual(['搜索（新标签页） vue router'])
    expect([box.selected, box.text]).toEqual([0, 'vue router'])
    await box.keys('Alt+Enter')
    expect(box.done()).toEqual(['搜索（新标签页） vue router'])
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 vue router'])
    expect(box.text).toBe('')
  })

  it('网页：打开时去掉跟踪参数；Shift 在后台、Alt 和 ⌘ 在前台；接着按还是同一个', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowUp', 'ArrowUp', 'Shift+Enter', 'Alt+Enter', 'Meta+Enter', 'Enter')
    expect(box.done()).toEqual([
      '新标签页（后台） https://vuejs.org/guide/',
      '新标签页 https://vuejs.org/guide/',
      '新标签页 https://vuejs.org/guide/',
      '打开 https://vuejs.org/guide/',
    ])
  })

  it('关掉去跟踪参数时原样打开', async () => {
    await open({ ...VUE, settings: { suggest: { stripTracking: false } } })
    await box.type('vue')
    await box.keys('ArrowUp', 'ArrowUp', 'Enter')
    expect(box.done()).toEqual(['打开 https://vuejs.org/guide/?utm_source=x'])
  })

  it('开着的标签页切过去', async () => {
    await open({ tabs: [{ id: 7, windowId: 2, url: 'https://music.example.com/', title: '音乐' }] })
    await box.type('music')
    await box.keys('ArrowDown', 'Enter')
    expect(box.done()).toEqual(['切到标签页 7'])
    expect(box.text).toBe('')
  })

  it('选过的下次排第一', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowUp', 'Alt+Enter', 'Escape', 'Escape')
    expect(box.done()).toEqual(['新标签页 https://pinia.vuejs.org/'])
    await box.type('vue')
    expect(box.rows[0]).toBe('Pinia')
  })
})

describe('从推荐里删掉', () => {
  it('Shift+Delete 删浏览记录，框里回到你打的字', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowUp', 'ArrowUp', 'Shift+Delete')
    expect(box.done()).toEqual(['从浏览记录删除 https://vuejs.org/guide/?utm_source=x'])
    expect([box.selected, box.text]).toEqual([-1, 'vue'])
    expect(box.rows).toEqual(['vue router', 'vue 3', 'vue.js', 'Pinia'])
  })

  it('不是浏览记录的删不掉，也不改输入框', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowUp', 'Shift+Delete')
    expect(box.done()).toEqual([])
    expect(box.rows).toEqual(VUE_ROWS)
  })

  it('点叉删掉别的行，正在预览的不受影响', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowUp')
    expect(box.text).toBe('https://pinia.vuejs.org/')
    await box.removeRow(3)
    expect(box.done()).toEqual(['从浏览记录删除 https://vuejs.org/guide/?utm_source=x'])
    expect([box.rows[box.selected], box.text]).toEqual(['Pinia', 'https://pinia.vuejs.org/'])
  })
})

describe('鼠标点推荐', () => {
  it('点开、Ctrl 点和中键点在后台', async () => {
    await open(VUE)
    await box.type('vue')
    const row = (name: string) => box.rows.indexOf(name)
    await box.pickRow(row('Pinia'), { ctrl: true })
    await box.pickRow(row('Pinia'), { button: 1 })
    await box.pickRow(row('vue router'), { shift: true })
    await box.pickRow(row('Vue 教程'))
    expect(box.done()).toEqual([
      '新标签页（后台） https://pinia.vuejs.org/',
      '新标签页（后台） https://pinia.vuejs.org/',
      '搜索（新标签页） vue router',
      '打开 https://vuejs.org/guide/',
    ])
    expect(box.text).toBe('')
  })
})

describe('按住网页行（可能要拖走）', () => {
  it('输入框暂时失焦时列表照常显示，松手后焦点和光标都还回来', async () => {
    await open(VUE)
    await box.type('vue')
    await box.keys('ArrowLeft')
    document.querySelectorAll('.suggest-row')[3].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    await box.blur()
    expect(box.rows).toEqual(VUE_ROWS)
    window.dispatchEvent(new MouseEvent('mouseup'))
    await box.wait()
    expect([box.focused, box.caret, box.rows]).toEqual([true, 'vu|e', VUE_ROWS])
  })
})

describe('回车：没有选中推荐时', () => {
  it('普通文字搜索，Alt 或 ⌘ 在新标签页搜、字留着', async () => {
    await open()
    await box.type('hello world')
    await box.keys('Alt+Enter', 'Meta+Enter')
    expect(box.done()).toEqual(['搜索（新标签页） hello world', '搜索（新标签页） hello world'])
    expect(box.text).toBe('hello world')
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 hello world'])
    expect(box.text).toBe('')
  })

  it('网址直接打开；? 开头一定搜索；浏览器自己的页面走标签页接口', async () => {
    await open()
    await box.type('example.com/a')
    await box.keys('Alt+Enter', 'Enter')
    await box.type('?example.com')
    await box.keys('Enter')
    await box.type('chrome://settings')
    await box.keys('Enter')
    await box.type('localhost:5173')
    await box.keys('Enter')
    expect(box.done()).toEqual([
      '新标签页 https://example.com/a',
      '打开 https://example.com/a',
      '搜索 example.com',
      '标签页接口打开 chrome://settings',
      '打开 http://localhost:5173',
    ])
  })

  it('Ctrl+回车补上 www. 和 .com，加 Shift 在新标签页', async () => {
    await open()
    await box.type('dotab')
    await box.keys('Ctrl+Shift+Enter')
    expect([box.done(), box.text]).toEqual([['新标签页 https://www.dotab.com'], 'dotab'])
    await box.keys('Ctrl+Enter')
    expect([box.done(), box.text]).toEqual([['打开 https://www.dotab.com'], ''])
  })

  it('Ctrl+回车只算你打的字，不算补出来的', async () => {
    await open({ shortcuts: [], history: [{ url: 'https://github.com/', title: 'GitHub', visitCount: 40, typedCount: 12 }] })
    await box.type('gi')
    await box.keys('Ctrl+Enter')
    expect(box.done()).toEqual(['打开 https://www.gi.com'])
  })

  it('Ctrl+回车遇到补不成网址的句子，照常搜索', async () => {
    await open()
    await box.type('hello world')
    await box.keys('Ctrl+Enter')
    expect(box.done()).toEqual(['搜索 hello world'])
  })

  it('Shift+回车：补全和快捷方式照样打开', async () => {
    await open({ history: [{ url: 'https://zhihu.com/', title: '知乎', visitCount: 40, typedCount: 12 }] })
    await box.type('zhi')
    await box.keys('Shift+Enter')
    await box.type('yo')
    await box.keys('Shift+Enter')
    expect(box.done()).toEqual(['打开 https://zhihu.com/', '打开 https://www.youtube.com/'])
  })

  it('快捷方式 Alt+回车在新标签页打开，字留着', async () => {
    await open()
    await box.type('yo')
    await box.keys('Alt+Enter')
    expect([box.done(), box.text]).toEqual([['新标签页 https://www.youtube.com/'], 'yo'])
  })

  it('点搜索按钮和按回车一样', async () => {
    await open()
    await box.type('hello')
    await box.tap('.search-action-icon')
    await box.type('yo')
    await box.tap('.search-action-icon')
    expect(box.done()).toEqual(['搜索 hello', '打开 https://www.youtube.com/'])
  })

  it('点搜索按钮也打开补出来的网址', async () => {
    await open({ shortcuts: [], history: [{ url: 'https://github.com/', title: 'GitHub', visitCount: 40, typedCount: 12 }] })
    await box.type('gi')
    await box.blur()
    await box.tap('.search-action-icon')
    expect(box.done()).toEqual(['打开 https://github.com/'])
  })
})

describe('编号直达', () => {
  const BV = 'BV1xx411c7mD'

  it('BV 号：第一行就是它，回车打开，Shift+回车搜索', async () => {
    await open()
    await box.paste(BV)
    expect(box.rows).toEqual([`打开bilibili 视频 ${BV}`])
    expect(box.hint).toBe('↵打开')
    await box.keys('Shift+Enter')
    expect(box.done()).toEqual([`搜索 ${BV}`])
    await box.paste(BV)
    await box.keys('Alt+Enter', 'Enter')
    expect(box.done()).toEqual([
      `新标签页 https://www.bilibili.com/video/${BV}`,
      `打开 https://www.bilibili.com/video/${BV}`,
    ])
  })

  it('像仓库又没把握的只列出来，回车照常搜索', async () => {
    await open()
    await box.type('foo/bar')
    expect(box.rows).toEqual(['打开GitHub 仓库 foo/bar'])
    expect(box.hint).toBe('')
    await box.keys('Enter')
    expect(box.done()).toEqual(['搜索 foo/bar'])
    await box.type('foo/bar')
    await box.keys('ArrowDown')
    expect(box.text).toBe('foo/bar')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://github.com/foo/bar'])
  })

  it('去过的仓库就算有把握', async () => {
    await open({ history: [{ url: 'https://github.com/foo/bar', title: 'foo/bar', visitCount: 1 }] })
    await box.type('foo/bar')
    expect(box.hint).toBe('↵打开')
    await box.keys('Enter')
    expect(box.done()).toEqual(['打开 https://github.com/foo/bar'])
  })
})
