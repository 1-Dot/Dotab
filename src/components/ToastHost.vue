<template>
  <Teleport to="body">
    <Transition name="toast" mode="out-in" @enter="showInTopLayer">
      <div v-if="toast" :key="toast.id" class="toast no-select" popover="manual" role="status"
        aria-live="polite" @mouseenter="pauseTimer" @mouseleave="resumeTimer">
        <span class="toast-message">{{ toast.message }}</span>
        <button v-if="toast.secondaryLabel" type="button" class="toast-action" @click="runAction(true)">
          {{ toast.secondaryLabel }}
        </button>
        <button v-if="toast.actionLabel" type="button" class="toast-action" @click="runAction(false, $event.currentTarget as HTMLElement)">
          <FluentIcon v-if="toast.actionLabel === '撤销'" name="arrow_undo" :size="16" />{{ toast.actionLabel }}
        </button>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import FluentIcon from './FluentIcon.vue'
import { computed, onUnmounted, watch } from 'vue'
import { useToastStore } from '../stores/toast'

const toastStore = useToastStore()
const toast = computed(() => toastStore.current)

let timer: ReturnType<typeof setTimeout> | undefined
let remaining = 0
let startedAt = 0

const clearTimer = () => {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
}

const startTimer = (ms: number) => {
  clearTimer()
  const id = toast.value?.id
  remaining = ms
  startedAt = Date.now()
  timer = setTimeout(() => toastStore.dismiss(id), ms)
}

const pauseTimer = () => {
  if (timer === undefined) return
  clearTimer()
  remaining = Math.max(remaining - (Date.now() - startedAt), 0)
}

const resumeTimer = () => {
  if (toast.value) startTimer(Math.max(remaining, 1500))
}

// 放进浏览器的顶层（top layer），打开的对话框上面也能看到。
// 在 enter 钩子里调用：元素已插入、过渡的起始样式已加上，下一帧才开始过渡
const showInTopLayer = (el: Element) => {
  const popover = el as HTMLElement
  if (!popover.matches(':popover-open')) popover.showPopover()
}

watch(
  () => toast.value?.id,
  (id) => {
    clearTimer()
    if (id === undefined || !toast.value) return
    startTimer(toast.value.duration)
  },
)

const runAction = (secondary: boolean, button?: HTMLElement) => {
  const current = toast.value
  if (!current) return
  toastStore.dismiss(current.id)
  if (secondary) current.secondaryAction?.()
  else current.action?.(button)
}

onUnmounted(clearTimer)
</script>

<style lang="scss" scoped>
@use '@/styles/variables' as *;

// 和右键菜单同一种材质：半透明加模糊、细描边、圆角 20
.toast {
  // 覆盖 popover 的默认样式
  position: fixed;
  inset: auto 0 calc(28px + var(--shelf-space, 0px)) 0;
  margin: 0 auto;
  width: fit-content;
  max-width: calc(100vw - 40px);
  overflow: visible;
  color: var(--text-primary-color);

  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 4px 4px 4px 18px;
  background-color: var(--context-menu-bg-color);
  backdrop-filter: blur(10px);
  border: 0.5px solid var(--search-border-color);
  border-radius: 20px;
  corner-shape: superellipse(1.5);
  box-shadow: var(--shadow-flyout);
  font-family: var(--font-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
}

.toast-message {
  padding: 6px 12px 6px 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

// 两个按钮时，第二个（次要的）挨着主按钮
.toast-action + .toast-action {
  margin-left: -6px;
}

.toast-action {
  // 和右键菜单里的一项一样
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 16px;
  border: none;
  border-radius: 15px;
  corner-shape: superellipse(1.5);
  background: none;
  color: var(--text-primary-color);
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: default;
  transition:
    background-color 0.08s ease,
    transform 0.08s ease;

  &:hover,
  &:focus-visible {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:active {
    background-color: var(--context-menu-hover-bg-color);
    transform: scale(0.94);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }
}

.toast-enter-active {
  transition:
    transform 0.3s cubic-bezier(0.17, 0.84, 0.44, 1),
    opacity 0.3s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.toast-leave-active {
  transition:
    transform 0.15s cubic-bezier(0.4, 0, 1, 1),
    opacity 0.15s cubic-bezier(0.4, 0, 1, 1);
}

.toast-enter-from {
  opacity: 0;
  transform: translateY(12px) scale(0.96);
}

.toast-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
}
</style>
