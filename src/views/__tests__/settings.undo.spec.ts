// 设置里一步步撤销：Ctrl+Z 撤，Ctrl+Shift+Z、Ctrl+Y 重做
import { afterEach, describe, expect, it } from 'vitest'
import { closeRig, entry, mountSettings, type SettingsRigOptions } from './settingsRig'

afterEach(closeRig)
type Rig = Awaited<ReturnType<typeof mountSettings>>

const image = { type: 'image', value: 'data:image/png;base64,a' }
const mount = async (options?: SettingsRigOptions, page?: string) => {
  const s = await mountSettings(options)
  if (page) await s.go(page)
  // 和点过控件以后一样，焦点不在输入框里
  const undo = () => s.key('z', { ctrlKey: true })
  const redo = () => s.key('Z', { ctrlKey: true, shiftKey: true })
  const last = () => s.log.at(-1)
  return { ...s, undo, redo, last }
}
const send = (el: HTMLInputElement, type: string, value?: string) => {
  if (value !== undefined) el.value = value
  el.dispatchEvent(new Event(type, { bubbles: true }))
}

describe('撤销和重做', () => {
  it('一步步撤，一步步重做，存下的跟着变', async () => {
    const s = await mount({}, '外观')
    await s.press('主题', '深色')
    await s.flip('入场动画')
    await s.choose('打开动画', '放大淡出')
    expect(await s.undo()).toBe(true)
    expect(s.last()).toBe('提示 已撤销“打开动画”')
    expect(s.saved().openAnimation).toBe('off')
    await s.undo()
    expect(s.saved().entranceAnimation).toBe(true)
    await s.undo()
    expect(s.saved().themeMode).toBe('system')
    expect(s.textOf(s.q('.theme-tile.active'))).toBe('跟随系统')
    const said = s.log.length
    await s.undo()
    expect(s.log).toHaveLength(said)
    await s.redo()
    expect(s.last()).toBe('提示 已重做“主题”')
    expect(s.saved().themeMode).toBe('dark')
    await s.key('y', { ctrlKey: true })
    expect(s.saved().entranceAnimation).toBe(false)
    // 又改了别的，就没有可重做的了
    await s.press('强调色', '冰蓝')
    await s.redo()
    expect(s.saved().openAnimation).toBe('off')
  })

  it('改的是别的栏：带过去；全撤完再关，不说设置已更新', async () => {
    const s = await mount({}, '搜索')
    await s.choose('联想来源', 'Google')
    await s.go('个人')
    s.scrolled.length = 0
    await s.undo()
    expect(s.textOf(s.q('.pcont h3'))).toBe('搜索')
    expect(s.scrolled).toEqual([s.row('联想来源')])
    expect(s.saved().suggest.source).toBe('auto')
    await s.close()
    expect(s.log).not.toContain('提示 设置已更新')
  })

  it('在搜索结果里看得见就不换栏', async () => {
    const s = await mount()
    const field = s.q<HTMLInputElement>('.find-input')!
    send(field, 'input', '收藏夹')
    await s.wait()
    await s.flip('收藏夹')
    await s.undo()
    expect(s.textOf(s.q('.pcont h3'))).toBe('搜索结果')
    expect(s.isOn('收藏夹')).toBe(true)
  })

  it('光标在输入框里：归输入框自己', async () => {
    const s = await mount()
    s.input('欢迎消息').focus()
    send(s.input('欢迎消息'), 'input', '新的')
    await s.wait()
    expect(await s.undo()).toBe(false)
    s.input('欢迎消息').blur()
    await s.undo()
    expect(s.input('欢迎消息').value).toBe('Hello, User')
    s.q<HTMLInputElement>('.find-input')!.focus()
    expect(await s.redo()).toBe(false)
  })

  it('别的组合键、关着的时候都不管', async () => {
    const s = await mount({}, '外观')
    await s.flip('入场动画')
    for (const init of [{}, { ctrlKey: true, altKey: true }, { metaKey: true }]) expect(await s.key('z', init)).toBe(false)
    await s.close()
    expect(await s.undo()).toBe(false)
    // 重新打开从头记
    await s.open()
    await s.undo()
    expect(s.saved().entranceAnimation).toBe(false)
  })
})

describe('哪些算一步', () => {
  const blur = (s: Rig) => s.input('模糊')
  const pictures = { settings: { backgroundLight: image, backgroundDark: image } }

  it('拖一次滑块算一步，拖两次算两步', async () => {
    const s = await mount(pictures, '背景')
    for (const v of ['60', '50', '40']) {
      send(blur(s), 'input', v)
      await s.wait(1000)
    }
    send(blur(s), 'change')
    await s.wait(1000)
    for (const v of ['30', '20']) {
      send(blur(s), 'input', v)
      await s.wait(100)
    }
    send(blur(s), 'change')
    await s.wait()
    await s.undo()
    expect(blur(s).value).toBe('40')
    await s.undo()
    expect(s.saved().overlayBlur).toBe(64)
  })

  it('键盘接连着调算一步；拖回原处不算', async () => {
    const s = await mount(pictures, '背景')
    for (const v of ['65', '66', '67']) {
      send(blur(s), 'input', v)
      await s.wait(50)
      send(blur(s), 'change')
    }
    await s.wait(1000)
    send(blur(s), 'input', '90')
    await s.wait(50)
    send(blur(s), 'input', '67')
    await s.wait(50)
    send(blur(s), 'change')
    await s.wait()
    await s.undo()
    expect(blur(s).value).toBe('64')
  })

  it('很快点两下开关是两步', async () => {
    const s = await mount({}, '外观')
    for (const theme of ['浅色', '深色']) {
      s.button(theme)!.click()
      await s.wait(20)
    }
    await s.undo()
    expect(s.saved().themeMode).toBe('light')
  })

  it('打一段字算一步，插占位符另算一步', async () => {
    const s = await mount()
    const input = s.input('欢迎消息')
    input.focus()
    for (const text of ['你', '你好']) {
      send(input, 'input', text)
      await s.wait(1000)
    }
    send(input, 'change')
    input.blur()
    await s.press('欢迎消息', '时段')
    s.input('欢迎消息').blur()
    await s.undo()
    expect(input.value).toBe('你好')
    await s.undo()
    expect(input.value).toBe('Hello, User')
  })

  it('选背景：换类型、来源、等授权，合起来一步', async () => {
    const s = await mount({ grant: true }, '背景')
    await s.choose('背景', '必应每日壁纸')
    await s.undo()
    expect(s.chosen('背景')).toBe('默认')
    await s.choose('背景', 'Windows 聚焦')
    expect(s.chosen('背景')).toBe('Windows 聚焦')
    await s.undo()
    expect(s.chosen('背景')).toBe('默认')
    await s.redo()
    expect(s.saved().backgroundLight).toEqual({ type: 'spotlight', value: '' })
  })

  it('换背景图：说的是看得见的那一项', async () => {
    const s = await mount(pictures, '背景')
    await s.upload('背景图', 'b.png')
    await s.undo()
    expect(s.last()).toBe('提示 已撤销“背景图”')
    expect(s.saved().backgroundLight).toEqual(image)
    await s.flip('分别设置浅色和深色背景图')
    await s.upload('深色背景图', 'c.png')
    await s.undo()
    expect(s.last()).toBe('提示 已撤销“深色背景图”')
    expect(s.saved()).toMatchObject({ backgroundLight: image, backgroundDark: image })
  })

  it('表单里每个字段都归得到一项', async () => {
    await mount()
    const { createApp, reactive } = await import('vue')
    const { createPinia } = await import('pinia')
    const { emptyForm, flatten } = await import('../../settings/form')
    const { useSettingsList } = await import('../../settings/list')
    const { createHistory } = await import('../../settings/history')
    const { allSettings } = await import('../../settings/types')
    let keys: string[] = []
    const app = createApp({
      setup() {
        const pane = { save: async () => {}, close: async () => {} }
        keys = allSettings(useSettingsList(reactive(emptyForm()), createHistory(), pane).pages).flatMap((item) => item.keys ?? [])
        return () => null
      },
    })
    app.use(createPinia()).mount(document.createElement('div'))
    for (const key of Object.keys(flatten(emptyForm()))) expect(keys, key).toContain(key)
    app.unmount()
  })
})

describe('不在设置里存的那些', () => {
  it('未读数：撤了把权限还回去，重做再要；没开成的不算一步', async () => {
    const s = await mount({ local: {} }, '外观')
    await s.flip('入场动画')
    s.q('.srow.is-expander')!.click()
    await s.wait()
    await s.flip('GitHub')
    await s.undo()
    expect(s.last()).toBe('提示 已撤销“未读数：GitHub”')
    expect(s.isOn('GitHub')).toBe(false)
    expect(s.local['dotab-github-notify']).toBe(false)
    await s.redo()
    expect(s.local['dotab-github-notify']).toBe(true)
    closeRig()

    const no = await mount({ local: {}, grant: false }, '外观')
    await no.flip('入场动画')
    no.q('.srow.is-expander')!.click()
    await no.wait()
    await no.flip('GitHub')
    await no.undo()
    expect(no.last()).toBe('提示 已撤销“入场动画”')
  })

  it('清除记住的选择', async () => {
    const picks = [{ text: 'a', url: 'https://a.com/', title: '', hits: 1, last: 0 }]
    const s = await mount({ stored: { 'dotab-picks': picks } }, '搜索')
    await s.press('已经记住 1 条', '清除')
    await s.undo()
    expect(JSON.parse(localStorage.getItem('dotab-picks')!)).toEqual(picks)
    expect(s.titles()).toContain('已经记住 1 条')
    await s.redo()
    expect(JSON.parse(localStorage.getItem('dotab-picks')!)).toEqual([])
  })

  it('收藏和取消收藏，放回原来的位置', async () => {
    const fav = (n: number) => ({ source: 'spotlight', id: `https://i.example/${n}.jpg`, remote: `https://i.example/${n}.jpg`, title: `图${n}`, copyright: '', location: '', link: '', addedAt: n })
    const spotlight = { type: 'spotlight', value: '' }
    const s = await mount({
      settings: { backgroundLight: spotlight, backgroundDark: spotlight },
      stored: { 'dotab-wallpaper-favorites': [fav(1), fav(2), fav(3)] },
      wallpaper: entry({ source: 'spotlight', id: 'https://i.example/9.jpg', remote: 'https://i.example/9.jpg' }),
    }, '背景')
    const ids = () => (JSON.parse(localStorage.getItem('dotab-wallpaper-favorites')!) as { id: string }[]).map((f) => f.id.at(-5))
    s.all('.fav-remove')[1].click()
    await s.wait()
    expect(ids()).toEqual(['1', '3'])
    await s.undo()
    expect(s.last()).toBe('提示 已撤销“取消收藏”')
    expect(ids()).toEqual(['1', '2', '3'])
    await s.press('背景', '收藏这张壁纸')
    expect(ids()).toEqual(['9', '1', '2', '3'])
    await s.undo()
    expect(ids()).toEqual(['1', '2', '3'])
    await s.redo()
    expect(ids()).toEqual(['9', '1', '2', '3'])
    // 从提示条撤过的，不再撤第二遍
    s.all('.fav-remove')[1].click()
    await s.wait()
    await s.toastAction()
    await s.undo()
    expect(ids()).toEqual(['1', '2', '3'])
  })
})
