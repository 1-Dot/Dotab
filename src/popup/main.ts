// 工具栏图标的小菜单（238）：网页的网站已经在 Micatab 里时，点图标打开这里
import '../styles/main.scss'
import './popup.scss'

import { createApp } from 'vue'
import ToolbarPopup from './ToolbarPopup.vue'
import { applyThemeHint } from '../composables/useTheme'
import { SETTINGS_KEY, LOCAL_KEYS, localGetJson } from '../data/storageKeys'
import { parseSettings } from '../model/settings'
import { accentVariables } from '../data/accents'

applyThemeHint()

// 深浅色和强调色跟新标签页一样（主题提示和“跟随背景”的颜色都在扩展自己的 localStorage 里）
const applyAccent = async () => {
  try {
    const stored = await chrome.storage.local.get([SETTINGS_KEY])
    const settings = parseSettings(stored[SETTINGS_KEY])
    const root = document.documentElement
    if (settings.themeMode === 'system') delete root.dataset.theme
    else root.dataset.theme = settings.themeMode
    const dark =
      settings.themeMode === 'dark' ||
      (settings.themeMode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    const auto = localGetJson<{ light: string; dark: string }>(LOCAL_KEYS.autoAccent)
    for (const [name, value] of Object.entries(accentVariables(settings.accent, dark, auto))) {
      root.style.setProperty(name, value)
    }
  } catch {
    // 读不到就用默认蓝
  }
}

void applyAccent()
createApp(ToolbarPopup).mount('#app')
