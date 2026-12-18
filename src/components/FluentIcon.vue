<script setup lang="ts">
import { computed } from 'vue'
import { SOURCE_SIZE, fluentIcons, fluentIconKey, type FluentIconSize } from '@/utils/fluentIcons'

// 图标：微软公开的 Fluent UI System Icons（MIT），官方 SVG 原样放在 assets/fluent-icons。
// - 用小一号的图形放大到 size 显示，线条更粗（见 SOURCE_SIZE）
// - Regular 图标同时带上 Filled，悬停、按下、选中、所在输入框聚焦时淡入成 Filled（样式在 main.scss）
const props = withDefaults(defineProps<{ name: string; size?: FluentIconSize; filled?: boolean }>(), {
  size: 20,
  filled: false,
})

const view = computed(() => {
  const { name, size, filled } = props
  const small = SOURCE_SIZE[size] ?? size
  const box = fluentIcons[fluentIconKey(name, small, filled)] ? small : size
  const base = fluentIcons[fluentIconKey(name, box, filled)] ?? ''
  const solid = filled ? undefined : fluentIcons[fluentIconKey(name, box, true)]
  const body = solid ? `<g class="fi-r">${base}</g><g class="fi-f">${solid}</g>` : base
  return { box, body }
})
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <svg class="fluent-icon" :width="size" :height="size" :viewBox="`0 0 ${view.box} ${view.box}`" fill="currentColor"
    aria-hidden="true" focusable="false" v-html="view.body" />
</template>
