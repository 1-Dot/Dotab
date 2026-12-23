<script setup lang="ts" generic="V extends string | number">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import FluentIcon from './FluentIcon.vue'

// 下拉框：按钮和输入框同一套外形，展开的列表和右键菜单同一套外形和展开动画。
// 键盘：上下键、Home/End 移动，Enter/空格选中，Esc 收起；收起时上下键直接换选项。
const props = defineProps<{ options: { value: V; label: string }[]; ariaLabel?: string }>()
const model = defineModel<V>({ required: true })

const id = useId()
const open = ref(false)
const above = ref(false)
const active = ref(0)
const buttonRef = ref<HTMLButtonElement | null>(null)
const listRef = ref<HTMLUListElement | null>(null)
const pos = ref({ left: 0, top: 0, width: 0, maxHeight: 320 })

const selectedIndex = computed(() => Math.max(0, props.options.findIndex((o) => o.value === model.value)))
const current = computed(() => props.options[selectedIndex.value]?.label ?? '')

const GAP = 6
const place = () => {
  const btn = buttonRef.value
  if (!btn) return
  const r = btn.getBoundingClientRect()
  const want = Math.min(320, props.options.length * 40 + 8)
  const below = window.innerHeight - r.bottom - GAP - 12
  const up = r.top - GAP - 12
  above.value = below < want && up > below
  const maxHeight = Math.max(120, Math.min(320, above.value ? up : below))
  pos.value = {
    left: r.left,
    top: above.value ? r.top - GAP : r.bottom + GAP,
    width: r.width,
    maxHeight,
  }
}

const show = () => {
  if (open.value) return
  active.value = selectedIndex.value
  place()
  open.value = true
  void nextTick(() => {
    // 列表比按钮宽时，别让它伸出窗口右边
    const list = listRef.value
    if (list) {
      const overflow = list.getBoundingClientRect().right - (window.innerWidth - 12)
      if (overflow > 0) pos.value = { ...pos.value, left: Math.max(12, pos.value.left - overflow) }
    }
    listRef.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  })
}

const hide = (refocus = true) => {
  if (!open.value) return
  open.value = false
  if (refocus) buttonRef.value?.focus({ preventScroll: true })
}

const pick = (index: number) => {
  const option = props.options[index]
  if (option) model.value = option.value
  hide()
}

const move = (to: number) => {
  const n = props.options.length
  if (!n) return
  active.value = Math.min(n - 1, Math.max(0, to))
  void nextTick(() => listRef.value?.children[active.value]?.scrollIntoView({ block: 'nearest' }))
}

const onButtonKeydown = (event: KeyboardEvent) => {
  const key = event.key
  if (!open.value) {
    if (key === 'Enter' || key === ' ' || ((key === 'ArrowDown' || key === 'ArrowUp') && event.altKey)) {
      event.preventDefault()
      show()
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault()
      const next = selectedIndex.value + (key === 'ArrowDown' ? 1 : -1)
      const option = props.options[Math.min(props.options.length - 1, Math.max(0, next))]
      if (option) model.value = option.value
    }
    return
  }
  if (key === 'Escape') {
    // 只收起下拉，不让外层的设置面板跟着关
    event.preventDefault()
    event.stopPropagation()
    hide()
  } else if (key === 'Tab') {
    hide(false)
  } else if (key === 'ArrowDown' || key === 'ArrowUp') {
    event.preventDefault()
    move(active.value + (key === 'ArrowDown' ? 1 : -1))
  } else if (key === 'Home' || key === 'End') {
    event.preventDefault()
    move(key === 'Home' ? 0 : props.options.length - 1)
  } else if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    pick(active.value)
  }
}

const onPointerDownOutside = (event: Event) => {
  const target = event.target as Node | null
  if (target && (buttonRef.value?.contains(target) || listRef.value?.contains(target))) return
  hide(false)
}
const onViewportChange = (event: Event) => {
  if (event.type === 'scroll' && listRef.value?.contains(event.target as Node)) return
  hide(false)
}

watch(open, (value) => {
  const method = value ? 'addEventListener' : 'removeEventListener'
  document[method]('pointerdown', onPointerDownOutside, true)
  window[method]('scroll', onViewportChange, true)
  window[method]('resize', onViewportChange)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDownOutside, true)
  window.removeEventListener('scroll', onViewportChange, true)
  window.removeEventListener('resize', onViewportChange)
})
</script>

<template>
  <div class="d-select no-select">
    <button ref="buttonRef" type="button" class="d-select-button" :class="{ 'is-open': open }" role="combobox"
      aria-haspopup="listbox" :aria-expanded="open" :aria-controls="id" :aria-label="ariaLabel"
      :aria-activedescendant="open ? `${id}-${active}` : undefined" @click="open ? hide() : show()"
      @keydown="onButtonKeydown">
      <span class="d-select-value">{{ current }}</span>
      <FluentIcon name="chevron_down" :size="16" class="d-select-chevron" />
    </button>
    <Transition name="d-select-list">
      <ul v-if="open" :id="id" ref="listRef" class="d-select-list" :class="{ 'is-above': above }" role="listbox"
        :style="{
          left: `${pos.left}px`,
          top: `${pos.top}px`,
          minWidth: `${pos.width}px`,
          maxHeight: `${pos.maxHeight}px`,
        }">
        <li v-for="(option, index) in options" :id="`${id}-${index}`" :key="String(option.value)" role="option"
          :aria-selected="index === selectedIndex" :class="{ 'is-active': index === active }"
          @pointerenter="active = index" @click="pick(index)">
          <span class="d-select-mark">
            <FluentIcon v-if="index === selectedIndex" name="checkmark" :size="16" />
          </span>
          <span class="d-select-label">{{ option.label }}</span>
        </li>
      </ul>
    </Transition>
  </div>
</template>

<style lang="scss" scoped>
@use '@/styles/variables' as *;

.d-select {
  position: relative;
  min-width: 0;
}

// 超椭圆圆角、细描边，聚焦时描边变成强调色。浅色和输入框同色；
// 深色跟次要按钮一样凸起来，底边连描边共 2px
.d-select-button {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  height: 36px;
  padding: 0 10px 0 13px;
  border: 0;
  outline: 1px solid var(--control-raised-border-color);
  outline-offset: -1px;
  border-radius: 15px;
  corner-shape: superellipse(1.5);
  background-color: var(--select-bg-color);
  box-shadow: inset 0 -2px 0 var(--select-under-color);
  color: var(--text-primary-color);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: default;
  transition:
    background-color 0.15s ease,
    box-shadow 0.05s ease,
    margin 0.05s ease,
    height 0.05s ease;

  &:hover {
    background-color: var(--button-secondary-hover-bg-color);
  }

  // 和次要按钮一样往下沉、变深
  &:active {
    margin-top: 2px;
    height: 34px;
    background-color: var(--button-secondary-active-bg-color);
    box-shadow: none;
  }

  &:focus-visible,
  &.is-open {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }
}

.d-select-value {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.d-select-chevron {
  color: var(--text-secondary-color);
  transition: transform 0.25s cubic-bezier(0.17, 0.84, 0.44, 1);

  .is-open & {
    transform: rotate(180deg);
  }
}

// 展开的列表：和右键菜单同样的底色、描边、阴影、毛玻璃和选项样式
.d-select-list {
  position: fixed;
  z-index: 1000;
  max-width: min(420px, calc(100vw - 24px));
  margin: 0;
  padding: 4px 0;
  overflow-y: auto;
  list-style: none;
  background-color: var(--context-menu-bg-color);
  border: 0.5px solid var(--search-border-color);
  border-radius: 20px;
  corner-shape: superellipse(1.5);
  box-shadow: var(--shadow-flyout);
  backdrop-filter: blur(10px);
  scrollbar-width: thin;

  &.is-above {
    transform: translateY(-100%);
  }

  li {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 2px 4px;
    padding: 8px 16px 8px 10px;
    border-radius: 15px;
    corner-shape: superellipse(1.5);
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary-color);
    white-space: nowrap;
    cursor: default;
    transition: all 0.08s ease;

    &.is-active {
      background-color: var(--context-menu-hover-bg-color);
    }

    &:active {
      background-color: var(--context-menu-hover-bg-color);
      margin: 2px 2px;
      transform: scale(0.94);
    }
  }
}

.d-select-mark {
  display: flex;
  flex: none;
  width: 16px;
  color: var(--accent-color);
}

.d-select-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

// 展开：和右键菜单一样从上方落下、边落边露出（0.275 秒，同一条曲线）
.d-select-list-enter-active {
  animation: d-select-drop 0.275s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.d-select-list-enter-active.is-above {
  animation-name: d-select-rise;
}

.d-select-list-leave-active {
  transition: opacity 0.1s ease;
}

.d-select-list-leave-to {
  opacity: 0;
}

@keyframes d-select-drop {
  from {
    translate: 0 -30px;
    clip-path: inset(30px -20% -20% -20%);
  }

  to {
    translate: 0 0;
    clip-path: inset(-10px -20% -20% -20%);
  }
}

@keyframes d-select-rise {
  from {
    translate: 0 30px;
    clip-path: inset(-20% -20% 30px -20%);
  }

  to {
    translate: 0 0;
    clip-path: inset(-20% -20% -10px -20%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .d-select-list-enter-active {
    animation: none;
  }
}
</style>
