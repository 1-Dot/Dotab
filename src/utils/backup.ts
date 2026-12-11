import { parseSettings, type SettingsState } from '../stores/settings'
import { parseShortcuts, type Shortcut } from '../stores/shortcuts'

// 备份文件：一个 JSON，包含全部设置和快捷方式（包括自定义图标、头像和背景图）
export interface BackupFile {
  app: 'dotab'
  version: 1
  exportedAt: string
  settings: SettingsState
  shortcuts: Shortcut[]
}

export function createBackup(settings: SettingsState, shortcuts: readonly Shortcut[]): BackupFile {
  return {
    app: 'dotab',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: JSON.parse(JSON.stringify(settings)),
    shortcuts: shortcuts.map(({ faviconFile: _file, ...rest }) => ({ ...rest })),
  }
}

export type ParsedBackup = { ok: true; settings: SettingsState; shortcuts: Shortcut[] } | { ok: false; error: string }

export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: '这个文件不是 Dotab 的备份。' }
  }
  if (!raw || typeof raw !== 'object' || (raw as { app?: unknown }).app !== 'dotab') {
    return { ok: false, error: '这个文件不是 Dotab 的备份。' }
  }
  const data = raw as { version?: unknown; settings?: unknown; shortcuts?: unknown }
  if (typeof data.version === 'number' && data.version > 1) {
    return { ok: false, error: '这个备份来自更新的 Dotab 版本，先更新再导入。' }
  }
  if (!Array.isArray(data.shortcuts)) {
    return { ok: false, error: '备份里没有快捷方式数据，文件可能不完整。' }
  }
  return { ok: true, settings: parseSettings(data.settings), shortcuts: parseShortcuts(data.shortcuts) }
}

export function backupFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `dotab-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`
}
