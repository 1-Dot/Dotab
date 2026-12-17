import { computed, watchEffect } from 'vue'
import { isOnlineBackground, type BackgroundSetting } from '../model/settings'
import { useSettingsStore } from '../stores/settings'
import { askWallpaper, effectiveBackground, rememberScreen, watchWallpaper } from '../wallpaper/page'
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
  const online = computed(
    () => isOnlineBackground(settingsStore.backgroundLight) || isOnlineBackground(settingsStore.backgroundDark),
  )
  watchWallpaper(() => online.value)
  if (online.value) {
    rememberScreen()
    // 必应看看今天的图换了没有；聚焦给下一个新标签页准备一张新的
    askWallpaper('opened')
  }
  watchEffect(() => {
    const bg = isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight
    applyBackground(effectiveBackground(bg))
  })
}
