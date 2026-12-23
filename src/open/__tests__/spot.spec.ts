/// <reference lib="dom" />
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playOpenAnimation } from '../../utils/openAnimation'
import { boxSpot, gridSpot } from '../spot'

type Frames = Keyframe[] & { options?: KeyframeAnimationOptions }
const animations: { el: Element; frames: Frames }[] = []
const of = (test: (a: { el: Element; frames: Frames }) => boolean) => animations.find(test)!.frames

const RECTS: Record<string, [number, number, number, number]> = {
  row: [600, 100, 232, 36],
  glyph: [616, 108, 20, 20],
  tile: [100, 300, 62, 62],
  below: [100, 5000, 62, 62],
}

beforeEach(() => {
  animations.length = 0
  vi.useFakeTimers()
  Object.assign(HTMLElement.prototype, {
    animate(this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
      animations.push({ el: this, frames: Object.assign([...frames], { options }) })
      return { id: '', cancel() {} }
    },
  })
  Object.assign(document, { getAnimations: () => [] })
  window.matchMedia = ((media: string) => ({ matches: false, media })) as unknown as typeof window.matchMedia
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [x, y, w, h] = RECTS[(this as HTMLElement).dataset.at ?? ''] ?? [0, 0, 0, 0]
    return new DOMRect(x, y, w, h)
  })
  Object.assign(window, { innerWidth: 1000, innerHeight: 800 })
  document.body.innerHTML = `<div class="content-container"></div>
    <li><span class="mi" data-at="row" style="border-radius: 15px"><i class="glyph" data-at="glyph" style="color: rgb(1, 2, 3)"></i>通知</span></li>
    <div class="shortcuts-grid">
      <a data-shortcut-id="a"><div class="shortcut-icon-container" data-at="tile"></div></a>
      <a data-shortcut-id="b"><div class="shortcut-icon-container" data-at="below"></div></a>
    </div>`
})
afterEach(() => {
  window.dispatchEvent(new Event('pointerdown'))
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const menuSpot = () => boxSpot(document.querySelector('li'), { plate: '.mi', glyph: '.glyph' })

describe('从菜单里的一行展开', () => {
  it('窗口从那一行长到整个窗口，曲线和从图标展开时一样', () => {
    playOpenAnimation('grow', gridSpot('a')!, () => {})
    const fromTile = of((a) => 'width' in a.frames[0])
    window.dispatchEvent(new Event('pointerdown'))
    animations.length = 0
    playOpenAnimation('grow', menuSpot()!, () => {})
    const fromRow = of((a) => 'width' in a.frames[0])
    expect(fromRow[0]).toEqual({ left: '600px', top: '100px', width: '232px', height: '36px' })
    expect(fromRow[1]).toEqual(fromTile[1])
    expect(fromRow.options).toEqual(fromTile.options)
    expect(fromRow.options).toMatchObject({ duration: 500, easing: 'cubic-bezier(.2,0,0,1)' })
    expect(of((a) => 'borderRadius' in a.frames[0])[0]).toEqual({ borderRadius: '15px' })
  })

  it('小图标从原位走到正中，放到和从图标展开时一样大', () => {
    playOpenAnimation('grow', menuSpot()!, () => {})
    const glyph = animations.find((a) => a.el.classList.contains('glyph'))!
    // 行的中心 (716, 118)，图标的中心 (626, 118)
    expect(glyph.frames[0].transform).toBe('translate(-90px, 0px) scale(1)')
    expect(glyph.frames[1].transform).toBe(`translate(0px, 0px) scale(${(35.7 * 2.4) / 20})`)
    // 样式写在身上，离开菜单也还是原来的样子
    expect((glyph.el as HTMLElement).style).toMatchObject({ color: 'rgb(1, 2, 3)', width: '20px', height: '20px' })
    expect(glyph.el.parentElement!.classList.contains('dotab-open-fly')).toBe(true)
  })

  it('网站图标的原图小，不放到发糊', () => {
    document.querySelector('.glyph')!.outerHTML = '<img class="glyph" data-at="glyph" src="https://a.com/i.png">'
    Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 32 })
    playOpenAnimation('grow', menuSpot()!, () => {})
    expect(animations.find((a) => a.el.classList.contains('glyph'))!.frames[1].transform).toContain('scale(3.2)')
  })

  it('菜单收掉以后也能播：样子当场就记下了', () => {
    const spot = menuSpot()!
    document.querySelector('li')!.remove()
    const navigate = vi.fn()
    expect(playOpenAnimation('grow', spot, navigate)).toBe(true)
    vi.advanceTimersByTime(299)
    expect(navigate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it('淡出模式：小图标原地放大淡出，没有窗口', () => {
    playOpenAnimation('fade', menuSpot()!, () => {})
    const fly = document.querySelector<HTMLElement>('.dotab-open-fly')!
    expect([fly.style.left, fly.style.top, fly.style.width, fly.style.background]).toEqual(['616px', '108px', '20px', ''])
    expect(of((a) => a.el === fly)[1]).toEqual({ transform: 'scale(2.4)', opacity: 0 })
    expect(of((a) => a.el.classList.contains('content-container'))[1].opacity).toBe(0)
  })
})

describe('没有地方可展开', () => {
  it('不在窗口里的图标、还没画出来的一行', () => {
    expect(gridSpot('b')).toBeNull()
    expect(gridSpot('没有')).toBeNull()
    expect(boxSpot(null)).toBeNull()
    expect(boxSpot(document.querySelector('.content-container'))).toBeNull()
  })
})

// 规矩只写在 openPage 里，前提是别处不自己跳
describe('打开网页只有一个入口', () => {
  const root = join(process.cwd(), 'src')
  const files = (readdirSync(root, { recursive: true }) as string[])
    .filter((name) => /\.(ts|vue)$/.test(name) && !name.includes('__tests__'))
    .map((name) => ({ name: name.split(sep).join('/'), text: readFileSync(join(root, name), 'utf8') }))
  const using = (pattern: RegExp) => files.filter((file) => pattern.test(file.text)).map((file) => file.name).sort()

  it('写 location.href 的只有 open/location.ts', () => {
    expect(using(/\blocation\.(href\s*=[^=]|assign\(|replace\()/)).toEqual(['open/location.ts'])
  })

  it('播打开动画、切标签页的只有 open/openPage.ts', () => {
    expect(using(/\bplayOpenAnimation\(/)).toEqual(['open/openPage.ts'])
    expect(using(/\bawait switchToTab\(|\bvoid switchToTab\(/)).toEqual(['open/openPage.ts'])
  })
})
