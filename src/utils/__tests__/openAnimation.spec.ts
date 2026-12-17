/// <reference lib="dom" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playOpenAnimation } from '../openAnimation'

// jsdom 没有 Element.animate，用一个只记录参数的假实现
const animations: { el: Element; keyframes: Keyframe[] }[] = []
const fakeAnimate = function (this: Element, keyframes: Keyframe[]) {
  animations.push({ el: this, keyframes })
  const anim = { id: '', cancel: () => {}, addEventListener: () => {} }
  return anim as unknown as Animation
}

const setup = () => {
  document.head.innerHTML = `<style>
    .shortcut-icon-container { border: 0.5px solid rgb(210, 211, 214); background-color: rgb(255, 255, 255); }
    .shortcut-item.persist-active .shortcut-icon-container { border: 2px solid rgb(0, 120, 212); }
  </style>`
  document.body.innerHTML = `<a class="shortcut-item persist-active" href="https://example.com">
    <div class="shortcut-icon-container"><img class="favicon-img"></div></a>`
  return document.querySelector<HTMLElement>('.shortcut-item')!
}

describe('playOpenAnimation', () => {
  beforeEach(() => {
    animations.length = 0
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = fakeAnimate
    ;(document as unknown as { getAnimations: () => Animation[] }).getAnimations = () => []
    window.matchMedia = ((q: string) => ({ matches: false, media: q })) as unknown as typeof window.matchMedia
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.querySelectorAll('.dotab-open-fly').forEach((el) => el.remove())
  })

  it('不复制按下状态的蓝色描边', () => {
    const link = setup()
    expect(playOpenAnimation('grow', link, () => {})).toBe(true)
    const fly = document.querySelector<HTMLElement>('.dotab-open-fly')!
    expect(fly.style.border).not.toContain('rgb(0, 120, 212)')
    expect(fly.style.border).toContain('0.5px')
    const grow = animations.find((a) => a.el === fly && 'borderColor' in a.keyframes[0])!
    expect(grow.keyframes[0].borderColor).not.toContain('rgb(0, 120, 212)')
    expect(grow.keyframes[1].borderColor).toBe('transparent')
    // 位置、大小、圆角在同一段动画里一起变
    const morph = animations.find((a) => a.el === fly && 'width' in a.keyframes[0])!
    expect(morph.keyframes[1].borderRadius).toBe('0px')
  })

  it('动画开始时就跳转，而且只跳一次', () => {
    const link = setup()
    const navigate = vi.fn()
    playOpenAnimation('fade', link, navigate)
    expect(navigate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60)
    expect(navigate).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it('没离开这一页时，用户一动就把底板清掉', () => {
    const link = setup()
    playOpenAnimation('grow', link, () => {})
    vi.advanceTimersByTime(500)
    expect(document.querySelector('.dotab-open-fly')).not.toBeNull()
    window.dispatchEvent(new Event('pointerdown'))
    expect(document.querySelector('.dotab-open-fly')).toBeNull()
    expect(link.querySelector<HTMLElement>('.shortcut-icon-container')!.style.visibility).toBe('')
  })
})
