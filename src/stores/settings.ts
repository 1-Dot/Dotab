import { defineStore } from 'pinia'
import { readJson, writeJson } from '../utils/storage'
import { DEFAULT_ACCENT, isAccentId } from '../data/accents'
import { useToastStore } from './toast'
import { isEngineId, type EngineId } from '../data/searchEngines'
import { SETTINGS_KEY } from '../data/storageKeys'

export interface BackgroundSetting {
  type: 'default' | 'color' | 'image'
  value: string
}

export type ThemeMode = 'system' | 'light' | 'dark'

// 实验选项：点快捷方式时的打开动画，默认关闭
export type OpenAnimation = 'off' | 'fade' | 'grow'
export const isOpenAnimation = (value: unknown): value is OpenAnimation =>
  value === 'off' || value === 'fade' || value === 'grow'

// 搜索框下面的推荐，每种来源都能单独关掉
export interface SuggestSettings {
  engine: boolean // 搜索引擎的联想词
  source: 'auto' | EngineId // 联想词从哪个引擎来；auto 跟着你的默认搜索引擎
  tabs: boolean // 已打开的标签页
  devices: boolean // 其他设备上开着的标签页（Chrome 同步来的）
  bookmarks: boolean // 收藏夹
  history: boolean // 浏览过的网页（不含搜索结果页）
  autofill: boolean // 像地址栏一样把常去的网址直接补进输入框
  learnPicks: boolean // 记住你打什么字时选了哪个网页，下次排第一
  stripTracking: boolean // 打开链接前去掉 utm_、fbclid 这类跟踪参数
}

export const defaultSuggest = (): SuggestSettings => ({
  engine: true,
  source: 'auto',
  tabs: true,
  devices: true,
  bookmarks: true,
  history: true,
  autofill: true,
  learnPicks: true,
  stripTracking: true,
})

export const parseSuggest = (raw: unknown): SuggestSettings => {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const base = defaultSuggest()
  const flag = (key: Exclude<keyof SuggestSettings, 'source'>) =>
    typeof value[key] === 'boolean' ? (value[key] as boolean) : base[key]
  return {
    engine: flag('engine'),
    source: value.source === 'auto' || isEngineId(value.source) ? value.source : 'auto',
    tabs: flag('tabs'),
    devices: flag('devices'),
    bookmarks: flag('bookmarks'),
    history: flag('history'),
    autofill: flag('autofill'),
    learnPicks: flag('learnPicks'),
    stripTracking: flag('stripTracking'),
  }
}

export interface SettingsState {
  greetingMessage: string
  avatarUrl: string
  backgroundLight: BackgroundSetting
  backgroundDark: BackgroundSetting
  themeMode: ThemeMode
  accent: string
  entranceAnimation: boolean
  openAnimation: OpenAnimation
  // 新标签页打开时光标进搜索框（实验，默认关闭）
  focusSearchOnOpen: boolean
  // 点快捷方式时，如果这个网站已经开着，就切到那个标签页（默认打开）
  switchToOpenTab: boolean
  suggest: SuggestSettings
}

const isThemeMode = (value: unknown): value is ThemeMode =>
  value === 'system' || value === 'light' || value === 'dark'

export const STORAGE_KEY = SETTINGS_KEY
export const DEFAULT_GREETING = 'Hello, User'
export const DEFAULT_AVATAR = '/images/avatar.png'

const defaultBackground = (): BackgroundSetting => ({ type: 'default', value: '' })

export const parseBackground = (raw: unknown): BackgroundSetting | undefined => {
  if (
    raw &&
    typeof raw === 'object' &&
    'type' in raw &&
    'value' in raw &&
    typeof (raw as BackgroundSetting).value === 'string'
  ) {
    const t = (raw as BackgroundSetting).type
    if (t === 'default' || t === 'color' || t === 'image') {
      return raw as BackgroundSetting
    }
  }
  return undefined
}

// 把存储里的内容整理成完整的设置，缺失或无效的字段用默认值
export const parseSettings = (raw: unknown): SettingsState => {
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<Record<keyof SettingsState, unknown>>) : {}
  return {
    greetingMessage:
      typeof parsed.greetingMessage === 'string' ? parsed.greetingMessage : DEFAULT_GREETING,
    avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl : DEFAULT_AVATAR,
    backgroundLight: parseBackground(parsed.backgroundLight) ?? defaultBackground(),
    backgroundDark: parseBackground(parsed.backgroundDark) ?? defaultBackground(),
    themeMode: isThemeMode(parsed.themeMode) ? parsed.themeMode : 'system',
    accent: isAccentId(parsed.accent) ? parsed.accent : DEFAULT_ACCENT,
    entranceAnimation: typeof parsed.entranceAnimation === 'boolean' ? parsed.entranceAnimation : true,
    openAnimation: isOpenAnimation(parsed.openAnimation) ? parsed.openAnimation : 'off',
    focusSearchOnOpen: parsed.focusSearchOnOpen === true,
    switchToOpenTab: parsed.switchToOpenTab !== false,
    suggest: parseSuggest(parsed.suggest),
  }
}

export const loadSettings = (): SettingsState => parseSettings(readJson(STORAGE_KEY))

const snapshot = (state: SettingsState): SettingsState => JSON.parse(JSON.stringify(state))

export const useSettingsStore = defineStore('settings', {
  state: (): SettingsState => loadSettings(),
  actions: {
    // 一次写入多个设置。存不下时恢复到修改前，提示用户，并返回 false
    async applySettings(patch: Partial<SettingsState>): Promise<boolean> {
      const previous = snapshot(this.$state)
      this.$patch(patch)
      const next = snapshot(this.$state)
      if (await writeJson(STORAGE_KEY, next)) return true
      // 等待期间没有新的修改才回滚，避免把后来的修改也撤掉
      if (JSON.stringify(this.$state) === JSON.stringify(next)) this.$patch(previous)
      useToastStore().show('存储空间不够，设置没能保存。背景或头像图片可能太大了，换一张小一点的再试。', {
        duration: 8000,
      })
      return false
    },
    // 整体替换，用于导入备份和其他标签页同步过来的数据
    replaceAll(next: SettingsState) {
      this.$patch(snapshot(next))
    },
    updateGreetingMessage(message: string) {
      return this.applySettings({ greetingMessage: message })
    },
    updateAvatarUrl(url: string) {
      return this.applySettings({ avatarUrl: url })
    },
    updateBackgroundLight(bg: BackgroundSetting) {
      return this.applySettings({ backgroundLight: bg })
    },
    updateBackgroundDark(bg: BackgroundSetting) {
      return this.applySettings({ backgroundDark: bg })
    },
    resetBackgroundLight() {
      return this.applySettings({ backgroundLight: defaultBackground() })
    },
    resetBackgroundDark() {
      return this.applySettings({ backgroundDark: defaultBackground() })
    },
  },
})
