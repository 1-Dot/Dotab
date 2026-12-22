import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import CurvePreview from '../CurvePreview.vue'
import type { Bezier } from '../../utils/bezier'

// jsdom 没有 Element.animate，这里换成记录调用的假动画
describe('CurvePreview', () => {
  const calls: { frames: Keyframe[]; cancel: ReturnType<typeof vi.fn> }[] = []
  const setup = (initial: Bezier) => {
    calls.length = 0
    HTMLElement.prototype.animate = function (frames: Keyframe[]) {
      const cancel = vi.fn()
      calls.push({ frames, cancel })
      return { cancel } as unknown as Animation
    } as unknown as typeof HTMLElement.prototype.animate
    const curve = ref<Bezier>(initial)
    const host = document.createElement('div')
    const app = createApp({ render: () => h(CurvePreview, { curve: curve.value }) })
    app.mount(host)
    return { host, app, curve }
  }
  const x = (frame: Keyframe) => Number(/translateX\((.+)px\)/.exec(String(frame.transform))![1])

  afterEach(() => {
    vi.unstubAllGlobals()
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate
  })

  it('小点按粘贴的曲线跑，从头跑到尾', () => {
    const { app } = setup([0.2, 0, 0, 1])
    expect(calls).toHaveLength(1)
    const { frames } = calls[0]
    expect(frames[1].easing).toBe('cubic-bezier(0.2, 0, 0, 1)')
    expect(x(frames[1])).toBe(0)
    expect(x(frames[2])).toBe(48)
    app.unmount()
    expect(calls[0].cancel).toHaveBeenCalled()
  })

  it('冲过头、先往回退的曲线给两头留出地方', () => {
    const { app, host } = setup([0.68, -0.6, 0.32, 1.6])
    const { frames } = calls[0]
    expect(x(frames[1])).toBeGreaterThan(2)
    expect(x(frames[2])).toBeLessThan(46)
    // 轨道只画起点到终点
    const line = host.querySelector<HTMLElement>('.curve-line')!
    expect(parseFloat(line.style.width)).toBeCloseTo(x(frames[2]) - x(frames[1]), 3)
    app.unmount()
  })

  it('同一条曲线重新算出来时不从头跑，换了才重来', async () => {
    const { app, curve } = setup([0.2, 0, 0, 1])
    curve.value = [0.2, 0, 0, 1]
    await nextTick()
    expect(calls).toHaveLength(1)
    curve.value = [0.4, 0, 1, 1]
    await nextTick()
    expect(calls).toHaveLength(2)
    expect(calls[0].cancel).toHaveBeenCalled()
    app.unmount()
  })

  it('减少动态效果时不跑，曲线照样画', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { app, host } = setup([0.2, 0, 0, 1])
    expect(calls).toHaveLength(0)
    expect(host.querySelector('path')?.getAttribute('d')).toMatch(/^M3\.00 19\.00C/)
    app.unmount()
  })
})
