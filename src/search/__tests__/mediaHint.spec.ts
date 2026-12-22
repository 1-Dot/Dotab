import { describe, expect, it } from 'vitest'
import { detectMedia } from '../mediaHint'
import { detectSmart, type SmartContext } from '../smartHint'
import { findDirectJump } from '../../utils/directJump'
import { resolveInput } from '../../utils/url'

describe('detectMedia', () => {
  it('拍速和时间码', () => {
    expect(detectMedia('172bpm')).toMatchObject({ kind: 'media', curve: null })
    expect(detectMedia('01:23+0:45')?.items[0].text).toBe('02:08')
  })

  it('曲线：和输入相同的写法不列', () => {
    expect(detectMedia('cubic-bezier(0.2, 0, 0, 1)')?.curve).toEqual([0.2, 0, 0, 1])
    const names = (text: string) => detectMedia(text)?.items.map((item) => item.display)
    expect(names('cubic-bezier(0.2, 0, 0, 1)')).toEqual(['Compose', 'Remotion'])
    expect(names('CubicBezierEasing(0.2f, 0f, 0f, 1f)')).toEqual(['Remotion', 'CSS'])
    expect(names('Easing.bezier(0.2, 0, 0, 1)')).toEqual(['Compose', 'CSS'])
    expect(detectMedia('cubic-bezier(0.2, 0, 0, 1)')?.items[0].text).toBe('CubicBezierEasing(0.2f, 0f, 0f, 1f)')
  })

  it('普通搜索不管', () => {
    for (const text of ['', '猫', 'tokyo', '16:9', '1+1', '#ff0000', '5 ft', '1734567890']) expect(detectMedia(text), text).toBeNull()
  })
})

describe('和原有的识别不打架', () => {
  const ctx = (query: string): SmartContext => ({
    query,
    pasted: true,
    rates: null,
    ratesFailed: false,
    now: new Date('2026-12-22T00:00:00Z'),
    pastedLink: null,
    yieldToSuggest: () => false,
    charName: () => ({ name: null, pending: false }),
  })

  it('粘贴、打字都走新的提示，不会当成网址或编号', () => {
    for (const text of ['172bpm', 'bpm 172', '172bpm 24fps', '172bpm@24', '01:23+0:45', '1:23 60fps', '1:23+8', '00:01:23:12+00:00:45:20 @30',
      'cubic-bezier(0.34, 1.56, 0.64, 1)', 'CubicBezierEasing(0.2f, 0f, 0f, 1f)', 'Easing.bezier(0.2, 0, 0, 1)',
      'transition: opacity 0.2s cubic-bezier(0.4, 0, 1, 1);']) {
      expect(detectMedia(text), text).not.toBeNull()
      const smart = detectSmart(ctx(text))
      expect(smart?.kind, text).toBe('media')
      expect(findDirectJump(text), text).toBeNull()
      expect(resolveInput(text).kind, text).toBe('search')
    }
  })
})
