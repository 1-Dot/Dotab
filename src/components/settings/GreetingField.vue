<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { GREETING_TOKENS } from '../../utils/greeting'

// 欢迎消息：输入框，下面几个占位符，点一下插到光标处，问候语就能按时段变
const model = defineModel<string>({ required: true })
const inputRef = ref<HTMLInputElement | null>(null)

const insert = (token: string) => {
  const input = inputRef.value
  const start = input?.selectionStart ?? model.value.length
  const end = input?.selectionEnd ?? start
  model.value = model.value.slice(0, start) + token + model.value.slice(end)
  void nextTick(() => {
    input?.focus()
    input?.setSelectionRange(start + token.length, start + token.length)
  })
}
</script>

<template>
  <input ref="inputRef" v-model="model" type="text" class="input-field row-input" placeholder="欢迎消息"
    aria-label="欢迎消息" />
  <div class="greeting-tokens">
    <button v-for="item in GREETING_TOKENS" :key="item.token" type="button" class="token-chip"
      :title="'插入 ' + item.token" @click="insert(item.token)">{{ item.label }}</button>
  </div>
</template>

<style lang="scss" scoped>
.row-input {
  height: 36px;
  padding-left: 14px;
}

.greeting-tokens {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;

  // 小一号的次要按钮：同样的底边，按下时同样往下沉
  .token-chip {
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--button-secondary-under);
    border-bottom-width: 2px;
    border-radius: 14px;
    corner-shape: superellipse(1.5);
    background: var(--button-secondary-bg-color);
    color: var(--text-primary-color);
    font-family: inherit;
    font-size: 12.5px;
    cursor: default;
    transition:
      background-color 0.15s ease,
      margin 0.05s ease,
      height 0.05s ease,
      border-bottom-width 0.05s ease;

    &::before {
      content: '+ ';
      color: var(--text-secondary-color);
    }

    &:hover {
      background: var(--button-secondary-hover-bg-color);
    }

    &:active {
      margin-top: 2px;
      height: 26px;
      border-bottom-width: 1px;
      background: var(--button-secondary-active-bg-color);
    }

    &:focus-visible {
      outline: 2px solid var(--accent-color);
      outline-offset: 2px;
    }
  }
}
</style>
