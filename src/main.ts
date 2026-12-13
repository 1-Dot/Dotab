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

applyThemeHint()

const app = createApp(App)

app.use(createPinia())

// 先把保存的数据读出来再显示页面。打开了“光标进搜索框”时，可能换到一个新的标签页，这一页就不显示了
initStorage([SETTINGS_KEY, SHORTCUTS_KEY, READ_LATER_KEY, PICKS_KEY])
  .then(() => takeFocusFromOmnibox(loadSettings().focusSearchOnOpen))
  .catch(() => false)
  .then((moved) => {
    if (!moved) app.mount('#app')
  })
