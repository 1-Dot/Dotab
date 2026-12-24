import { describe, expect, it } from 'vitest'
import { backupFileName, createBackup, parseBackup } from '../backup'
import { parseSettings } from '../../stores/settings'

describe('backup files', () => {
  const settings = parseSettings({ greetingMessage: 'Hi', themeMode: 'dark', accent: 'teal' })
  const shortcuts = [
    { id: 'a', name: 'A', url: 'https://a.com', customFavicon: 'data:image/png;base64,AA', search: 'https://a.com/?s={query}' },
    { id: 'b', name: 'B', url: 'https://github.com', search: '' },
  ]

  it('round-trips settings and shortcuts', () => {
    const parsed = parseBackup(JSON.stringify(createBackup(settings, shortcuts)))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.settings).toEqual(settings)
    expect(parsed.shortcuts).toEqual(shortcuts)
  })

  it('fills in settings that older backups did not have', () => {
    const parsed = parseBackup(JSON.stringify({ app: 'dotab', version: 1, settings: { greetingMessage: 'Yo' }, shortcuts: [] }))
    expect(parsed.ok && parsed.settings.accent).toBe('default')
    expect(parsed.ok && parsed.settings.themeMode).toBe('system')
  })

  it('rejects files that are not our backups', () => {
    expect(parseBackup('not json').ok).toBe(false)
    expect(parseBackup('{"shortcuts":[]}').ok).toBe(false)
    expect(parseBackup('{"app":"dotab","version":1}').ok).toBe(false)
    expect(parseBackup('{"app":"dotab","version":9,"shortcuts":[]}').ok).toBe(false)
  })

  // 改名 Micatab 之前（0.6.79）导出的文件，照当时的样子写死
  it('imports a backup exported while the extension was still called Dotab', () => {
    const parsed = parseBackup(
      JSON.stringify({
        app: 'dotab',
        version: 1,
        exportedAt: '2026-12-24T18:58:46.000Z',
        settings: { greetingMessage: '晚上好', themeMode: 'dark', accent: 'teal' },
        shortcuts: [{ id: 'a', name: 'GitHub', url: 'https://github.com', subLinks: [{ name: '通知', url: 'https://github.com/notifications' }] }],
        readLater: [{ id: 'r', url: 'https://a.com/post', title: '一篇文章', addedAt: 1 }],
      }),
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.settings).toMatchObject({ greetingMessage: '晚上好', themeMode: 'dark', accent: 'teal' })
    expect(parsed.shortcuts).toMatchObject([{ name: 'GitHub', subLinks: [{ name: '通知' }] }])
    expect(parsed.readLater).toHaveLength(1)
  })

  // 新导出的给还没更新的那台电脑用，也要认得
  it('keeps the marker older versions look for', () => {
    expect(createBackup(settings, shortcuts)).toMatchObject({ app: 'dotab', version: 1 })
  })

  it('names the file by date', () => {
    expect(backupFileName(new Date(2026, 11, 3))).toBe('micatab-backup-2026-12-03.json')
  })
})
