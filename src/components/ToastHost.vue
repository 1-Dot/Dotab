<template>
  <Teleport to="body">
    <Transition name="toast" mode="out-in" @enter="showInTopLayer">
      <div v-if="toast" :key="toast.id" class="toast" popover="manual" role="status"
        aria-live="polite" @mouseenter="pauseTimer" @mouseleave="resumeTimer">
        <span class="toast-message">{{ toast.message }}</span>
        <button v-if="toast.actionLabel" type="button" class="toast-action" @click="runAction">
          {{ toast.actionLabel }}
        </button>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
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

const runAction = () => {
  const current = toast.value
  if (!current) return
  toastStore.dismiss(current.id)
  current.action?.()
}

onUnmounted(clearTimer)
</script>

<style lang="scss" scoped>
.toast {
  // 覆盖 popover 的默认样式
  position: fixed;
  inset: auto 0 28px 0;
  margin: 0 auto;
  width: fit-content;
  max-width: calc(100vw - 40px);
  overflow: visible;
  color: var(--text-primary-color);

  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 48px;
  padding: 6px 6px 6px 20px;
  background-color: var(--search-bg-color);
  border: 0.5px solid var(--search-border-color);
  border-radius: 24px;
  corner-shape: superellipse(1.5);
  box-shadow:
    0px 1px 4px 0px rgba(0, 0, 0, 0.12),
    0px 4px 16px 0px rgba(39, 49, 74, 0.1);
  font-family: var(--font-primary);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
}

.toast-message {
  padding: 6px 14px 6px 0;
}

.toast-action {
  flex-shrink: 0;
  height: 36px;
  padding: 0 14px;
  border: none;
  border-radius: 18px;
  corner-shape: superellipse(1.5);
  background: none;
  color: var(--accent-color);
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: default;
  transition:
    background-color 0.15s ease-out,
    transform 0.05s ease;

  &:hover {
    background-color: var(--search-suggestion-hover-bg-color);
  }

  &:active {
    background-color: var(--search-suggestion-active-bg-color);
    transform: scale(0.96);
  }

  &:focus {
    outline: none;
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
