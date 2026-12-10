import { defineStore } from 'pinia'
import { readJson, trySetItem } from '../utils/storage'
import { useToastStore } from './toast'

export interface BackgroundSetting {
  type: 'default' | 'color' | 'image'
  value: string
}

export interface SettingsState {
  greetingMessage: string
  avatarUrl: string
  backgroundLight: BackgroundSetting
  backgroundDark: BackgroundSetting
}

export const STORAGE_KEY = 'dotab-settings'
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

// 把 localStorage 里存的内容整理成完整的设置，缺失或无效的字段用默认值
export const parseSettings = (raw: unknown): SettingsState => {
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<Record<keyof SettingsState, unknown>>) : {}
  return {
    greetingMessage:
      typeof parsed.greetingMessage === 'string' ? parsed.greetingMessage : DEFAULT_GREETING,
    avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl : DEFAULT_AVATAR,
    backgroundLight: parseBackground(parsed.backgroundLight) ?? defaultBackground(),
    backgroundDark: parseBackground(parsed.backgroundDark) ?? defaultBackground(),
  }
}

export const loadSettings = (): SettingsState => parseSettings(readJson(STORAGE_KEY))

const snapshot = (state: SettingsState): SettingsState => JSON.parse(JSON.stringify(state))

export const useSettingsStore = defineStore('settings', {
  state: (): SettingsState => loadSettings(),
  actions: {
    // 一次写入多个设置。存不下时恢复到修改前，提示用户，并返回 false
    applySettings(patch: Partial<SettingsState>): boolean {
      const previous = snapshot(this.$state)
      this.$patch(patch)
      if (trySetItem(STORAGE_KEY, JSON.stringify(this.$state))) return true
      this.$patch(previous)
      useToastStore().show('存储空间不够，设置没能保存。背景或头像图片可能太大了，换一张小一点的再试。', {
        duration: 8000,
      })
      return false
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
