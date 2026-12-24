import { parseSettings, type SettingsState } from '../stores/settings'
import { parseShortcuts, type Shortcut } from '../stores/shortcuts'
import { parseReadLater, type ReadLaterItem } from '../stores/readLater'

// 备份文件：一个 JSON，包含全部设置和快捷方式（包括自定义图标、头像和背景图）
// app 是认备份用的记号，改名 Micatab 以后还是 dotab：以前导出的照样能导入，新导出的旧版本也认得
export interface BackupFile {
  app: 'dotab'
  version: 1
  exportedAt: string
  settings: SettingsState
  shortcuts: Shortcut[]
  readLater?: ReadLaterItem[]
}

export function createBackup(
  settings: SettingsState,
  shortcuts: readonly Shortcut[],
  readLater: readonly ReadLaterItem[] = [],
): BackupFile {
  return {
    app: 'dotab',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: JSON.parse(JSON.stringify(settings)),
    shortcuts: shortcuts.map(({ faviconFile: _file, ...rest }) => ({ ...rest })),
    readLater: readLater.map((item) => ({ ...item })),
  }
}

// readLater 为 null：备份来自没有稍后读的旧版本，导入时不动稍后读
export type ParsedBackup =
  | { ok: true; settings: SettingsState; shortcuts: Shortcut[]; readLater: ReadLaterItem[] | null }
  | { ok: false; error: string }

export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: '这个文件不是 Micatab 的备份。' }
  }
  if (!raw || typeof raw !== 'object' || (raw as { app?: unknown }).app !== 'dotab') {
    return { ok: false, error: '这个文件不是 Micatab 的备份。' }
  }
  const data = raw as { version?: unknown; settings?: unknown; shortcuts?: unknown; readLater?: unknown }
  if (typeof data.version === 'number' && data.version > 1) {
    return { ok: false, error: '这个备份来自更新的 Micatab 版本，先更新再导入。' }
  }
  if (!Array.isArray(data.shortcuts)) {
    return { ok: false, error: '备份里没有快捷方式数据，文件可能不完整。' }
  }
  return {
    ok: true,
    settings: parseSettings(data.settings),
    shortcuts: parseShortcuts(data.shortcuts),
    readLater: Array.isArray(data.readLater) ? parseReadLater(data.readLater) : null,
  }
}

export function backupFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `micatab-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`
}
