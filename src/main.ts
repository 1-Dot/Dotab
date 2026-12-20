import './styles/main.scss'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { initStorage } from './utils/storage'
import { STORAGE_KEY as SETTINGS_KEY, loadSettings } from './stores/settings'
import { STORAGE_KEY as SHORTCUTS_KEY } from './stores/shortcuts'
import { STORAGE_KEY as READ_LATER_KEY } from './stores/readLater'
import { PICKS_KEY } from './utils/suggest/picks'
import { applyThemeHint } from './composables/useTheme'
import { takeFocusFromOmnibox } from './utils/focusTakeover'
import { WALLPAPER_FAVORITES_KEY, WALLPAPER_KEY } from './data/storageKeys'
import { loadWallpaper } from './wallpaper/page'
import { isOnlineBackground } from './model/settings'
import { showReturnCover, takeReturnRecord } from './utils/openReturn'

applyThemeHint()

// 从快捷方式打开的网站后退回来：先铺上打开动画最后一帧，页面排好后再收回到图标
if (takeReturnRecord()) showReturnCover()

const app = createApp(App)

app.use(createPinia())

// 先把保存的数据读出来再显示页面。打开了“光标进搜索框”时，可能换到一个新的标签页，这一页就不显示了
// 在线壁纸：先从缓存把图拿出来，页面第一帧就画上
initStorage([SETTINGS_KEY, SHORTCUTS_KEY, READ_LATER_KEY, PICKS_KEY, WALLPAPER_KEY, WALLPAPER_FAVORITES_KEY])
  .then(async () => {
    const settings = loadSettings()
    const online = isOnlineBackground(settings.backgroundLight) || isOnlineBackground(settings.backgroundDark)
    const [moved] = await Promise.all([
      takeFocusFromOmnibox(settings.focusSearchOnOpen),
      loadWallpaper(online).catch(() => undefined),
    ])
    return moved
  })
  .catch(() => false)
  .then((moved) => {
    if (!moved) app.mount('#app')
  })
