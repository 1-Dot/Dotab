import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as keys from '../storageKeys'
import { IMAGE_PREFIX } from '../../model/imageRef'
import { WALLPAPER_CACHE, cacheUrl } from '../../model/wallpaper'
import { BACKDROP_CACHE } from '../../wallpaper/backdropStore'

// 0.6.80 从 Dotab 改名 Micatab，只换看得见的名字。下面这些是已经存在用户电脑和云端里的名字，
// 照 0.6.79 的样子写死：哪天有人顺手把 dotab 换掉，这里会失败
describe('改名以后，存着数据的名字不变', () => {
  it('chrome.storage 和 localStorage 的键', () => {
    expect(keys).toMatchObject({
      SHORTCUTS_KEY: 'dotab-shortcuts',
      SETTINGS_KEY: 'dotab-settings',
      READ_LATER_KEY: 'dotab-read-later',
      READ_LATER_DROPPED_KEY: 'dotab-read-later-dropped',
      PICKS_KEY: 'dotab-picks',
      SEARCH_ENGINE_KEY: 'dotab-search-engine',
      BILI_NOTIFY_KEY: 'dotab-bili-notify',
      BILI_TOVIEW_KEY: 'dotab-bili-toview',
      YOUTUBE_NOTIFY_KEY: 'dotab-youtube-notify',
      GITHUB_NOTIFY_KEY: 'dotab-github-notify',
      WALLPAPER_KEY: 'dotab-wallpaper',
      WALLPAPER_STATE_KEY: 'dotab-wallpaper-state',
      WALLPAPER_RECENT_KEY: 'dotab-wallpaper-recent',
      WALLPAPER_FAVORITES_KEY: 'dotab-wallpaper-favorites',
      SYNC_STATE_KEY: 'dotab-sync-state',
      LOCAL_KEYS: { themeHint: 'dotab-theme-mode', siteSuggestDeclined: 'dotab-site-suggest-declined' },
    })
  })

  it('同步：还没更新的那台电脑也在读写这几个', () => {
    expect(keys.SYNC_META_KEY).toBe('dotab-sync-meta')
    expect(keys.SYNC_CHUNK_PREFIX).toBe('dotab-sync-')
  })

  it('图片和壁纸', () => {
    expect(IMAGE_PREFIX).toBe('dotab-image:')
    expect(WALLPAPER_CACHE).toBe('dotab-wallpaper')
    expect(cacheUrl('a')).toBe('https://dotab.invalid/wallpaper/a')
    expect(BACKDROP_CACHE).toBe('dotab-backdrop')
  })

  it('扩展 ID：变了的话 Chrome 会当成另一个扩展，数据从零开始', () => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/manifest.json'), 'utf8'))
    const hash = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)
    const id = [...hash].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('')
    expect(id).toBe('ooooooooonggkepdpffjleplghdepdfd')
    expect(manifest.name).toBe('Micatab')
  })
})
