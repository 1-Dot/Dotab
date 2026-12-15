import { onUnmounted } from 'vue'
import { READ_LATER_KEY, SETTINGS_KEY, SHORTCUTS_KEY } from '../data/storageKeys'
import { parseReadLater } from '../model/readLater'
import { parseSettings } from '../model/settings'
import { parseShortcuts } from '../model/shortcuts'
import { useReadLaterStore } from '../stores/readLater'
import { useSettingsStore } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { onExternalChange } from '../utils/storage'

// 别的新标签页（或后台同步）改了数据，这里跟着更新
export function useExternalData() {
  const shortcutsStore = useShortcutsStore()
  const settingsStore = useSettingsStore()
  const readLaterStore = useReadLaterStore()
  const stopSync = onExternalChange((key, value) => {
    if (key === SHORTCUTS_KEY) void shortcutsStore.replaceAll(parseShortcuts(value), false)
    if (key === SETTINGS_KEY) settingsStore.replaceAll(parseSettings(value))
    if (key === READ_LATER_KEY) void readLaterStore.replaceAll(parseReadLater(value), false)
  })
  onUnmounted(stopSync)
}
