import { onUnmounted, ref } from 'vue'
import { useSettingsStore, type SettingsState } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { useReadLaterStore } from '../stores/readLater'
import { useToastStore } from '../stores/toast'
import { LOCAL_KEYS, SYNC_STATE_KEY, localGet, localSet } from '../data/storageKeys'
import { parseState, type EnableResult, type SyncRequest } from '../sync/state'

// 多设备同步的新标签页这一侧：同步本身在扩展的后台脚本里跑（见 sync/engine.ts），
// 这里只显示状态、转达开关，打开同步换成云端内容时给一个撤销。

const runtime = () => globalThis.chrome?.runtime
const storage = () => globalThis.chrome?.storage

// 设置侧栏里读这些状态
export const syncAvailable = !!storage()?.sync && !!runtime()?.id
export const syncEnabled = ref(false)
export const syncLastAt = ref<number | null>(null)
export const syncError = ref('')
// 设置侧栏通过它调用开关
export const syncControls: { enable?: () => Promise<void>; disable?: () => Promise<void> } = {}

// 发给后台脚本，后台没回应时返回 null
const send = async <T>(request: SyncRequest): Promise<{ result?: T } | null> => {
  try {
    const response = (await runtime()?.sendMessage(request)) as { ok: boolean; result?: T } | undefined
    if (response?.ok) return { result: response.result }
  } catch {
    // 后台脚本没起来
  }
  syncError.value = '同步失败，稍后会再试'
  return null
}

const showState = (raw: unknown) => {
  const state = parseState(raw)
  syncEnabled.value = state?.enabled ?? false
  syncLastAt.value = state?.lastAt ?? null
  syncError.value = state?.error ?? ''
}

// 旧版本把开关存在新标签页的 localStorage 里：交给后台脚本，搬完删掉
const migrateOldSwitch = async () => {
  const enabled = localGet(LOCAL_KEYS.syncEnabled) === '1'
  const device = localGet(LOCAL_KEYS.syncDevice)
  const pendingAt = Number(localGet(LOCAL_KEYS.syncPending)) || 0
  if (!enabled && !device) return
  // 没交接成功就留着，下次打开再试
  if (enabled && (await send({ type: 'dotab-sync', action: 'migrate', enabled, device, pendingAt })) === null) return
  localSet(LOCAL_KEYS.syncEnabled, null)
  localSet(LOCAL_KEYS.syncDevice, null)
  localSet(LOCAL_KEYS.syncPending, null)
}

export function useSync() {
  const settingsStore = useSettingsStore()
  const shortcutsStore = useShortcutsStore()
  const readLaterStore = useReadLaterStore()
  const toastStore = useToastStore()
  const area = storage()
  if (!syncAvailable || !area) return

  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, name: string) => {
    if (name === 'local' && SYNC_STATE_KEY in changes) showState(changes[SYNC_STATE_KEY].newValue)
  }
  area.onChanged.addListener(onChanged)
  onUnmounted(() => area.onChanged.removeListener(onChanged))

  void area.local.get(SYNC_STATE_KEY).then((stored) => {
    const raw = stored[SYNC_STATE_KEY]
    showState(raw)
    void migrateOldSwitch()
  })

  const enable = async () => {
    syncEnabled.value = true
    const previousSettings = JSON.parse(JSON.stringify(settingsStore.$state)) as SettingsState
    const previousShortcuts = shortcutsStore.shortcuts.slice()
    const previousReadLater = readLaterStore.items.slice()
    const response = await send<EnableResult>({ type: 'dotab-sync', action: 'enable' })
    if (!response?.result?.replaced) return
    toastStore.show('已换成其他电脑同步来的快捷方式和设置', {
      actionLabel: '撤销',
      duration: 10000,
      // 撤销后这台电脑原来的内容写回本地，后台会把它推上去
      action: () => {
        void settingsStore.applySettings(previousSettings)
        void shortcutsStore.replaceAll(previousShortcuts)
        void readLaterStore.replaceAll(previousReadLater)
      },
    })
  }

  const disable = async () => {
    syncEnabled.value = false
    await send({ type: 'dotab-sync', action: 'disable' })
  }

  syncControls.enable = enable
  syncControls.disable = disable
}
