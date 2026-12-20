// 点进搜索框时，占位文字从句末往开头一字一字淡掉，淡到开头时光标亮起；
// 离开时（框里还是空的）再倒着淡回来。
// 做法是把这句话按字拆开（动画开始时现量每个字的位置，盖一层一模一样的字），每个字自己淡。
// 进度 0 = 文字完整、1 = 只剩光标；所有轨道时长相同，错开写在各自关键帧里，
// 所以中途反向（刚点进去又点走）时整体从当前进度倒着播，不会跳。
// 动画期间把输入框真正的光标藏起来，由一根假光标代替；收完再把真光标交还。
import { ref, type Ref } from 'vue'
import type { PlaceholderMorph } from '../model/settings'

// 起步快、收尾慢慢落定，没有回弹（和打开动画、设置面板同一类曲线）
const EASE = 'cubic-bezier(0.2, 0, 0, 1)'
// 干脆一点：整句 170ms 淡完，光标在最后一个字淡尽前就亮
const COLLAPSE_MS = 170
// 离开时展开稍快一点
const EXPAND_RATE = 1.25

interface Glyph {
  ch: string
  x: number // 相对文字开头
  w: number
}

interface Geometry {
  width: number
  caretH: number
  glyphs: Glyph[]
}

// 第三项是整体曲线，不写就是线性（各段曲线写在关键帧上）
type Track = [HTMLElement, Keyframe[], string?]

const clamp = (v: number) => Math.min(1, Math.max(0, v))

// 一个元素在 [a, b] 这段进度里从 from 变到 to，前后保持不动
const span = (a: number, b: number, from: Keyframe, to: Keyframe, easing = EASE): Keyframe[] => {
  const s = clamp(a)
  const e = Math.max(clamp(b), s + 0.001)
  const frames: Keyframe[] = []
  if (s > 0) frames.push({ ...from, offset: 0 })
  frames.push({ ...from, offset: s, easing })
  frames.push({ ...to, offset: Math.min(e, 1) })
  if (e < 1) frames.push({ ...to, offset: 1 })
  return frames
}

interface Parts {
  text: HTMLElement
  caret: HTMLElement
  glyphEls: HTMLElement[]
}

// 从句末往开头一字一字淡掉，淡到开头时光标亮起
const tracks = (p: Parts, g: Geometry): Track[] => {
  const W = Math.max(g.width, 1)
  // 原来那句字一开始就让位给拆开的那层
  const out: Track[] = [[p.text, [{ opacity: 0 }, { opacity: 0 }]]]
  g.glyphs.forEach((gl, i) => {
    const a = (1 - (gl.x + gl.w) / W) * 0.55
    out.push([p.glyphEls[i], span(a, a + 0.45, { opacity: 1 }, { opacity: 0 }, 'ease-out')])
  })
  out.push([p.caret, span(0.7, 0.8, { opacity: 0 }, { opacity: 1 }, 'ease-out')])
  return out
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
  let layer: HTMLElement | null = null
  let progress = 0 // 0 文字完整，1 只剩光标

  const reduced = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // 量出每个字的位置（用 Range 量原文，字距和连字都和原句一致）
  const measure = (text: HTMLElement): Geometry => {
    const cs = getComputedStyle(text)
    const fontSize = parseFloat(cs.fontSize) || 17
    // Chrome 输入框光标的高度 ≈ 这款字体一行文字的高度（line-height: normal）
    const textH = text.offsetHeight || Math.round(fontSize * 1.2)
    const glyphs: Glyph[] = []
    const node = text.firstChild
    const base = text.getBoundingClientRect().left
    if (node && node.nodeType === Node.TEXT_NODE) {
      const str = node.textContent ?? ''
      const range = document.createRange()
      // 按码位拆，emoji 这类代理对不会被劈开
      const seg: { ch: string; i: number }[] = []
      for (let i = 0; i < str.length; ) {
        const ch = String.fromCodePoint(str.codePointAt(i) ?? 0)
        seg.push({ ch, i })
        i += ch.length
      }
      for (const { ch, i } of seg) {
        range.setStart(node, i)
        range.setEnd(node, i + ch.length)
        const r = range.getBoundingClientRect()
        if (!/\s/.test(ch)) glyphs.push({ ch, x: r.left - base, w: r.width })
      }
    }
    return { width: text.offsetWidth, caretH: textH, glyphs }
  }

  const currentProgress = () => {
    const a = running[0]
    if (!a) return progress
    const total = Number(a.effect?.getComputedTiming().duration) || 1
    const t = Number(a.currentTime ?? 0)
    return Math.min(1, Math.max(0, t / total))
  }

  const removeLayer = () => {
    layer?.remove()
    layer = null
  }

  const stop = () => {
    running.forEach((a) => a.cancel())
    running = []
    removeLayer()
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
      if (to === 1) build(text, caret, 1)
      return
    }
    animating.value = true
    build(text, caret, from)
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

  // 盖在原句上的那层：每个字一个元素，位置和原句逐字对齐
  const makeLayer = (text: HTMLElement, g: Geometry) => {
    const host = text.parentElement
    if (!host) return null
    const el = document.createElement('span')
    el.className = 'ph-glyphs'
    el.setAttribute('aria-hidden', 'true')
    const glyphEls = g.glyphs.map((gl) => {
      const s = document.createElement('span')
      s.className = 'ph-glyph'
      s.textContent = gl.ch
      s.style.left = `${gl.x}px`
      s.style.width = `${gl.w}px`
      el.appendChild(s)
      return s
    })
    host.appendChild(el)
    return { el, glyphEls }
  }

  // 建好动画，停在 at（0..1）的位置
  const build = (text: HTMLElement, caret: HTMLElement, at: number) => {
    removeLayer()
    const g = measure(text)
    const made = makeLayer(text, g)
    if (!made) return
    layer = made.el
    const duration = COLLAPSE_MS
    caret.style.height = `${g.caretH}px`
    running = tracks({ text, caret, glyphEls: made.glyphEls }, g).map(([el, frames, easing = 'linear']) => {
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
    if (to === 1 && mode !== 'off' && text && caret) build(text, caret, 1)
  }

  return { animating, collapse: () => play(1), expand: () => play(0), jumpTo, stop }
}
