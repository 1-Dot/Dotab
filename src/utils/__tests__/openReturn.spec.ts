/// <reference lib="dom" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isReturning,
  playReturnAnimation,
  rememberForReturn,
  showReturnCover,
  takeReturnRecord,
} from '../openReturn'

// jsdom 没有 Element.animate，用一个只记录参数的假实现
const animations: { el: Element; keyframes: Keyframe[] }[] = []
const fakeAnimate = function (this: Element, keyframes: Keyframe[]) {
  animations.push({ el: this, keyframes })
  const anim = { id: '', cancel: () => {}, finished: new Promise(() => {}) }
  return anim as unknown as Animation
}

let navType = 'back_forward'

const page = () => {
  let app = document.getElementById('app')
  if (!app) {
    app = document.createElement('div')
    app.id = 'app'
    document.body.prepend(app)
  }
  app.innerHTML = `<div class="content-container"><div class="shortcuts-grid">
    <a class="shortcut-item" data-shortcut-id="s1" href="https://example.com">
      <div class="shortcut-icon-container"><img class="favicon-img" src="https://example.com/i.png"></div></a>
  </div></div>`
  const icon = document.querySelector<HTMLElement>('.shortcut-icon-container')!
  icon.getBoundingClientRect = () =>
    ({ left: 100, top: 200, width: 62, height: 62, right: 162, bottom: 262 }) as DOMRect
  return icon
}

// 打开时：图标已经被打开动画藏起来
const clickAndLeave = (mode: 'grow' | 'fade' = 'grow') => {
  const icon = page()
  icon.style.visibility = 'hidden'
  icon.dataset.openHidden = '1'
  rememberForReturn(mode, 's1', icon)
}

describe('后退时收回到图标', () => {
  beforeEach(() => {
    animations.length = 0
    sessionStorage.clear()
    history.replaceState(null, '')
    navType = 'back_forward'
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = fakeAnimate
    ;(document as unknown as { getAnimations: () => Animation[] }).getAnimations = () => []
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
    })) as unknown as typeof window.matchMedia
    vi.spyOn(performance, 'getEntriesByType').mockImplementation(
      () => [{ type: navType }] as unknown as PerformanceEntryList,
    )
    ;(globalThis as { CSS?: unknown }).CSS ??= { escape: (s: string) => s }
  })
  afterEach(() => {
    vi.restoreAllMocks()
    document.querySelectorAll('.dotab-open-fly').forEach((el) => el.remove())
  })

  it('后退回来：先铺满窗口，再收回到原来的图标', () => {
    clickAndLeave()
    expect(takeReturnRecord()).toBe(true)
    expect(isReturning()).toBe(true)
    showReturnCover()
    const fly = document.querySelector<HTMLElement>('.dotab-open-fly.shortcut-icon-container')!
    expect(fly.style.left).toBe('0px')
    expect(fly.style.visibility).toBe('')
    expect(fly.querySelector<HTMLElement>('img')!.style.transform).toBe('scale(2.4)')

    const icon = page()
    playReturnAnimation('grow')
    const bounds = animations.find((a) => a.el === fly && 'width' in a.keyframes[0])!
    expect(bounds.keyframes[0].left).toBe('0px')
    expect(bounds.keyframes.at(-1)).toMatchObject({
      left: '100px',
      top: '200px',
      width: '62px',
      height: '62px',
    })
    const img = animations.find((a) => a.el.tagName === 'IMG')!
    expect(img.keyframes.at(-1)!.transform).toBe('scale(1)')
    // 原位的图标先藏着，收回完再显出来
    expect(icon.style.visibility).toBe('hidden')
    const content = animations.find((a) => a.el.classList.contains('content-container'))!
    expect(content.keyframes[0].transform).toBe('scale(.92)')
  })

  it('记录用一次就丢：再回来一次不播', () => {
    clickAndLeave()
    expect(takeReturnRecord()).toBe(true)
    expect(takeReturnRecord()).toBe(false)
    expect(history.state).toBeNull()
  })

  it('不是后退回来（刷新、新打开）不播，记录也丢掉', () => {
    clickAndLeave()
    navType = 'reload'
    expect(takeReturnRecord()).toBe(false)
    navType = 'back_forward'
    expect(takeReturnRecord()).toBe(false)
  })

  it('历史记录上的记号对不上（回到的是另一个新标签页）不播', () => {
    clickAndLeave()
    history.replaceState({ dotabOpenReturn: 'other' }, '')
    expect(takeReturnRecord()).toBe(false)
  })

  it('打开动画关掉了：底板直接去掉，不播', () => {
    clickAndLeave()
    takeReturnRecord()
    showReturnCover()
    page()
    animations.length = 0
    playReturnAnimation('off')
    expect(document.querySelector('.dotab-open-fly')).toBeNull()
    expect(animations).toHaveLength(0)
  })

  it('减少动态效果时直接显示', () => {
    clickAndLeave()
    window.matchMedia = ((q: string) => ({
      matches: true,
      media: q,
    })) as unknown as typeof window.matchMedia
    expect(takeReturnRecord()).toBe(false)
  })

  it('淡出模式：图标从放大透明缩回，页面淡入', () => {
    clickAndLeave('fade')
    takeReturnRecord()
    showReturnCover()
    expect(document.querySelector('.dotab-open-fly')).toBeNull()
    page()
    playReturnAnimation('fade')
    const fly = document.querySelector<HTMLElement>('.dotab-open-fly')!
    expect(fly.style.left).toBe('100px')
    const pop = animations.find((a) => a.el === fly)!
    expect(pop.keyframes[0]).toMatchObject({ transform: 'scale(2.4)', opacity: 0 })
    const content = animations.find((a) => a.el.classList.contains('content-container'))!
    expect(content.keyframes[0].opacity).toBe(0)
  })

  it('图标找不到：底板就地淡掉', () => {
    clickAndLeave()
    takeReturnRecord()
    showReturnCover()
    document.querySelector('.content-container')!.remove()
    playReturnAnimation('grow')
    const fly = document.querySelector<HTMLElement>('.dotab-open-fly.shortcut-icon-container')!
    const fade = animations.find((a) => a.el === fly)!
    expect(fade.keyframes.at(-1)!.opacity).toBe(0)
  })
})
