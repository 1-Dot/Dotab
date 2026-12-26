<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import FluentIcon from '../FluentIcon.vue'
import type { SettingPage } from '../../settings/types'

// 分区导航：选中项一块浅底，强调色竖条拉长后收到新位置。上下键换分区，头尾相接
// searching：右边是搜索结果，哪一栏都不算选中
const props = defineProps<{ pages: SettingPage[]; current: SettingPage['id']; searching: boolean }>()
const emit = defineEmits<{ pick: [id: SettingPage['id']] }>()

const navRef = ref<HTMLElement | null>(null)
const indicatorRef = ref<HTMLElement | null>(null)
const isActive = (id: SettingPage['id']) => !props.searching && id === props.current
const activeButton = () => navRef.value?.querySelector<HTMLElement>('button.active')

const INDICATOR_HEIGHT = 16
let indicatorTop: number | null = null

const moveIndicator = (animate: boolean) => {
  const indicator = indicatorRef.value
  const button = activeButton()
  if (!indicator || !button) return
  const to = button.offsetTop + (button.offsetHeight - INDICATOR_HEIGHT) / 2
  const from = indicatorTop
  indicatorTop = to
  indicator.style.top = `${to}px`
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!animate || from === null || from === to || reduced || !indicator.animate) return
  indicator.animate(
    [
      { top: `${from}px`, height: `${INDICATOR_HEIGHT}px` },
      { top: `${Math.min(from, to)}px`, height: `${Math.abs(to - from) + INDICATOR_HEIGHT}px`, offset: 0.5 },
      { top: `${to}px`, height: `${INDICATOR_HEIGHT}px` },
    ],
    { duration: 340, easing: 'cubic-bezier(0.17, 0.84, 0.44, 1)' },
  )
}
watch([() => props.current, () => props.searching], () => moveIndicator(true), { flush: 'post' })

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const { pages, current } = props
  const index = pages.findIndex((page) => page.id === current)
  emit('pick', pages[(index + (event.key === 'ArrowDown' ? 1 : -1) + pages.length) % pages.length].id)
  void nextTick(() => activeButton()?.focus())
}

defineExpose({
  // 面板打开、能量到位置以后：竖条放到位，焦点给选中的分区
  ready: () => {
    moveIndicator(false)
    activeButton()?.focus({ preventScroll: true })
  },
})
</script>

<template>
  <nav ref="navRef" class="pnav" :class="{ 'is-searching': searching }" aria-label="设置分区" @keydown="onKeydown">
    <span ref="indicatorRef" class="pnav-indicator" aria-hidden="true"></span>
    <button v-for="page in pages" :key="page.id" type="button" :data-section="page.id"
      :class="{ active: isActive(page.id) }" :aria-current="isActive(page.id) ? 'page' : undefined"
      @click="emit('pick', page.id)">
      <FluentIcon :name="page.icon" :size="20" />{{ page.label }}
    </button>
  </nav>
</template>

<style lang="scss" scoped>
.pnav {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;

  button {
    display: flex;
    align-items: center;
    gap: 14px;
    height: 38px;
    padding: 0 14px;
    border: none;
    border-radius: 12px;
    corner-shape: superellipse(1.5);
    background: none;
    font-family: inherit;
    font-size: 14px;
    font-weight: 500;
    color: var(--text-primary-color);
    text-align: left;
    cursor: default;
    transition:
      background-color 0.1s ease,
      margin 0.08s ease,
      transform 0.08s ease;

    &:hover,
    &.active {
      background-color: var(--context-menu-hover-bg-color);
    }

    &.active:hover {
      background-color: var(--shortcut-item-hover-bg-color);
    }

    // 和右键菜单里的一项按下时一样
    &:active {
      margin: 0 -2px;
      transform: scale(0.94);
    }

    &:focus-visible {
      outline: 2px solid var(--accent-color);
      outline-offset: -2px;
    }
  }
}

.pnav-indicator {
  position: absolute;
  left: 5px;
  top: 0;
  z-index: 1;
  width: 3px;
  height: 16px;
  border-radius: 2px;
  background-color: var(--accent-color);
  pointer-events: none;

  .is-searching & {
    opacity: 0;
  }
}

@media (max-width: 620px) {
  .pnav {
    flex-direction: row;
    overflow-x: auto;
  }

  .pnav-indicator {
    display: none;
  }
}
</style>
