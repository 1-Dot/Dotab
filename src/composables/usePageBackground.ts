import { computed, watchEffect } from 'vue'
import { isOnlineBackground, type BackgroundSetting } from '../model/settings'
import { useSettingsStore } from '../stores/settings'
import { askWallpaper, effectiveBackground, rememberScreen, watchWallpaper } from '../wallpaper/page'
import { backdropBroken } from '../wallpaper/backdrop'
import { imageUrl } from '../utils/imageStore'
import { useTheme } from './useTheme'
import { peekArmed } from './useWallpaperPeek'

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
    const bg = effectiveBackground(isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight)
    if (bg.type !== 'image') return applyBackground(bg)
    // 柔化层把整页盖住，底下的原图看不见，不让浏览器白白解码、画一遍；柔化层画不出来时才露出原图。
    // 在空白处按住看原图时也放上去
    if (settingsStore.backgroundOverlay && !backdropBroken.value && !peekArmed.value)
      return applyBackground({ type: 'default', value: '' })
    const url = imageUrl(bg.value)
    applyBackground(url ? { type: 'image', value: url } : { type: 'default', value: '' })
  })
}
