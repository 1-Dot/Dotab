import { describe, expect, it } from 'vitest'
import { defaultShortcutName, findSameUrl, shortcutUrlFromInput, shortcutUrlKey } from '../newShortcut'

describe('newShortcut', () => {
  it('treats trailing slash, host case and hash as the same', () => {
    expect(shortcutUrlKey('https://GitHub.com/')).toBe(shortcutUrlKey('https://github.com'))
    expect(shortcutUrlKey('https://a.com/x#top')).toBe(shortcutUrlKey('https://a.com/x'))
    expect(shortcutUrlKey('https://a.com/x')).not.toBe(shortcutUrlKey('https://a.com/y'))
  })

  it('finds duplicates, skipping the one being edited', () => {
    const list = [{ id: '1', url: 'https://github.com/' }]
    expect(findSameUrl(list, 'https://github.com')?.id).toBe('1')
    expect(findSameUrl(list, 'https://github.com', '1')).toBeNull()
  })

  it('reads typed addresses', () => {
    expect(shortcutUrlFromInput('github.com')).toBe('https://github.com')
    expect(shortcutUrlFromInput(' https://x.com/a ')).toBe('https://x.com/a')
    expect(shortcutUrlFromInput('mailto:a@b.com')).toBe('mailto:a@b.com')
    expect(shortcutUrlFromInput('hello world')).toBeNull()
    expect(shortcutUrlFromInput('javascript:alert(1)')).toBeNull()
  })

  it('names shortcuts', () => {
    expect(defaultShortcutName('https://www.zhihu.com/')).toBe('知乎')
  })
})
