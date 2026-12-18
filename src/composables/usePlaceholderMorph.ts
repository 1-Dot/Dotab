// 点进搜索框时，占位文字收成光标；离开时（框里还是空的）再从光标展开回去。
// 几种做法都是一组 WAAPI 动画，进度 0 = 文字完整、1 = 只剩光标。
// 中途反向（刚点进去又点走）时从当前进度倒着播，不会跳。
// 动画期间把输入框真正的光标藏起来，由一根假光标代替；收完再把真光标交还。
import { ref, type Ref } from 'vue'
import type { PlaceholderMorph } from '../model/settings'

type Mode = Exclude<PlaceholderMorph, 'off'>

// 起步快、收尾慢慢落定，没有回弹（和打开动画、设置面板同一类曲线）
const EASE = 'cubic-bezier(0.2, 0, 0, 1)'
const COLLAPSE_MS: Record<Mode, number> = { squeeze: 320, rewind: 380, highlight: 420, dot: 520, drift: 260 }
// 离开时展开稍快一点
const EXPAND_RATE = 1.25

interface Parts {
  text: HTMLElement
  caret: HTMLElement
}

interface Geometry {
  width: number
  caretH: number
  textH: number
  accent: string
  select: string
  selectStrong: string
}

// 第三项是整体曲线，不写就是 EASE
type Track = [HTMLElement, Keyframe[], string?]

const tracks = (mode: Mode, { text, caret }: Parts, g: Geometry): Track[] => {
  const w = Math.max(g.width, 1)
  switch (mode) {
    // 文字往左边横向压扁成一条，光标从那条线里长出来
    case 'squeeze':
      return [
        [text, [
          { transform: 'scaleX(1)', opacity: 1, offset: 0 },
          { opacity: 1, offset: 0.35 },
          { transform: 'scaleX(0)', opacity: 0, offset: 0.85 },
          { transform: 'scaleX(0)', opacity: 0, offset: 1 },
        ]],
        [caret, [
          { opacity: 0, transform: 'scaleY(0.35)', offset: 0 },
          { opacity: 0, transform: 'scaleY(0.35)', offset: 0.45 },
          { opacity: 1, transform: 'scaleY(1)', offset: 1 },
        ]],
      ]
    // 光标从句末倒着扫回开头，扫过的字被擦掉，像按住退格
    case 'rewind':
      return [
        [text, [
          { clipPath: 'inset(-4px 0 -4px 0)' },
          { clipPath: 'inset(-4px 100% -4px 0)' },
        ]],
        [caret, [
          { transform: `translateX(${w}px)`, opacity: 0, offset: 0 },
          { opacity: 1, offset: 0.12 },
          { transform: 'translateX(0)', opacity: 1, offset: 1 },
        ]],
      ]
    // 整句先被选中（一块浅色底），文字淡掉，选区收成一根光标
    // 这条和下一条整体匀速，节奏和曲线写在各段关键帧上
    case 'highlight':
      return [
        [text, [
          { opacity: 1, offset: 0 },
          { opacity: 1, offset: 0.16, easing: EASE },
          { opacity: 0, offset: 0.55 },
          { opacity: 0, offset: 1 },
        ], 'linear'],
        [caret, [
          { width: `${w}px`, height: `${g.textH}px`, opacity: 0, backgroundColor: g.select, borderRadius: '4px', offset: 0, easing: 'ease-out' },
          { width: `${w}px`, height: `${g.textH}px`, opacity: 1, backgroundColor: g.select, borderRadius: '4px', offset: 0.16, easing: EASE },
          { width: '2px', height: `${g.caretH}px`, opacity: 1, backgroundColor: g.selectStrong, borderRadius: '1px', offset: 0.82, easing: EASE },
          { width: '1px', height: `${g.caretH}px`, opacity: 1, backgroundColor: g.accent, borderRadius: '0.5px', offset: 1 },
        ], 'linear'],
      ]
    // 文字收成一个强调色的小圆点（和问候语末尾的点一样），停一下，点再竖着拉成光标
    case 'dot':
      return [
        [text, [
          { transform: 'scaleX(1)', opacity: 1, offset: 0, easing: EASE },
          { transform: 'scaleX(0.04)', opacity: 0.5, offset: 0.34 },
          { transform: 'scaleX(0)', opacity: 0, offset: 0.4 },
          { transform: 'scaleX(0)', opacity: 0, offset: 1 },
        ], 'linear'],
        [caret, [
          { width: '6px', height: '6px', borderRadius: '3px', opacity: 0, transform: 'scale(0.4)', offset: 0 },
          { width: '6px', height: '6px', borderRadius: '3px', opacity: 0, transform: 'scale(0.4)', offset: 0.24, easing: EASE },
          { width: '6px', height: '6px', borderRadius: '3px', opacity: 1, transform: 'scale(1)', offset: 0.42 },
          { width: '6px', height: '6px', borderRadius: '3px', opacity: 1, transform: 'scale(1)', offset: 0.56, easing: EASE },
          { width: '1px', height: `${g.caretH}px`, borderRadius: '0.5px', opacity: 1, transform: 'scale(1)', offset: 1 },
        ], 'linear'],
      ]
    // 文字往光标那边飘一点、变模糊淡掉，光标淡入
    case 'drift':
      return [
        [text, [
          { transform: 'translateX(0)', opacity: 1, filter: 'blur(0px)' },
          { transform: 'translateX(-14px)', opacity: 0, filter: 'blur(5px)' },
        ]],
        [caret, [
          { opacity: 0, offset: 0 },
          { opacity: 0, offset: 0.3 },
          { opacity: 1, offset: 1 },
        ]],
      ]
  }
}

export interface PlaceholderMorphOptions {
  mode: () => PlaceholderMorph
  text: Ref<HTMLElement | null>
  caret: Ref<HTMLElement | null>
  input: Ref<HTMLInputElement | null>
}

export const usePlaceholderMorph = (opts: PlaceholderMorphOptions) => {
  // 动画中（或停在中间）：假光标显示、真光标藏起来
  const animating = ref(false)
  let running: Animation[] = []
  let progress = 0 // 0 文字完整，1 只剩光标

  const reduced = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const measure = (text: HTMLElement): Geometry => {
    const cs = getComputedStyle(text)
    const fontSize = parseFloat(cs.fontSize) || 17
    // Chrome 输入框光标的高度 ≈ 这款字体一行文字的高度（line-height: normal）
    const textH = text.offsetHeight || Math.round(fontSize * 1.2)
    // 选区那块底色：强调色淡淡一层，像选中文字
    const accent = cs.getPropertyValue('--accent-color').trim() || '#0067c0'
    return { width: text.offsetWidth, caretH: textH, textH, accent, select: `color-mix(in srgb, ${accent} 24%, transparent)`, selectStrong: `color-mix(in srgb, ${accent} 60%, transparent)` }
  }

  const currentProgress = () => {
    const a = running[0]
    if (!a) return progress
    const total = Number(a.effect?.getComputedTiming().duration) || 1
    const t = Number(a.currentTime ?? 0)
    return Math.min(1, Math.max(0, t / total))
  }

  const stop = () => {
    running.forEach((a) => a.cancel())
    running = []
  }

  const settle = (to: 0 | 1) => {
    progress = to
    animating.value = false
    // 收完以后文字保持隐藏；展开完一切还原
    if (to === 1) {
      running.forEach((a) => a.pause())
    } else {
      stop()
    }
    if (to === 1) {
      // 换回真光标，顺便让它从“亮”开始闪
      const input = opts.input.value
      if (input && document.activeElement === input && !input.value) input.setSelectionRange(0, 0)
    }
  }

  // to = 1 收成光标，to = 0 展开回文字
  const play = (to: 0 | 1) => {
    const mode = opts.mode()
    const text = opts.text.value
    const caret = opts.caret.value
    const from = currentProgress()
    stop()
    if (mode === 'off' || !text || !caret) {
      progress = to
      animating.value = false
      return
    }
    if (reduced() || from === to) {
      progress = to
      animating.value = false
      if (to === 1) build(mode, text, caret, 1)
      return
    }
    animating.value = true
    build(mode, text, caret, from)
    const rate = to === 1 ? 1 : -EXPAND_RATE
    running.forEach((a) => {
      a.playbackRate = rate
      a.play()
    })
    const first = running[0]
    if (first) {
      const mine = running
      first.onfinish = () => {
        if (running === mine) settle(to)
      }
    }
  }

  // 建好动画，停在 at（0..1）的位置
  const build = (mode: Mode, text: HTMLElement, caret: HTMLElement, at: number) => {
    const g = measure(text)
    const duration = COLLAPSE_MS[mode]
    caret.style.height = `${g.caretH}px`
    running = tracks(mode, { text, caret }, g).map(([el, frames, easing = EASE]) => {
      const a = el.animate(frames, { duration, easing, fill: 'both' })
      a.pause()
      a.currentTime = at * duration
      return a
    })
    progress = at
  }

  // 一打开页面光标就在框里时：直接是收好的样子
  const jumpTo = (to: 0 | 1) => {
    const mode = opts.mode()
    const text = opts.text.value
    const caret = opts.caret.value
    stop()
    progress = to
    animating.value = false
    if (to === 1 && mode !== 'off' && text && caret) build(mode, text, caret, 1)
  }

  return { animating, collapse: () => play(1), expand: () => play(0), jumpTo, stop }
}
