import { describe, expect, it } from 'vitest'
import { initialsOf } from '../initials'

describe('首字母', () => {
  it('汉字取拼音首字母，别的字原样，标点和空格跳过', () => {
    const words: [string, string][] = [
      ['搜索', 'ss'],
      ['稍后再看', 'shzk'],
      ['历史记录', 'lsjl'],
      ['换一张壁纸', 'hyzbz'],
      ['收藏这张壁纸', 'sczzbz'],
      ['关掉多余的 2 页', 'gddyd2y'],
      ['UP主小助手', 'upzxzs'],
      ['@我的', 'wd'],
      ['API 参考', 'apick'],
      ['1-Dot/Micatab', '1dotmicatab'],
      ['……', ''],
    ]
    for (const [text, initials] of words) expect(initialsOf(text), text).toBe(initials)
  })

  it('每个字母的头尾都分得清', () => {
    const samples = '啊奥八不擦错搭多鹅二发副嘎过哈或几均卡阔拉落妈木那诺哦偶趴普七群然若撒所他拖挖物西讯压运杂做'
    const letters = 'aabbccddeeffgghhjjkkllmmnnooppqqrrssttwwxxyyzz'
    expect(initialsOf(samples)).toBe(letters)
  })
})
