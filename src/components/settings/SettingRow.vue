<script setup lang="ts">
import { computed, nextTick, ref, useSlots, watch } from 'vue'
import FluentIcon from '../FluentIcon.vue'

// 设置里的一行，照 WinUI 的 SettingsCard / SettingsExpander：
// 左边图标、标题和说明，右边控件（开关、下拉框、按钮）。
// - toggle：整行就是开关，点哪里都切换
// - expander：整行是展开按钮，右边一个箭头，children 收在下面
// - body：标题下面整行宽的内容（色块、图片、输入框）
// - children：挂在这一行下面的细项，和这一行连在一起
const props = defineProps<{
  icon?: string
  title: string
  desc?: string
  experimental?: boolean
  toggle?: boolean
  expander?: boolean
  disabled?: boolean
}>()
const on = defineModel<boolean>('on', { default: false })
const open = defineModel<boolean>('open', { default: false })
const slots = useSlots()

// 开关：外面没接受（比如没拿到权限）时，勾选框跟着外面的值退回去
const inputRef = ref<HTMLInputElement | null>(null)
const onChange = (event: Event) => {
  on.value = (event.target as HTMLInputElement).checked
  void nextTick(() => {
    if (inputRef.value) inputRef.value.checked = on.value
  })
}
watch(on, (value) => {
  if (inputRef.value) inputRef.value.checked = value
})

const tag = computed(() => (props.toggle ? 'label' : props.expander ? 'button' : 'div'))
// 插槽的有无不会通知 computed，所以每次画的时候现算，不然打开开关后细项不出现
const showChildren = () => !!slots.children && (!props.expander || open.value)
</script>

<template>
  <div class="sitem" :class="{ 'has-children': showChildren(), 'has-body': !!slots.body }">
    <component :is="tag" class="srow" :class="{ 'is-toggle': toggle, 'is-expander': expander, 'is-disabled': disabled }"
      :type="expander ? 'button' : undefined" :aria-expanded="expander ? open : undefined"
      @click="expander && (open = !open)">
      <slot name="lead"><FluentIcon v-if="icon" :name="icon" :size="20" class="srow-icon" /></slot>
      <span class="srow-text">
        <span class="srow-title">{{ title }}<span v-if="experimental" class="srow-exp">实验</span></span>
        <span v-if="desc || slots.desc" class="srow-desc"><slot name="desc">{{ desc }}</slot></span>
      </span>
      <span v-if="slots.control || toggle || expander" class="srow-ctrl">
        <slot name="control" />
        <template v-if="toggle">
          <input ref="inputRef" :checked="on" type="checkbox" role="switch" class="switch-input" :disabled="disabled"
            @change="onChange" />
          <span class="switch" aria-hidden="true"></span>
        </template>
        <FluentIcon v-if="expander" name="chevron_down" :size="16" class="srow-chevron" :class="{ open }" />
      </span>
    </component>
    <div v-if="slots.body" class="srow-body"><slot name="body" /></div>
    <div v-if="showChildren()" class="srow-children"><slot name="children" /></div>
  </div>
</template>

<style lang="scss" scoped>
.sitem {
  --row-pad-x: 16px;
  --row-icon-gap: 16px;
  // 底色由设置页的 .pcont 统一给出，关于页的卡片用同一套
  --card-bg: var(--settings-card-bg, color-mix(in srgb, var(--text-primary-color) 4.5%, var(--modal-bg-color)));
  --card-hover-bg: var(--settings-card-hover-bg, color-mix(in srgb, var(--text-primary-color) 7%, var(--modal-bg-color)));
  --card-press-bg: var(--settings-card-press-bg, color-mix(in srgb, var(--text-primary-color) 3%, var(--modal-bg-color)));
  // 卡片里细项之间的分隔：一道面板底色的细缝，和卡片之间的缝是同一种东西，不是描边
  --card-gap-line: var(--modal-bg-color);
  --card-radius: 14px;
  user-select: none;
}

.srow {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--row-icon-gap);
  width: 100%;
  min-height: 52px;
  box-sizing: border-box;
  padding: 10px var(--row-pad-x);
  border: none;
  background: none;
  color: var(--text-primary-color);
  font: inherit;
  text-align: left;
  cursor: default;
  transition: background-color 0.08s ease;

  &.is-toggle:not(.is-disabled),
  &.is-expander {
    &:hover {
      background-color: var(--row-hover, transparent);
    }

    &:active {
      background-color: var(--row-press, transparent);
    }
  }

  &.is-expander:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }

  &.is-disabled {
    color: var(--text-secondary-color);
  }
}

.srow-icon {
  color: var(--text-primary-color);
}

.srow-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.srow-title {
  font-size: 14px;
  line-height: 20px;
}

.srow-desc {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-secondary-color);
}

.srow-exp {
  margin-left: 6px;
  padding: 1px 7px;
  border-radius: 8px;
  font-size: 10.5px;
  font-weight: 700;
  vertical-align: 1px;
  color: var(--accent-color);
  background: color-mix(in srgb, var(--accent-color) 12%, transparent);
}

.srow-ctrl {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 60%;
}

.srow-chevron {
  color: var(--text-secondary-color);
  transition: transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);

  &.open {
    transform: rotate(180deg);
  }
}

// 开关的小圆点：整行悬停、按下时和设置里其他开关一样变大、拉长
.srow.is-toggle:not(.is-disabled):hover :deep(.switch) {
  --knob-w: 14px;
  --knob-h: 14px;
  --knob-gap: 3px;
}

.srow.is-toggle:not(.is-disabled):active :deep(.switch) {
  --knob-w: 17px;
  --knob-h: 14px;
  --knob-gap: 3px;
}

.srow-body {
  padding: 0 var(--row-pad-x) 14px;
}

// 有图标时，标题下面的内容和细项都和标题对齐
.sitem:has(> .srow > .srow-icon) {
  > .srow-body {
    padding-left: calc(var(--row-pad-x) + 20px + var(--row-icon-gap));
  }
}

// 每一项一张卡片，照 Windows 11 设置：不画描边，靠底色和卡片之间的缝分开
.sitem {
  --row-hover: var(--card-hover-bg);
  --row-press: var(--card-press-bg);
  margin-bottom: 4px;
  border-radius: var(--card-radius);
  corner-shape: superellipse(1.5);
  background: var(--card-bg);
  overflow: hidden;

  .srow {
    min-height: 64px;
    padding-block: 12px;
  }
}

// 细项是卡片里的一行行，用细缝隔开，往里缩到标题的位置
.srow-children {
  border-top: 1px solid var(--card-gap-line);

  .sitem {
    margin: 0;
    border-radius: 0;
    background: transparent;
    overflow: visible;

    + .sitem {
      border-top: 1px solid var(--card-gap-line);
    }

    .srow {
      min-height: 52px;
      padding-left: calc(var(--row-pad-x) + 20px + var(--row-icon-gap));
    }
  }
}
</style>
