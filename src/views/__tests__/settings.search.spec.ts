// 查找设置：左边打字，右边直接列出找到的设置，能在结果里改
import { afterEach, describe, expect, it } from 'vitest'
import { closeRig, mountSettings } from './settingsRig'

afterEach(closeRig)
type Rig = Awaited<ReturnType<typeof mountSettings>>

const field = () => document.querySelector<HTMLInputElement>('.find-input')!
const find = async (s: Rig, text: string) => {
  field().focus()
  field().value = text
  field().dispatchEvent(new Event('input', { bubbles: true }))
  await s.wait()
}
const results = (s: Rig) =>
  Object.fromEntries(
    s.all('.sgroup').map((g) => [s.textOf(s.q('.sgroup-title', g)), s.all('.sitem .srow-title', g).map((t) => s.textOf(t).replace(/实验$/, ''))]),
  )

const bing = { backgroundLight: { type: 'bing', value: '' }, backgroundDark: { type: 'bing', value: '' } }

describe('查找设置', () => {
  it('列出找到的几项，按栏分组，能直接改', async () => {
    const s = await mountSettings()
    await find(s, '收藏夹')
    expect(s.textOf(s.q('.pcont h3'))).toBe('搜索结果')
    expect(results(s)).toEqual({ 搜索: ['收藏夹'] })
    expect(s.q('.pnav button.active')).toBeNull()
    await s.flip('收藏夹')
    expect(s.saved().suggest.bookmarks).toBe(false)
  })

  it('标题对得上的在前，说明、别的叫法、选项也算；大小写、全角不管', async () => {
    const s = await mountSettings()
    await find(s, '同步')
    expect(Object.keys(results(s))).toEqual(['数据', '搜索'])
    await find(s, 'DARK')
    expect(results(s)).toEqual({ 外观: ['主题'] })
    await find(s, '展开成')
    expect(results(s)).toEqual({ 外观: ['打开动画'] })
    await find(s, 'ＵＴＭ')
    expect(results(s)).toEqual({ 搜索: ['去掉链接里的跟踪参数'] })
    // 几个词都要对上
    await find(s, '标签页 设备')
    expect(results(s)).toEqual({ 搜索: ['其他设备上的标签页'] })
  })

  it('搜到细项：连着上面那一项，收着的展开，别的细项不给', async () => {
    const s = await mountSettings({ local: {} })
    await find(s, 'youtube')
    expect(results(s)).toEqual({ 外观: ['快捷方式上显示未读数', 'YouTube'] })
    await s.flip('YouTube')
    expect(s.isOn('YouTube')).toBe(true)
    // 自己的标题就对得上：原样给，平时收着的还是收着
    await find(s, '未读数')
    expect(results(s)).toEqual({ 外观: ['快捷方式上显示未读数'] })
  })

  it('现在用不了的：说先开什么，带过去', async () => {
    const s = await mountSettings()
    await find(s, '底色浓度')
    expect(results(s)).toEqual({ 背景: ['底色浓度'] })
    expect(s.descOf('底色浓度')).toBe('先把背景换成图片或在线壁纸')
    s.scrolled.length = 0
    await s.press('底色浓度', '前往')
    expect(field().value).toBe('')
    expect(s.textOf(s.q('.pcont h3'))).toBe('背景')
    expect(s.scrolled).toEqual([s.row('背景')])
    closeRig()

    const t = await mountSettings({ settings: { ...bing, backgroundOverlay: false } })
    await find(t, '底色浓度')
    expect(results(t)).toEqual({ 背景: ['柔化背景图', '底色浓度'] })
    expect(t.descOf('底色浓度')).toBe('先打开“柔化背景图”')
    await t.flip('柔化背景图')
    expect(t.input('底色浓度').type).toBe('range')
  })

  it('关于页里的也搜得到', async () => {
    const s = await mountSettings()
    await find(s, '版本')
    expect(results(s)).toEqual({ 关于: ['更新记录'] })
    expect(s.q('.pcont .srow-icon')!.innerHTML).toBeTruthy()
    await s.press('更新记录', '前往')
    expect(s.textOf(s.q('.pcont h3'))).toBe('关于')
  })

  it('没找到、清空、换栏', async () => {
    const s = await mountSettings()
    await find(s, ' 不存在的 ')
    expect(s.textOf(s.q('.none-found'))).toBe('没有找到“不存在的”')
    s.button('清空')!.click()
    await s.wait()
    expect(s.textOf(s.q('.pcont h3'))).toBe('个人')
    expect(document.activeElement).toBe(field())
    await find(s, '主题')
    // 就是原来那一栏也回得去
    await s.go('个人')
    expect(s.textOf(s.q('.pcont h3'))).toBe('个人')
    expect(field().value).toBe('')
  })

  it('Esc 先清空，再按才关设置；选字时不管；回车走到第一个结果', async () => {
    const s = await mountSettings()
    await find(s, '入场动画')
    await s.key('Escape', { isComposing: true }, field())
    expect(field().value).toBe('入场动画')
    await s.key('Enter', {}, field())
    expect(document.activeElement).toBe(s.input('入场动画'))
    await s.key('Escape', {}, field())
    expect([field().value, s.ui.isSettingsModalOpen]).toEqual(['', true])
    await s.key('Escape', {}, field())
    expect(s.ui.isSettingsModalOpen).toBe(false)
    await s.open()
    expect(field().value).toBe('')
  })

  it('每一项都搜得到自己，编号不重复', async () => {
    const s = await mountSettings({ settings: bing })
    const titles: string[] = []
    for (const page of ['个人', '外观', '背景', '搜索', '数据']) {
      await s.go(page)
      s.q('.srow.is-expander')?.click()
      await s.wait(100)
      titles.push(...s.titles())
      const ids = s.all('.pcont [data-setting]').map((el) => el.dataset.setting)
      expect(new Set(ids).size).toBe(ids.length)
      for (const icon of s.all('.pcont .srow-icon')) expect(icon.innerHTML, icon.closest('.srow')?.textContent ?? '').toBeTruthy()
    }
    expect(titles.length).toBeGreaterThan(30)
    for (const title of titles) {
      await find(s, title)
      expect(s.titles(), title).toContain(title)
    }
    expect(s.warnings).toEqual([])
  })
})
