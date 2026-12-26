<script setup lang="ts">
import FluentIcon from '../FluentIcon.vue'
import type { ThemeMode } from '../../model/settings'

// 主题：三张小预览图里选一张
const model = defineModel<ThemeMode>({ required: true })

const MODES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]
</script>

<template>
  <div class="theme-tiles" role="radiogroup" aria-label="主题">
    <button v-for="mode in MODES" :key="mode.value" type="button" role="radio" class="theme-tile"
      :class="[`is-${mode.value}`, { active: model === mode.value }]" :aria-checked="model === mode.value"
      @click="model = mode.value">
      <span class="theme-thumb" aria-hidden="true">
        <span class="tt-clip">
          <span class="tt-half tt-light"><i class="tt-dot"></i><i class="tt-bar"></i><i class="tt-row"></i></span>
          <span class="tt-half tt-dark"><i class="tt-dot"></i><i class="tt-bar"></i><i class="tt-row"></i></span>
        </span>
        <span class="theme-check"><FluentIcon name="checkmark" :size="12" filled /></span>
      </span>
      <span class="theme-name">{{ mode.label }}</span>
    </button>
  </div>
</template>

<style lang="scss" scoped>
// 主题的图示：三张小预览，浅色、深色、半边浅半边深
.theme-tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  padding-top: 4px;
}

.theme-tile {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 12.5px;
  color: var(--text-primary-color);
  cursor: default;

  &:focus-visible {
    outline: none;
  }

  &.active .theme-name {
    font-weight: 600;
  }
}

// 选中：缩略图外面隔 2px 一圈强调色描边，右上角一个强调色圆底的对勾，和强调色色块的选中是同一种画法。
// 描边和对勾都画在缩略图外层，不会被里面的预览图盖住（以前描边画在里侧，被预览图的两半盖掉了）
.theme-thumb {
  position: relative;
  display: block;
  height: 62px;
  border-radius: 12px;
  corner-shape: superellipse(1.5);

  // 缩略图自己的细边：半透明，浅色深色的预览放在哪种面板上都看得出边
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    corner-shape: superellipse(1.5);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary-color) 12%, transparent);
    pointer-events: none;
    transition: box-shadow 0.12s ease;
  }

  // 外面一圈：平时透明，悬停浅浅一圈，选中强调色，键盘聚焦文字色
  &::after {
    content: '';
    position: absolute;
    inset: -4px;
    border-radius: 16px;
    corner-shape: superellipse(1.5);
    box-shadow: 0 0 0 2px transparent;
    pointer-events: none;
    transition: box-shadow 0.15s ease;
  }

  .theme-tile:hover &::before {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary-color) 28%, transparent);
  }

  .theme-tile:focus-visible &::after {
    box-shadow: 0 0 0 2px var(--text-primary-color);
  }

  .theme-tile.active &::after {
    box-shadow: 0 0 0 2px var(--accent-color);
  }
}

.tt-clip {
  display: flex;
  height: 100%;
  border-radius: inherit;
  corner-shape: superellipse(1.5);
  overflow: hidden;
}

.theme-check {
  position: absolute;
  top: -6px;
  right: -6px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--accent-color);
  color: var(--button-primary-text-color);
  box-shadow: 0 0 0 2px var(--settings-card-bg, var(--modal-bg-color));
  opacity: 0;
  transform: scale(0.6);
  transition:
    opacity 0.15s ease,
    transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);

  .theme-tile.active & {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .theme-thumb::before,
  .theme-thumb::after,
  .theme-check {
    transition: none;
  }
}

.tt-half {
  position: relative;
  flex: 1;
  overflow: hidden;

  i {
    position: absolute;
    display: block;
  }

  // 都画成整张的样子，只露出一半
  .tt-dot {
    top: 13px;
    left: 50%;
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }

  .tt-bar {
    top: 27px;
    left: 18%;
    width: 64%;
    height: 9px;
    border-radius: 5px;
  }

  .tt-row {
    top: 43px;
    left: 26%;
    width: 48%;
    height: 6px;
    border-radius: 2px;
  }
}

.tt-light {
  background: #f9fafb;

  .tt-dot { background: #c9ccd1; }
  .tt-bar { background: #fff; box-shadow: 0 0 0 0.5px #d2d3d6; }
  .tt-row { background: repeating-linear-gradient(90deg, #dfe1e5 0 6px, transparent 6px 10px); }
}

.tt-dark {
  background: #202124;

  .tt-dot { background: #5f6368; }
  .tt-bar { background: #303134; }
  .tt-row { background: repeating-linear-gradient(90deg, #4a4c50 0 6px, transparent 6px 10px); }
}

// 一个预览由两半拼成：浅色只显示左半边那张整图的全部，深色同理，跟随系统各露一半
.theme-tile.is-light .tt-dark,
.theme-tile.is-dark .tt-light {
  display: none;
}

.theme-tile.is-system .tt-half i {
  left: auto;
}

.theme-tile.is-system .tt-light {
  .tt-dot { right: -4.5px; }
  .tt-bar { right: -64%; width: 128%; }
  .tt-row { right: -48%; width: 96%; }
}

.theme-tile.is-system .tt-dark {
  .tt-dot { left: -4.5px; }
  .tt-bar { left: -64%; width: 128%; }
  .tt-row { left: -48%; width: 96%; }
}

.theme-tile:not(.is-system) .tt-dot {
  transform: translateX(-50%);
}
</style>
