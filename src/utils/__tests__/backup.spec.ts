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

  it('rejects files that are not Dotab backups', () => {
    expect(parseBackup('not json').ok).toBe(false)
    expect(parseBackup('{"shortcuts":[]}').ok).toBe(false)
    expect(parseBackup('{"app":"dotab","version":1}').ok).toBe(false)
    expect(parseBackup('{"app":"dotab","version":9,"shortcuts":[]}').ok).toBe(false)
  })

  it('names the file by date', () => {
    expect(backupFileName(new Date(2026, 11, 3))).toBe('dotab-backup-2026-12-03.json')
  })
})
