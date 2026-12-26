<script setup lang="ts">
import { computed } from 'vue'
import { autoAccent } from '../../composables/useAutoAccent'
import { ACCENTS, AUTO_ACCENT } from '../../data/accents'
import type { ThemeMode } from '../../model/settings'

// 强调色：一排色块，颜色按现在的深浅色显示
const props = defineProps<{ themeMode: ThemeMode }>()
const model = defineModel<string>({ required: true })

const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
const isDark = computed(() => (props.themeMode === 'system' ? systemDark.matches : props.themeMode === 'dark'))

// 跟随背景的色块：还没算出来或没有背景时显示默认蓝
const autoSwatch = computed(() => {
  const pair = autoAccent.value ?? ACCENTS[0]
  return isDark.value ? pair.dark : pair.light
})
</script>

<template>
  <div class="accent-swatches" role="radiogroup" aria-label="强调色">
    <button v-for="item in ACCENTS" :key="item.id" type="button" class="accent-swatch" role="radio"
      :aria-checked="model === item.id" :class="{ active: model === item.id }" :title="item.name"
      :aria-label="item.name" :style="{ '--swatch-color': isDark ? item.dark : item.light }" @click="model = item.id">
      <i></i>
    </button>
    <!-- 跟随背景：颜色从当前背景里取，色块里的小圆点表示“自动” -->
    <button type="button" class="accent-swatch is-auto" role="radio" :aria-checked="model === AUTO_ACCENT"
      :class="{ active: model === AUTO_ACCENT }" title="跟随背景" aria-label="跟随背景"
      :style="{ '--swatch-color': autoSwatch }" @click="model = AUTO_ACCENT">
      <i></i>
    </button>
  </div>
</template>

<style lang="scss" scoped>
.accent-swatches {
  display: flex;
  gap: 4px;
  // 色块四周留着选中圈的位置，往左收一点，看起来和标题对齐
  margin-left: -7px;
}

.accent-swatch {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  cursor: default;

  i {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--swatch-color);
    box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.15);
    transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  &:hover i {
    transform: scale(1.08);
  }

  // 跟随背景：色块中间一个背景色的小点
  &.is-auto i::after {
    content: '';
    display: block;
    width: 10px;
    height: 10px;
    margin: 10px;
    border-radius: 50%;
    background: var(--modal-bg-color, #fff);
  }

  &.active::before {
    content: '';
    position: absolute;
    inset: 3px;
    border-radius: 50%;
    border: 2px solid var(--swatch-color);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: 1px;
  }
}
</style>
