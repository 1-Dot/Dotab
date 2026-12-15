import { watchEffect } from 'vue'
import type { BackgroundSetting } from '../model/settings'
import { useSettingsStore } from '../stores/settings'
import { useTheme } from './useTheme'

// 深浅色、强调色和自定义背景都画在 body 上
const applyBackground = (bg: BackgroundSetting) => {
  const body = document.body
  if (bg.type === 'color') {
    body.style.backgroundColor = bg.value
    body.style.backgroundImage = ''
  } else if (bg.type === 'image') {
    body.style.backgroundImage = `url(${bg.value})`
    body.style.backgroundSize = 'cover'
    body.style.backgroundPosition = 'center'
    body.style.backgroundRepeat = 'no-repeat'
    body.style.backgroundAttachment = 'fixed'
  } else {
    // default: 清除自定义背景，使用 CSS 变量
    body.style.backgroundColor = ''
    body.style.backgroundImage = ''
    body.style.backgroundSize = ''
    body.style.backgroundPosition = ''
    body.style.backgroundRepeat = ''
    body.style.backgroundAttachment = ''
  }
}

export function usePageBackground() {
  const settingsStore = useSettingsStore()
  const { isDark } = useTheme()
  watchEffect(() => {
    const bg = isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight
    applyBackground(bg)
  })
}
