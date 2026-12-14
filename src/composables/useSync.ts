import { onUnmounted, ref, watch } from 'vue'
import { useSettingsStore, type SettingsState } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { useReadLaterStore } from '../stores/readLater'
import { useToastStore } from '../stores/toast'
import { onPageHide } from '../utils/pageHide'
import {
  buildPayload,
  hashText,
  mergePayload,
  parsePayload,
  splitChunks,
  type SyncPayload,
} from '../utils/syncPayload'

// 多设备同步：快捷方式和设置存一份到 chrome.storage.sync，登录同一个 Google 账号、
// 开着 Chrome 同步的电脑之间会自动传过去。开关只管这一台电脑。

interface SyncArea {
  get(keys: string[] | null): Promise<Record<string, unknown>>
  set(items: Record<string, unknown>): Promise<void>
  remove(keys: string[]): Promise<void>
}

interface StorageChange {
  newValue?: unknown
}

interface ChromeApi {
  storage?: {
    sync?: SyncArea
    onChanged?: {
      addListener(cb: (changes: Record<string, StorageChange>, area: string) => void): void
      removeListener(cb: (changes: Record<string, StorageChange>, area: string) => void): void
    }
  }
}

const META_KEY = 'dotab-sync-meta'
const CHUNK_PREFIX = 'dotab-sync-'
const ENABLED_KEY = 'dotab-sync-enabled'
const DEVICE_KEY = 'dotab-sync-device'
const PUSH_DELAY = 1500
// 这台电脑上还没推上去的改动是什么时候做的。存在 localStorage 里（同步写入），
// 页面在推上去之前就关掉了也记得住；下次打开时本地比云端新，就推本地的，不拿云端的旧数据盖掉
const PENDING_KEY = 'dotab-sync-pending'

interface Meta {
  chunks: number
  hash: string
  device: string
  updatedAt: number
}

const syncArea = (): SyncArea | null =>
  (globalThis as { chrome?: ChromeApi }).chrome?.storage?.sync ?? null

const readLocal = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const writeLocal = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // 忽略
  }
}

const deviceId = (() => {
  let id = readLocal(DEVICE_KEY)
  if (!id) {
    id = crypto.randomUUID()
    writeLocal(DEVICE_KEY, id)
  }
  return id
})()

const parseMeta = (raw: unknown): Meta | null => {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Partial<Meta>
  return typeof m.chunks === 'number' && typeof m.hash === 'string' && typeof m.updatedAt === 'number'
    ? { chunks: m.chunks, hash: m.hash, device: String(m.device ?? ''), updatedAt: m.updatedAt }
    : null
}

// 设置侧栏里读这些状态
export const syncAvailable = !!syncArea()
export const syncEnabled = ref(readLocal(ENABLED_KEY) === '1')
export const syncLastAt = ref<number | null>(null)
export const syncError = ref('')
// 设置侧栏通过它调用 App 里那一份同步
export const syncControls: { enable?: () => Promise<void>; disable?: () => void } = {}

async function readRemote(area: SyncArea): Promise<{ meta: Meta; payload: SyncPayload } | null> {
  const all = await area.get(null)
  const meta = parseMeta(all[META_KEY])
  if (!meta) return null
  let text = ''
  for (let i = 0; i < meta.chunks; i++) {
    const part = all[CHUNK_PREFIX + i]
    if (typeof part !== 'string') return null // 还没传完，等下一次变化
    text += part
  }
  if (hashText(text) !== meta.hash) return null
  try {
    const payload = parsePayload(JSON.parse(text))
    return payload ? { meta, payload } : null
  } catch {
    return null
  }
}

export function useSync() {
  const settingsStore = useSettingsStore()
  const shortcutsStore = useShortcutsStore()
  const readLaterStore = useReadLaterStore()
  const toastStore = useToastStore()

  let knownHash = '' // 最后一次推上去或拉下来的内容，相同就不再推
  let applying = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let quotaWarned = false

  const currentText = () =>
    JSON.stringify(
      buildPayload(settingsStore.$state as SettingsState, shortcutsStore.shortcuts, readLaterStore.items),
    )

  const markPending = () => writeLocal(PENDING_KEY, String(Date.now()))
  const pendingAt = () => Number(readLocal(PENDING_KEY)) || 0
  // 推上去的内容已经包含了 since 之前的所有改动
  const clearPending = (since: number) => {
    if (pendingAt() <= since) writeLocal(PENDING_KEY, null)
  }

  // urgent：页面正在关掉，跳过先读云端的那一步，第一个调用就是写入
  const push = async (urgent = false) => {
    const area = syncArea()
    if (!area || !syncEnabled.value) return
    const startedAt = Date.now()
    const text = currentText()
    const hash = hashText(text)
    if (hash === knownHash) {
      clearPending(startedAt)
      return
    }
    const chunks = splitChunks(text)
    const items: Record<string, unknown> = {}
    chunks.forEach((chunk, i) => (items[CHUNK_PREFIX + i] = chunk))
    const meta: Meta = { chunks: chunks.length, hash, device: deviceId, updatedAt: startedAt }
    try {
      const old = urgent ? null : parseMeta((await area.get([META_KEY]))[META_KEY])
      // 同一台电脑别的标签页已经推过同样的内容
      if (old?.hash === hash) {
        knownHash = hash
        syncLastAt.value = old.updatedAt
        clearPending(startedAt)
        return
      }
      // 内容和 meta 一次写进去，别的电脑看到新 meta 时内容已经齐了
      await area.set({ ...items, [META_KEY]: meta })
      knownHash = hash
      clearPending(startedAt)
      // 内容变短了，清掉多出来的旧块
      if (old && old.chunks > chunks.length) {
        const extra = Array.from({ length: old.chunks - chunks.length }, (_, i) => CHUNK_PREFIX + (chunks.length + i))
        await area.remove(extra)
      }
      syncLastAt.value = meta.updatedAt
      syncError.value = ''
      quotaWarned = false
    } catch (error) {
      const message = String((error as Error)?.message ?? error)
      console.error('Sync failed', error)
      if (/quota/i.test(message)) {
        syncError.value = '同步空间不够了，快捷方式太多或网址太长'
        if (!quotaWarned) {
          quotaWarned = true
          toastStore.show('同步空间不够，这次的改动只存在这台电脑上', { duration: 8000 })
        }
      } else if (/MAX_WRITE_OPERATIONS/i.test(message)) {
        // 写得太频繁，过一会儿再试
        syncError.value = '改动太频繁，稍后再同步'
        clearTimeout(timer)
        timer = setTimeout(() => void push(), 60_000)
      } else {
        syncError.value = '同步失败，稍后会再试'
      }
    }
  }

  const schedulePush = () => {
    if (!syncEnabled.value || applying) return
    markPending()
    clearTimeout(timer)
    timer = setTimeout(() => void push(), PUSH_DELAY)
  }

  // 页面关掉或切走时，等着推的改动马上推
  // （第一次和云端对过之前不推，免得把云端更新的内容盖掉）
  let ready = false
  const stopFlush = onPageHide(() => {
    if (!syncEnabled.value || !ready || applying) return
    clearTimeout(timer)
    timer = undefined
    // 刚放进 store 的改动，监听还没来得及记下，这里先记一笔；内容没变时 push 会马上清掉
    markPending()
    void push(true)
  }, 'sync')

  const apply = async (payload: SyncPayload, hash: string) => {
    const merged = mergePayload(
      payload,
      settingsStore.$state as SettingsState,
      shortcutsStore.shortcuts,
      readLaterStore.items,
    )
    applying = true
    knownHash = hash
    try {
      await settingsStore.applySettings(merged.settings)
      await shortcutsStore.replaceAll(merged.shortcuts)
      await readLaterStore.replaceAll(merged.readLater)
    } finally {
      applying = false
    }
  }

  const pull = async (): Promise<boolean> => {
    const area = syncArea()
    if (!area) return false
    const remote = await readRemote(area)
    if (!remote) return false
    syncLastAt.value = remote.meta.updatedAt
    if (remote.meta.hash === knownHash) return true
    if (remote.meta.hash === hashText(currentText())) {
      knownHash = remote.meta.hash
      clearPending(Date.now())
      return true
    }
    // 这台电脑有比云端更新、还没推上去的改动（比如上次没等推完就关了页面）：推本地的
    const pending = pendingAt()
    if (pending && pending > remote.meta.updatedAt) {
      await push()
      return true
    }
    await apply(remote.payload, remote.meta.hash)
    writeLocal(PENDING_KEY, null)
    return true
  }

  // 打开同步：云端已有数据就用云端的（可以撤销），没有就把这台电脑的传上去
  const enable = async () => {
    syncEnabled.value = true
    writeLocal(ENABLED_KEY, '1')
    const area = syncArea()
    if (!area) return
    const previousSettings = JSON.parse(JSON.stringify(settingsStore.$state)) as SettingsState
    const previousShortcuts = shortcutsStore.shortcuts.slice()
    const previousReadLater = readLaterStore.items.slice()
    const remote = await readRemote(area).catch(() => null)
    if (remote && remote.meta.hash !== hashText(currentText())) {
      await apply(remote.payload, remote.meta.hash)
      syncLastAt.value = remote.meta.updatedAt
      toastStore.show('已换成其他电脑同步来的快捷方式和设置', {
        actionLabel: '撤销',
        duration: 10000,
        action: () => {
          // 撤销后把这台电脑原来的内容推上去
          void settingsStore.applySettings(previousSettings)
          void shortcutsStore.replaceAll(previousShortcuts)
          void readLaterStore.replaceAll(previousReadLater)
        },
      })
      return
    }
    await push()
  }

  const disable = () => {
    syncEnabled.value = false
    writeLocal(ENABLED_KEY, null)
    writeLocal(PENDING_KEY, null)
    clearTimeout(timer)
  }

  // 本地有改动就（稍后）推上去
  const stopSettings = watch(() => settingsStore.$state, schedulePush, { deep: true })
  const stopShortcuts = watch(() => shortcutsStore.shortcuts, schedulePush, { deep: true })
  const stopReadLater = watch(() => readLaterStore.items, schedulePush, { deep: true })

  const onChanged = (changes: Record<string, StorageChange>, area: string) => {
    if (area !== 'sync' || !syncEnabled.value || !(META_KEY in changes)) return
    const meta = parseMeta(changes[META_KEY].newValue)
    if (!meta || meta.device === deviceId) return
    void pull()
  }
  const api = (globalThis as { chrome?: ChromeApi }).chrome?.storage?.onChanged
  api?.addListener(onChanged)

  if (syncEnabled.value) {
    void pull()
      .then((found) => (found ? undefined : push()))
      .catch(() => undefined)
      .finally(() => (ready = true))
  } else {
    ready = true
  }

  onUnmounted(() => {
    api?.removeListener(onChanged)
    stopSettings()
    stopShortcuts()
    stopReadLater()
    stopFlush()
    clearTimeout(timer)
  })

  syncControls.enable = enable
  syncControls.disable = disable
  return { enable, disable }
}
