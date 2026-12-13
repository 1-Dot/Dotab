import './styles/main.scss'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { initStorage } from './utils/storage'
import { STORAGE_KEY as SETTINGS_KEY } from './stores/settings'
import { STORAGE_KEY as SHORTCUTS_KEY } from './stores/shortcuts'
import { STORAGE_KEY as READ_LATER_KEY } from './stores/readLater'
import { applyThemeHint } from './composables/useTheme'

applyThemeHint()

const app = createApp(App)

app.use(createPinia())

// 先把保存的数据读出来再显示页面
initStorage([SETTINGS_KEY, SHORTCUTS_KEY, READ_LATER_KEY]).finally(() => app.mount('#app'))
