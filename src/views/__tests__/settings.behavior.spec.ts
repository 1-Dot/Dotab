// 设置里每一项的行为：点了存到哪、什么时候出现、提示什么
import { afterEach, describe, expect, it } from 'vitest'
import { closeRig, entry, mountSettings } from './settingsRig'

afterEach(closeRig)

const at = (value: unknown, path: string) =>
  path.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown>)?.[k], value)

describe('分区', () => {
  it('六栏，每栏的标题和里面有哪些项', async () => {
    const s = await mountSettings({ stored: { 'dotab-picks': [{ text: 'gh', url: 'https://github.com/', title: '', hits: 1, last: 0 }] } })
    const seen: Record<string, unknown> = {}
    for (const label of s.all('.pnav button').map(s.textOf)) {
      await s.go(label)
      expect(s.textOf(s.q('.pcont h3'))).toBe(label)
      expect(s.q('.pnav button.active')?.getAttribute('aria-current')).toBe('page')
      seen[label] = s.all('.sgroup').map((g) => [s.textOf(s.q('.sgroup-title', g)), s.all('.sitem', g).map((i) => s.textOf(s.q('.srow-title', i)))])
    }
    expect(seen).toMatchInlineSnapshot(`
      {
        "个人": [
          [
            "",
            [
              "头像",
              "欢迎消息",
            ],
          ],
        ],
        "关于": [],
        "外观": [
          [
            "颜色",
            [
              "主题",
              "强调色",
            ],
          ],
          [
            "动画",
            [
              "入场动画",
              "打开动画实验",
              "占位文字淡出成光标实验",
            ],
          ],
          [
            "快捷方式",
            [
              "已经开着时切过去",
              "快捷方式上显示未读数",
            ],
          ],
        ],
        "搜索": [
          [
            "搜索框",
            [
              "新标签页打开时光标进搜索框实验",
            ],
          ],
          [
            "搜索框下面的推荐",
            [
              "搜索引擎联想",
              "联想来源",
              "已打开的标签页",
              "其他设备上的标签页",
              "收藏夹",
              "浏览过的网页",
              "自动补全常去的网址",
              "记住我选过的网页",
              "已经记住 1 条",
            ],
          ],
          [
            "打开链接",
            [
              "去掉链接里的跟踪参数",
            ],
          ],
        ],
        "数据": [
          [
            "备份",
            [
              "导出备份",
              "从文件导入",
            ],
          ],
          [
            "同步",
            [
              "在电脑之间同步",
            ],
          ],
        ],
        "背景": [
          [
            "",
            [
              "背景",
            ],
          ],
        ],
      }
    `)
    expect(s.warnings).toEqual([])
  })

  it('上下键换分区，头尾相接', async () => {
    const s = await mountSettings()
    const nav = () => s.textOf(s.q('.pnav button.active'))
    expect(document.activeElement?.textContent?.trim()).toBe('个人')
    await s.key('ArrowUp')
    expect(nav()).toBe('关于')
    await s.key('ArrowDown')
    await s.key('ArrowDown')
    expect(nav()).toBe('外观')
    expect(document.activeElement?.textContent?.trim()).toBe('外观')
  })

  it('再打开时回到第一栏', async () => {
    const s = await mountSettings()
    await s.go('搜索')
    await s.close()
    expect(s.q('.settings-layer')).toBeNull()
    await s.open()
    expect(s.textOf(s.q('.pcont h3'))).toBe('个人')
  })

  it('Esc 和点外面都能关', async () => {
    const s = await mountSettings()
    expect(await s.key('Escape')).toBe(true)
    expect(s.ui.isSettingsModalOpen).toBe(false)
    await s.open()
    s.q('.settings-layer')!.click()
    await s.wait()
    expect(s.ui.isSettingsModalOpen).toBe(false)
  })
})

// 只有开和关的项：[栏, 标题, 存在哪, 默认]
const TOGGLES: [string, string, string, boolean][] = [
  ['外观', '入场动画', 'entranceAnimation', true],
  ['外观', '占位文字淡出成光标', 'placeholderFade', true],
  ['外观', '已经开着时切过去', 'switchToOpenTab', true],
  ['搜索', '新标签页打开时光标进搜索框', 'focusSearchOnOpen', false],
  ['搜索', '搜索引擎联想', 'suggest.engine', true],
  ['搜索', '已打开的标签页', 'suggest.tabs', true],
  ['搜索', '其他设备上的标签页', 'suggest.devices', true],
  ['搜索', '收藏夹', 'suggest.bookmarks', true],
  ['搜索', '浏览过的网页', 'suggest.history', true],
  ['搜索', '自动补全常去的网址', 'suggest.autofill', true],
  ['搜索', '记住我选过的网页', 'suggest.learnPicks', true],
  ['搜索', '去掉链接里的跟踪参数', 'suggest.stripTracking', true],
]

describe('开关', () => {
  it.each(TOGGLES)('%s：%s', async (section, title, path, initial) => {
    const s = await mountSettings()
    await s.go(section)
    expect(s.isOn(title)).toBe(initial)
    await s.flip(title)
    expect(s.isOn(title)).toBe(!initial)
    expect(at(s.saved(), path)).toBe(!initial)
    expect(at(s.settings.$state, path)).toBe(!initial)
    await s.flip(title)
    expect(at(s.saved(), path)).toBe(initial)
  })

  it.each([
    ['柔化背景图', 'backgroundOverlay', true],
    ['按图片明暗自动调整浓淡', 'overlayAdaptive', true],
    ['壁纸入场动画', 'wallpaperEntrance', true],
    ['右下角显示地点和出处', 'wallpaperCredit', true],
    ['只在收藏里轮换', 'wallpaperFavoritesOnly', false],
  ] as const)('背景：%s', async (title, path, initial) => {
    const bing = { type: 'bing', value: '' }
    const s = await mountSettings({ settings: { backgroundLight: bing, backgroundDark: bing } })
    await s.go('背景')
    expect(s.isOn(title)).toBe(initial)
    await s.flip(title)
    expect(s.saved()[path]).toBe(!initial)
  })
})

describe('细项', () => {
  it('打开上面的开关马上出现，关掉不留空行', async () => {
    const s = await mountSettings({ settings: { suggest: { engine: false } } })
    await s.go('搜索')
    expect(s.titles()).not.toContain('联想来源')
    await s.flip('搜索引擎联想')
    expect(s.titles()).toContain('联想来源')
    await s.flip('搜索引擎联想')
    expect(s.q('.srow-children', s.row('搜索引擎联想'))).toBeNull()
  })
})

describe('个人', () => {
  it('头像：换一张、重置', async () => {
    const s = await mountSettings()
    expect(s.button('重置')).toBeUndefined()
    await s.upload('头像', 'me.png')
    expect(s.saved().avatarUrl).toBe('data:image/png;base64,me.png')
    expect(s.q('.row-avatar')!.getAttribute('src')).toBe('data:image/png;base64,me.png')
    await s.press('头像', '重置')
    expect(s.saved().avatarUrl).toBe('/images/avatar.png')
  })

  it('欢迎消息：打字就存，插占位符，显示预览', async () => {
    const s = await mountSettings({ settings: { greetingMessage: '你好' } })
    expect(s.input('欢迎消息').value).toBe('你好')
    expect(s.descOf('欢迎消息')).toBe('')
    await s.enter('欢迎消息', ' ，点酱 ')
    expect(s.saved().greetingMessage).toBe('，点酱')
    s.input('欢迎消息').setSelectionRange(0, 0)
    await s.press('欢迎消息', '时段')
    expect(s.input('欢迎消息').value).toBe('{time} ，点酱 ')
    expect(document.activeElement).toBe(s.input('欢迎消息'))
    expect(s.input('欢迎消息').selectionStart).toBe('{time}'.length)
    expect(s.saved().greetingMessage).toBe('{time} ，点酱')
    expect(s.descOf('欢迎消息')).toMatch(/^现在显示：.+ ，点酱$/)
  })

  it('欢迎消息清空：先不动，关掉时换成默认的', async () => {
    const s = await mountSettings({ settings: { greetingMessage: '你好' } })
    await s.enter('欢迎消息', '  ')
    expect(s.settings.greetingMessage).toBe('你好')
    await s.close()
    expect(s.saved().greetingMessage).toBe('Hello, User')
  })
})

describe('外观', () => {
  it('主题', async () => {
    const s = await mountSettings()
    await s.go('外观')
    const active = () => s.textOf(s.q('.theme-tile.active'))
    expect(active()).toBe('跟随系统')
    await s.press('主题', '深色')
    expect(active()).toBe('深色')
    expect(s.q('.theme-tile.active')!.getAttribute('aria-checked')).toBe('true')
    expect(s.saved().themeMode).toBe('dark')
  })

  it('强调色：名字写在标题下面，色块跟着深浅色', async () => {
    const s = await mountSettings()
    await s.go('外观')
    expect(s.descOf('强调色')).toBe('默认蓝')
    const color = () => s.all('.accent-swatch').map((el) => el.style.getPropertyValue('--swatch-color'))
    expect(color()).toEqual(['#0067c0', '#2a78a8', '#303236', '#00796b', '#b83a72', '#0067c0'])
    await s.press('主题', '深色')
    expect(color()).toEqual(['#4cc2ff', '#9ed8f5', '#e3e5e8', '#5fd3c4', '#f4a6c6', '#4cc2ff'])
    await s.press('强调色', '冰蓝')
    expect(s.saved().accent).toBe('ice')
    await s.press('强调色', '跟随背景')
    expect(s.saved().accent).toBe('auto')
    expect(s.descOf('强调色')).toBe('跟随背景')
  })

  it('打开动画：选了才有说明', async () => {
    const s = await mountSettings()
    await s.go('外观')
    expect(s.chosen('打开动画')).toBe('关')
    expect(s.descOf('打开动画')).toBe('')
    await s.choose('打开动画', '展开成页面')
    expect(s.saved().openAnimation).toBe('grow')
    expect(s.descOf('打开动画')).toContain('页面从点的地方展开')
  })
})

describe('未读数', () => {
  const BILI = 'B站'
  it('收着，展开有四个；开的时候要权限，关的时候还回去', async () => {
    const s = await mountSettings({ local: {} })
    await s.go('外观')
    expect(s.titles()).not.toContain(BILI)
    expect(s.textOf(s.q('.row-summary'))).toBe('关')
    s.q('.srow.is-expander')!.click()
    await s.wait()
    expect(s.titles().slice(-4)).toEqual(['B站', 'B站稍后再看总数', 'YouTube', 'GitHub'])
    await s.flip(BILI)
    expect(s.isOn(BILI)).toBe(true)
    expect(s.textOf(s.q('.row-summary'))).toBe('开了 1 个')
    await s.flip('B站稍后再看总数')
    // 两个开关用同一份权限：另一个还开着就不还
    await s.flip(BILI)
    expect(s.log.filter((l) => l.startsWith('还权限'))).toEqual([])
    await s.flip('B站稍后再看总数')
    expect(s.log.filter((l) => l.startsWith('还权限'))).toHaveLength(1)
    expect(s.log.filter((l) => l.startsWith('记下'))).toEqual([
      '记下 dotab-bili-notify=true',
      '记下 dotab-bili-toview=true',
      '记下 dotab-bili-notify=false',
      '记下 dotab-bili-toview=false',
    ])
  })

  it('没给权限就关回去，说一声', async () => {
    const s = await mountSettings({ local: {}, grant: false })
    await s.go('外观')
    s.q('.srow.is-expander')!.click()
    await s.wait()
    await s.flip('GitHub')
    expect(s.isOn('GitHub')).toBe(false)
    expect(s.log).toContain('提示 没有拿到访问 GitHub 的权限，没打开')
    expect(s.local).not.toHaveProperty('dotab-github-notify')
  })

  it('打开设置时按存着的开关和权限显示', async () => {
    const { SITES } = await import('../../model/siteUnread')
    const s = await mountSettings({ local: { 'dotab-youtube-notify': true, 'dotab-github-notify': true }, granted: SITES.youtube.origins })
    await s.go('外观')
    s.q('.srow.is-expander')!.click()
    await s.wait()
    expect(s.isOn('YouTube')).toBe(true)
    // 开关开着但权限没了：算关
    expect(s.isOn('GitHub')).toBe(false)
  })
})

describe('背景', () => {
  it('选哪种就出现哪种的项', async () => {
    const s = await mountSettings()
    await s.go('背景')
    const seen: Record<string, string[]> = { 默认: s.titles() }
    for (const label of ['纯色', '图片', '必应每日壁纸', 'Windows 聚焦', '默认']) {
      await s.choose('背景', label)
      expect(s.chosen('背景')).toBe(label)
      seen[label] = s.titles()
    }
    expect(seen).toMatchInlineSnapshot(`
      {
        "Windows 聚焦": [
          "背景",
          "右下角显示地点和出处",
          "只在收藏里轮换",
          "柔化背景图",
          "按图片明暗自动调整浓淡",
          "底色浓度",
          "模糊",
          "壁纸入场动画",
        ],
        "图片": [
          "背景",
          "分别设置浅色和深色背景图",
          "背景图",
          "柔化背景图",
          "按图片明暗自动调整浓淡",
          "底色浓度",
          "模糊",
          "壁纸入场动画",
        ],
        "必应每日壁纸": [
          "背景",
          "右下角显示地点和出处",
          "只在收藏里轮换",
          "柔化背景图",
          "按图片明暗自动调整浓淡",
          "底色浓度",
          "模糊",
          "壁纸入场动画",
        ],
        "纯色": [
          "背景",
          "浅色背景",
          "深色背景",
        ],
        "默认": [
          "背景",
        ],
      }
    `)
  })

  it('纯色：两个颜色各存各的', async () => {
    const s = await mountSettings()
    await s.go('背景')
    await s.choose('背景', '纯色')
    expect(s.saved().backgroundLight).toEqual({ type: 'color', value: '#f9fafb' })
    expect(s.saved().backgroundDark).toEqual({ type: 'color', value: '#202124' })
    await s.enter('深色背景', '#112233')
    expect(s.textOf(s.q('.color-hex', s.row('深色背景')))).toBe('#112233')
    expect(s.saved().backgroundDark).toEqual({ type: 'color', value: '#112233' })
    // 换走再换回来，刚才的颜色还在
    await s.choose('背景', '默认')
    expect(s.saved().backgroundDark).toEqual({ type: 'default', value: '' })
    await s.choose('背景', '纯色')
    expect(s.saved().backgroundDark).toEqual({ type: 'color', value: '#112233' })
  })

  it('图片：没选先用默认，一张两边用，也能分开', async () => {
    const s = await mountSettings()
    await s.go('背景')
    await s.choose('背景', '图片')
    expect(s.settings.backgroundLight).toEqual({ type: 'default', value: '' })
    expect(s.descOf('背景图')).toBe('还没选，先用默认背景')
    await s.upload('背景图', 'a.png')
    const a = { type: 'image', value: 'data:image/png;base64,a.png' }
    expect(s.saved()).toMatchObject({ backgroundLight: a, backgroundDark: a })
    expect(s.q('.row-thumb')!.getAttribute('src')).toBe(a.value)
    await s.flip('分别设置浅色和深色背景图')
    await s.upload('深色背景图', 'b.png')
    expect(s.saved()).toMatchObject({ backgroundLight: a, backgroundDark: { type: 'image', value: 'data:image/png;base64,b.png' } })
    await s.close()
    await s.open()
    await s.go('背景')
    expect(s.isOn('分别设置浅色和深色背景图')).toBe(true)
  })

  it('聚焦：给了权限才换，没给就用必应', async () => {
    const yes = await mountSettings({ grant: true })
    await yes.go('背景')
    await yes.choose('背景', 'Windows 聚焦')
    expect(yes.log.some((l) => l.startsWith('要权限'))).toBe(true)
    expect(yes.saved().backgroundLight).toEqual({ type: 'spotlight', value: '' })
    expect(yes.descOf('背景')).toContain('每次打开新标签页换一张')
    closeRig()
    const no = await mountSettings({ grant: false })
    await no.go('背景')
    await no.choose('背景', 'Windows 聚焦')
    expect(no.saved().backgroundLight).toEqual({ type: 'bing', value: '' })
    expect(no.log).toContain('提示 没有拿到访问 Windows 聚焦的权限，还用必应每日壁纸')
    expect(no.descOf('背景')).toContain('每天一张')
  })

  it('滑块：数字跟着走，双击回默认', async () => {
    const image = { type: 'image', value: 'data:image/png;base64,a' }
    const s = await mountSettings({ settings: { backgroundLight: image, backgroundDark: image } })
    await s.go('背景')
    const blur = () => s.input('模糊')
    expect([blur().min, blur().max, blur().step, blur().value]).toEqual(['0', '128', '1', '64'])
    expect(blur().style.getPropertyValue('--fill')).toBe('50%')
    await s.enter('模糊', '32')
    expect(s.textOf(s.q('.slider-value', s.row('模糊')))).toBe('32')
    expect(blur().style.getPropertyValue('--fill')).toBe('25%')
    expect(s.saved().overlayBlur).toBe(32)
    blur().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await s.wait()
    expect(s.saved().overlayBlur).toBe(64)
    await s.enter('底色浓度', '55')
    expect(s.textOf(s.q('.slider-value', s.row('底色浓度')))).toBe('55%')
    expect(s.saved().overlayStrength).toBe(55)
    await s.flip('柔化背景图')
    expect(s.titles()).not.toContain('模糊')
  })

  it('滑块：存着的是最大值时也显示得对', async () => {
    const image = { type: 'image', value: 'data:image/png;base64,a' }
    const s = await mountSettings({ settings: { backgroundLight: image, backgroundDark: image, overlayStrength: 150, overlayBlur: 128 } })
    await s.go('背景')
    expect([s.input('底色浓度').value, s.input('模糊').value]).toEqual(['150', '128'])
  })

  it('在线壁纸：预览、收藏、换一张', async () => {
    const spotlight = { type: 'spotlight', value: '' }
    const s = await mountSettings({
      settings: { backgroundLight: spotlight, backgroundDark: spotlight },
      stored: { 'dotab-wallpaper-favorites': [] },
      wallpaper: entry({ source: 'spotlight' }),
      grant: true,
    })
    await s.go('背景')
    expect(s.q('.bg-online-preview')!.getAttribute('src')).toBe('https://img.example/a.jpg')
    expect(s.textOf(s.q('.bg-online-title'))).toBe('晨雾')
    expect(s.textOf(s.q('.bg-online-copyright'))).toBe('黄山 · © 某人')
    expect(s.q('a.btn')!.getAttribute('href')).toBe('https://img.example/about')
    await s.press('背景', '换一张')
    expect(s.log.some((l) => l.endsWith('next'))).toBe(true)
    expect(s.descOf('只在收藏里轮换')).toContain('还没有收藏')
    await s.press('背景', '收藏这张壁纸')
    expect(s.q('.bg-online-fav')!.getAttribute('aria-pressed')).toBe('true')
    expect(s.descOf('只在收藏里轮换')).toContain('收藏了 1 张')
    expect(s.all('.fav-item')).toHaveLength(1)
    await s.press('只在收藏里轮换', '取消收藏')
    expect(s.all('.fav-item')).toHaveLength(0)
    expect(s.log).toContain('提示 已取消收藏')
    await s.toastAction()
    expect(s.all('.fav-item')).toHaveLength(1)
  })

  it('显示的和选的来源对不上时先写正在取图', async () => {
    const bing = { type: 'bing', value: '' }
    const s = await mountSettings({ settings: { backgroundLight: bing, backgroundDark: bing }, wallpaper: entry({ source: 'spotlight' }) })
    await s.go('背景')
    expect(s.textOf(s.q('.bg-online-preview'))).toBe('正在取图…')
  })
})

describe('搜索', () => {
  it('联想来源：关了联想就收起来', async () => {
    const s = await mountSettings()
    await s.go('搜索')
    expect(s.chosen('联想来源')).toMatch(/^跟随默认搜索引擎（.+）$/)
    await s.choose('联想来源', 'Google')
    expect(s.saved().suggest.source).toBe('google')
    await s.flip('搜索引擎联想')
    expect(s.titles()).not.toContain('联想来源')
  })

  it('记住的选择能清掉', async () => {
    const pick = (text: string) => ({ text, url: `https://${text}.com/`, title: '', hits: 1, last: 0 })
    const s = await mountSettings({ stored: { 'dotab-picks': [pick('a'), pick('b')] } })
    await s.go('搜索')
    await s.press('已经记住 2 条', '清除')
    expect(JSON.parse(localStorage.getItem('dotab-picks')!)).toEqual([])
    expect(s.log).toContain('提示 已清除记住的选择')
    expect(s.titles().some((t) => t.startsWith('已经记住'))).toBe(false)
  })
})

describe('数据', () => {
  it('不是扩展时同步用不了', async () => {
    const s = await mountSettings()
    await s.go('数据')
    expect(s.input('在电脑之间同步').disabled).toBe(true)
    expect(s.descOf('在电脑之间同步')).toContain('只有作为扩展安装后才能同步。')
  })

  it('同步：开、关、上次时间、出错', async () => {
    const s = await mountSettings({ sync: { enabled: true, lastAt: new Date('2026-12-26T03:30:00Z').getTime() } })
    await s.go('数据')
    expect(s.isOn('在电脑之间同步')).toBe(true)
    expect(s.descOf('在电脑之间同步')).toMatch(/上次同步：\d\d:30$/)
    await s.flip('在电脑之间同步')
    expect(s.log).toContain('后台 dotab-sync disable')
    await s.flip('在电脑之间同步')
    expect(s.log).toContain('后台 dotab-sync enable')
    closeRig()
    const bad = await mountSettings({ sync: { enabled: true, error: '太大了' } })
    await bad.go('数据')
    expect(bad.textOf(bad.q('.row-status.is-error'))).toBe('太大了')
  })

  it('导出再导入：设置和快捷方式都回来，能撤销', async () => {
    const s = await mountSettings({ settings: { greetingMessage: '导出前' } })
    await s.go('数据')
    await s.press('导出备份', '导出')
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.readAsText(s.downloads[0].blob)
    })
    expect(JSON.parse(text).app).toBe('dotab')
    await s.go('个人')
    await s.enter('欢迎消息', '导出后')
    await s.go('数据')
    File.prototype.text = async () => text
    await s.upload('从文件导入', 'backup.json')
    expect(s.ui.isSettingsModalOpen).toBe(false)
    expect(s.saved().greetingMessage).toBe('导出前')
    expect(s.log.at(-1)).toBe('提示 已导入备份，共 0 个快捷方式')
    await s.toastAction()
    expect(s.saved().greetingMessage).toBe('导出后')
  })

  it('导入的不是备份：说一声，设置不关', async () => {
    const s = await mountSettings()
    await s.go('数据')
    File.prototype.text = async () => '{}'
    await s.upload('从文件导入', 'x.json')
    expect(s.ui.isSettingsModalOpen).toBe(true)
    expect(s.log).toHaveLength(1)
  })
})

describe('保存', () => {
  it('攒 120 毫秒再存；关掉时马上存', async () => {
    const s = await mountSettings()
    await s.go('外观')
    const click = () => s.q<HTMLInputElement>('.switch-input', s.row('入场动画'))!.click()
    click()
    await s.wait(100)
    expect(s.settings.entranceAnimation).toBe(true)
    await s.wait(100)
    expect(s.settings.entranceAnimation).toBe(false)
    click()
    s.q('.pane-close')!.click()
    await s.wait(1)
    expect(s.settings.entranceAnimation).toBe(true)
  })

  it('页面切走时还没存的马上存', async () => {
    const s = await mountSettings()
    await s.go('外观')
    s.q<HTMLInputElement>('.switch-input', s.row('入场动画'))!.click()
    await s.wait(10)
    window.dispatchEvent(new Event('pagehide'))
    expect(s.settings.entranceAnimation).toBe(false)
  })

  it('关掉时说一声，能整个撤销；没改过就不说', async () => {
    const s = await mountSettings()
    await s.close()
    expect(s.log).toEqual([])
    await s.open()
    await s.go('外观')
    await s.press('主题', '深色')
    await s.flip('入场动画')
    await s.close()
    expect(s.log).toEqual(['提示 设置已更新'])
    await s.toastAction()
    expect(s.saved()).toMatchObject({ themeMode: 'system', entranceAnimation: true })
  })

  it('开着时别处改了设置：跟着换，再改别的也不会盖回去', async () => {
    const s = await mountSettings()
    await s.go('外观')
    s.settings.replaceAll({ ...s.settings.$state, themeMode: 'dark' })
    await s.wait()
    expect(s.textOf(s.q('.theme-tile.active'))).toBe('深色')
    await s.flip('入场动画')
    expect(s.saved()).toMatchObject({ themeMode: 'dark', entranceAnimation: false })
  })

  it('存不下：退回原样，说一声', async () => {
    const s = await mountSettings({ full: true })
    await s.go('外观')
    await s.press('主题', '深色')
    expect(s.settings.themeMode).toBe('system')
    expect(s.textOf(s.q('.theme-tile.active'))).toBe('跟随系统')
    expect(s.log.at(-1)).toContain('存储空间不够')
  })
})
