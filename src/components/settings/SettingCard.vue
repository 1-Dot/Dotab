<script setup lang="ts">
import { computed } from 'vue'
import DSelect from '../DSelect.vue'
import SettingRow from './SettingRow.vue'
import { isShown, read, type Action, type Setting } from '../../settings/types'

// 照着设置清单里的一项画一行：清单写了哪种控件就放哪种
const props = defineProps<{ item: Setting }>()

const actions = computed(() => (props.item.actions ?? []).filter((action) => action.when?.() ?? true))
const children = computed(() => (props.item.children ?? []).filter(isShown))
const status = computed(() => props.item.status?.())

// 收着的展开行
const isOpen = computed({
  get: () => props.item.expander?.open.value ?? false,
  set: (open) => {
    // eslint-disable-next-line vue/no-mutating-props
    if (props.item.expander) props.item.expander.open.value = open
  },
})

const pickFile = (event: Event, action: Action) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // 清空，下次选同一个文件也算
  input.value = ''
  if (file && 'pick' in action) action.pick(file)
}

const numberOf = (event: Event) => Number((event.target as HTMLInputElement).value)
const textOf = (event: Event) => (event.target as HTMLInputElement).value
</script>

<template>
  <SettingRow v-model:open="isOpen" :data-setting="item.id" :icon="item.icon" :title="read(item.title)" :desc="read(item.desc)"
    :experimental="item.experimental" :toggle="!!item.toggle" :expander="!!item.expander"
    :disabled="item.toggle?.disabled?.()" :on="item.toggle?.on()" @update:on="item.toggle?.set">
    <template v-if="item.lead || item.indent" #lead>
      <component :is="item.lead" v-if="item.lead" />
      <span v-else class="row-lead-space"></span>
    </template>
    <template v-if="status" #desc>
      {{ read(item.desc) }}
      <span class="row-status" :class="{ 'is-error': status.error }">{{ status.text }}</span>
    </template>

    <template v-if="item.select || item.slider || item.color || item.actions || item.expander" #control>
      <span v-if="item.expander" class="row-summary">{{ item.expander.summary() }}</span>
      <DSelect v-if="item.select" :model-value="item.select.value()" :options="read(item.select.options)"
        :aria-label="read(item.title)" @update:model-value="item.select.pick" />
      <template v-if="item.slider">
        <span class="slider-value">{{ item.slider.display(item.slider.value()) }}</span>
        <input :value="item.slider.value()" type="range" class="slider" :min="item.slider.min" :max="item.slider.max"
          :step="item.slider.step" :aria-label="read(item.title)"
          :style="{ '--fill': `${((item.slider.value() - item.slider.min) / (item.slider.max - item.slider.min)) * 100}%` }"
          @input="item.slider.set(numberOf($event))" @dblclick="item.slider.set(item.slider.initial)" />
      </template>
      <template v-if="item.color">
        <span class="color-hex">{{ item.color.value() }}</span>
        <input :value="item.color.value()" type="color" class="color-input" :aria-label="read(item.title)"
          @input="item.color.set(textOf($event))" />
      </template>
      <template v-for="action in actions" :key="action.label">
        <button v-if="'run' in action" type="button" class="btn btn--secondary btn--row" @click="action.run()">{{ action.label }}</button>
        <label v-else class="btn btn--secondary btn--row">
          {{ action.label }}
          <input type="file" :accept="action.accept" class="visually-hidden-input" @change="pickFile($event, action)" />
        </label>
      </template>
    </template>

    <template v-if="item.body && (item.body.when?.() ?? true)" #body>
      <component :is="item.body.draw" />
    </template>
    <template v-if="children.length" #children>
      <SettingCard v-for="child in children" :key="child.id" :item="child" />
    </template>
  </SettingRow>
</template>

<style lang="scss" scoped>
@use '../../styles/mixins' as *;

@include row-button;

.row-avatar {
  width: 40px;
  height: 40px;
  margin: -2px 0;
  border-radius: 16px;
  corner-shape: superellipse(1.5);
  object-fit: cover;
}

.row-lead-space {
  width: 20px;
  flex: none;
}

.row-thumb {
  flex: none;
  width: 56px;
  height: 36px;
  border-radius: 8px;
  corner-shape: superellipse(1.5);
  object-fit: cover;

  &.is-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary-color);
    background: var(--settings-well-bg);
  }
}

.row-summary {
  font-size: 13px;
  color: var(--text-secondary-color);
}

.row-status {
  display: block;
  margin-top: 4px;

  &.is-error {
    color: var(--danger-color);
  }
}

// 滑块：WinUI 的样式，细轨道，走过的一段填强调色；圆钮中间是强调色的圆点，悬停变大、按住变小
.slider {
  display: block;
  width: 140px;
  height: 24px;
  margin: 0;
  background: transparent;
  appearance: none;
  cursor: default;

  &::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(
      to right,
      var(--accent-color) var(--fill),
      color-mix(in srgb, var(--text-primary-color) 28%, transparent) var(--fill)
    );
  }

  &::-webkit-slider-thumb {
    width: 20px;
    height: 20px;
    margin-top: -8px;
    border-radius: 50%;
    appearance: none;
    background: var(--accent-color);
    box-shadow:
      inset 0 0 0 5px var(--control-raised-bg-color),
      0 0 0 1px var(--control-raised-border-color),
      var(--shadow-thumb);
    transition: box-shadow 0.12s ease;
  }

  &:hover::-webkit-slider-thumb {
    box-shadow:
      inset 0 0 0 4px var(--control-raised-bg-color),
      0 0 0 1px var(--control-raised-border-color),
      var(--shadow-thumb);
  }

  &:active::-webkit-slider-thumb {
    box-shadow:
      inset 0 0 0 6px var(--control-raised-bg-color),
      0 0 0 1px var(--control-raised-border-color),
      var(--shadow-thumb);
  }

  &:focus-visible {
    outline: none;

    &::-webkit-slider-thumb {
      box-shadow:
        inset 0 0 0 5px var(--control-raised-bg-color),
        0 0 0 2px var(--accent-color);
    }
  }
}

.slider-value {
  min-width: 34px;
  text-align: right;
  font-size: 13px;
  color: var(--text-secondary-color);
  font-variant-numeric: tabular-nums;
}

.color-input {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;

  &::-webkit-color-swatch-wrapper {
    padding: 2px;
  }

  &::-webkit-color-swatch {
    border: none;
    border-radius: 6px;
  }

  // 和强调色的色块一样
  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: 1px;
  }
}

.color-hex {
  font-family: monospace;
  font-size: 12px;
  color: var(--text-secondary-color);
}
</style>
