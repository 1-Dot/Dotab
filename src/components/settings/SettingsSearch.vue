<script setup lang="ts">
import { ref } from 'vue'
import FluentIcon from '../FluentIcon.vue'

// 查找设置：和 Windows 11 设置一样放在分区导航上面，打字时右边直接列出找到的设置。
// Esc 或叉清空；回车、下键走到第一个结果
const model = defineModel<string>({ required: true })
const emit = defineEmits<{ enter: [] }>()
const inputRef = ref<HTMLInputElement | null>(null)

const clear = () => {
  model.value = ''
  inputRef.value?.focus({ preventScroll: true })
}

const onKeydown = (event: KeyboardEvent) => {
  // 输入法选字时的回车、Esc 归输入法
  if (event.isComposing) return
  if (event.key === 'Escape' && model.value) {
    // 只清空，设置不跟着关
    event.preventDefault()
    event.stopPropagation()
    clear()
  } else if ((event.key === 'Enter' || event.key === 'ArrowDown') && model.value.trim()) {
    event.preventDefault()
    emit('enter')
  }
}
</script>

<template>
  <div class="find" role="search">
    <input ref="inputRef" v-model="model" type="text" class="input-field find-input" placeholder="查找设置"
      aria-label="查找设置" autocomplete="off" spellcheck="false" @keydown="onKeydown" />
    <FluentIcon name="search" :size="16" class="input-icon find-icon" />
    <button v-if="model" type="button" class="find-clear" aria-label="清空" @click="clear">
      <FluentIcon name="dismiss" :size="12" />
    </button>
  </div>
</template>

<style lang="scss" scoped>
.find {
  position: relative;
  margin-bottom: 10px;
}

// 和图标面板里的搜索同一个大小
.find-input {
  height: 36px;
  padding: 0 34px 0 36px;
  border-radius: 13px;

  &::placeholder {
    color: var(--text-secondary-color);
  }

  // 左栏的底比右边深一档，聚焦时照样变亮，不能直接透出来
  &:focus {
    background-color: var(--modal-bg-color);
  }
}

.find-icon {
  position: absolute;
  top: 50%;
  left: 12px;
  transform: translateY(-50%);
  color: var(--text-secondary-color);
  pointer-events: none;
}

.find-clear {
  position: absolute;
  top: 50%;
  right: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-secondary-color);
  cursor: default;
  transform: translateY(-50%);
  transition:
    background-color 0.1s ease,
    transform 0.1s ease;

  &:hover {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:active {
    transform: translateY(-50%) scale(0.92);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }
}
</style>
