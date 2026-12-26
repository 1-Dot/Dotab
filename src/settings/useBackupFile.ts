import { useReadLaterStore } from '../stores/readLater'
import { useSettingsStore, type SettingsState } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { backupFileName, createBackup, parseBackup, type BackupFile } from '../utils/backup'
import { inlineImages } from '../utils/imageStore'

const download = (backup: BackupFile) => {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName()
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// save：先把还没存的改动存下；close：导入前关掉设置，不另外提示“设置已更新”
export function useBackupFile(pane: { save: () => Promise<void>; close: () => Promise<void> }) {
  const settingsStore = useSettingsStore()
  const shortcutsStore = useShortcutsStore()
  const readLaterStore = useReadLaterStore()
  const toastStore = useToastStore()

  const exportFile = async () => {
    await pane.save()
    download(createBackup(await inlineImages(settingsStore.$state), shortcutsStore.shortcuts, readLaterStore.items))
  }

  const importFile = async (file: File) => {
    const parsed = parseBackup(await file.text())
    if (!parsed.ok) {
      toastStore.show(parsed.error)
      return
    }
    await pane.close()
    const previousSettings: SettingsState = JSON.parse(JSON.stringify(settingsStore.$state))
    const previousShortcuts = shortcutsStore.shortcuts.slice()
    const previousReadLater = readLaterStore.items.slice()
    const ok =
      (await settingsStore.applySettings(parsed.settings)) && (await shortcutsStore.replaceAll(parsed.shortcuts))
    if (!ok) return
    if (parsed.readLater) await readLaterStore.replaceAll(parsed.readLater)
    toastStore.show(`已导入备份，共 ${parsed.shortcuts.length} 个快捷方式`, {
      actionLabel: '撤销',
      duration: 8000,
      action: () => {
        void settingsStore.applySettings(previousSettings)
        void shortcutsStore.replaceAll(previousShortcuts)
        if (parsed.readLater) void readLaterStore.replaceAll(previousReadLater)
      },
    })
  }

  return { exportFile: () => void exportFile(), importFile: (file: File) => void importFile(file) }
}
