<template>
  <!-- 左边画出曲线，右边一个小点照着它跑：跑 0.8 秒，停一下，淡出再来 -->
  <span class="curve-preview no-select" aria-hidden="true">
    <svg class="curve-graph" :viewBox="`0 0 ${GRAPH} ${GRAPH}`" fill="none">
      <path :d="path" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </svg>
    <span class="curve-track" :style="{ width: TRACK + 'px' }">
      <span class="curve-line" :style="{ left: stop.from + DOT / 2 + 'px', width: stop.to - stop.from + 'px' }"></span>
      <span ref="dotRef" class="curve-dot" :style="{ width: DOT + 'px', height: DOT + 'px', transform: `translateX(${stop.to}px)` }"></span>
    </span>
  </span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { curveRange, formatCurve, type Bezier } from '../utils/bezier'

const props = defineProps<{ curve: Bezier }>()

const GRAPH = 22
const GRAPH_PAD = 3
const TRACK = 56
const DOT = 8

// 会冲过头或先往回退的曲线，把走到过的最低和最高都放进画面里
const range = computed(() => curveRange(props.curve))

const path = computed(() => {
  const { min, max } = range.value
  const size = GRAPH - GRAPH_PAD * 2
  const x = (v: number) => (GRAPH_PAD + v * size).toFixed(2)
  const y = (v: number) => (GRAPH - GRAPH_PAD - ((v - min) / (max - min)) * size).toFixed(2)
  const [x1, y1, x2, y2] = props.curve
  return `M${x(0)} ${y(0)}C${x(x1)} ${y(y1)} ${x(x2)} ${y(y2)} ${x(1)} ${y(1)}`
})

// 小点起步和停下的位置；轨道只画这一段，冲过头时看得出越过了终点
const stop = computed(() => {
  const { min, max } = range.value
  const at = (v: number) => ((v - min) / (max - min)) * (TRACK - DOT)
  return { from: at(0), to: at(1) }
})

const FADE = 120
const RUN = 800
const HOLD = 480
const TOTAL = FADE + RUN + HOLD + FADE

const dotRef = ref<HTMLElement | null>(null)
let run: Animation | null = null

const play = () => {
  run?.cancel()
  run = null
  const dot = dotRef.value
  if (!dot || typeof dot.animate !== 'function') return
  // 减少动态效果时小点停在终点，曲线照样画着
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const from = `translateX(${stop.value.from}px)`
  const to = `translateX(${stop.value.to}px)`
  run = dot.animate(
    [
      { offset: 0, transform: from, opacity: 0 },
      { offset: FADE / TOTAL, transform: from, opacity: 1, easing: formatCurve(props.curve, 'css') },
      { offset: (FADE + RUN) / TOTAL, transform: to, opacity: 1 },
      { offset: (FADE + RUN + HOLD) / TOTAL, transform: to, opacity: 1 },
      { offset: 1, transform: to, opacity: 0 },
    ],
    { duration: TOTAL, iterations: Infinity },
  )
}

onMounted(play)
// 只在曲线真的变了时从头跑，换写法、重新算提示时接着跑
watch(() => formatCurve(props.curve, 'css'), play, { flush: 'post' })
onBeforeUnmount(() => run?.cancel())
</script>

<style lang="scss" scoped>
.curve-preview {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.curve-graph {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  corner-shape: superellipse(1.5);
  color: var(--text-primary-color);
  background: var(--search-suggestion-hover-bg-color);
  box-shadow: inset 0 0 0 0.5px var(--search-border-color);
}

.curve-track {
  position: relative;
  flex: none;
  height: 8px;
}

.curve-line {
  position: absolute;
  top: 3px;
  height: 2px;
  border-radius: 1px;
  background: var(--search-border-color);
}

.curve-dot {
  position: absolute;
  left: 0;
  top: 0;
  border-radius: 50%;
  background: var(--accent-color);
}
</style>
