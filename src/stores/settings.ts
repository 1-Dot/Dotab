import { defineStore } from 'pinia'
import { readJson, writeJson } from '../utils/storage'
import { useToastStore } from './toast'
import { SETTINGS_KEY } from '../data/storageKeys'
import { hasHeavyImage, storeImages } from '../utils/imageStore'
import { defaultBackground, parseSettings, type BackgroundSetting, type SettingsState } from '../model/settings'

export * from '../model/settings'
export const STORAGE_KEY = SETTINGS_KEY

export const loadSettings = (): SettingsState => parseSettings(readJson(STORAGE_KEY))

const snapshot = (state: SettingsState): SettingsState => JSON.parse(JSON.stringify(state))

export const useSettingsStore = defineStore('settings', {
  state: (): SettingsState => loadSettings(),
  actions: {
    // 一次写入多个设置。存不下时恢复到修改前，提示用户，并返回 false
    async applySettings(change: Partial<SettingsState>): Promise<boolean> {
      // 导入备份这类直接带着大图内容的：先把图单独存好，设置里只写记号
      const patch = hasHeavyImage(change) ? await storeImages(change) : change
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
