<script setup lang="ts">
import { computed } from 'vue'
import { fluentIcons, fluentIconKey, type FluentIconSize } from '@/utils/fluentIcons'

// 图标：微软公开的 Fluent UI System Icons（MIT），官方 SVG 原样放在 assets/fluent-icons。
// 按 Fluent 的规范用：选设计好的尺寸（12/16/20/24/32），按原尺寸显示，颜色跟随文字。
const props = withDefaults(defineProps<{ name: string; size?: FluentIconSize; filled?: boolean }>(), {
  size: 20,
  filled: false,
})

const body = computed(() => fluentIcons[fluentIconKey(props.name, props.size, props.filled)] ?? '')
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <svg class="fluent-icon" :width="size" :height="size" :viewBox="`0 0 ${size} ${size}`" fill="currentColor"
    aria-hidden="true" focusable="false" v-html="body" />
</template>
