import { parseSettings, type SettingsState } from '../stores/settings'
import { parseShortcuts, type Shortcut } from '../stores/shortcuts'

// 多设备同步要传的内容。chrome.storage.sync 总共只有 100KB 左右，单个键 8KB，
// 所以图片（上传的头像、背景图、上传的图标）都不同步，只留在这台电脑上。

export interface SyncPayload {
  v: 1
  settings: Partial<SettingsState>
  shortcuts: Shortcut[]
}

const isLocalImage = (value: string | undefined) => !!value && value.startsWith('data:')

export function buildPayload(settings: SettingsState, shortcuts: Shortcut[]): SyncPayload {
  const { avatarUrl, backgroundLight, backgroundDark, ...rest } = settings
  const synced: Partial<SettingsState> = { ...rest }
  if (!isLocalImage(avatarUrl)) synced.avatarUrl = avatarUrl
  if (!isLocalImage(backgroundLight.value)) synced.backgroundLight = backgroundLight
  if (!isLocalImage(backgroundDark.value)) synced.backgroundDark = backgroundDark
  return {
    v: 1,
    settings: synced,
    shortcuts: shortcuts.map(({ faviconFile: _file, customFavicon, ...item }) =>
      customFavicon && !isLocalImage(customFavicon) ? { ...item, customFavicon } : item,
    ),
  }
}

// 把别的电脑同步来的数据合进来：没同步的图片保留这台电脑自己的
export function mergePayload(
  remote: SyncPayload,
  localSettings: SettingsState,
  localShortcuts: Shortcut[],
): { settings: SettingsState; shortcuts: Shortcut[] } {
  const settings = parseSettings({
    ...localSettings,
    ...remote.settings,
    avatarUrl: remote.settings.avatarUrl ?? localSettings.avatarUrl,
    backgroundLight: remote.settings.backgroundLight ?? localSettings.backgroundLight,
    backgroundDark: remote.settings.backgroundDark ?? localSettings.backgroundDark,
  })

  const byId = new Map(localShortcuts.map((s) => [s.id, s]))
  const byUrl = new Map(localShortcuts.map((s) => [s.url, s]))
  const shortcuts = parseShortcuts(remote.shortcuts).map((item) => {
    if (item.customFavicon) return item
    const local = byId.get(item.id) ?? byUrl.get(item.url)
    return local && isLocalImage(local.customFavicon) ? { ...item, customFavicon: local.customFavicon } : item
  })
  return { settings, shortcuts }
}

export function parsePayload(raw: unknown): SyncPayload | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<SyncPayload>
  if (value.v !== 1 || !Array.isArray(value.shortcuts) || !value.settings || typeof value.settings !== 'object') {
    return null
  }
  return value as SyncPayload
}

// 按字符切块。chrome.storage.sync 单个键的上限按 JSON 后的字节算，中文一个字可能占 3 字节，所以块要留余量
export const CHUNK_SIZE = 2400

export function splitChunks(text: string, size = CHUNK_SIZE): string[] {
  const chunks: string[] = []
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size))
  return chunks.length ? chunks : ['']
}

export function hashText(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`
}
