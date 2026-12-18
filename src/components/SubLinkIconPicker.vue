<template>
  <button ref="triggerRef" type="button" class="icon-trigger" :class="{ 'is-open': open }"
    :title="`图标：${modelValue ? subLinkIconLabel(modelValue) : '自动'}（点一下更换）`" aria-haspopup="dialog"
    :aria-expanded="open" aria-label="选择图标" @click="toggle">
    <SubLinkIcon :name="shown" />
  </button>
  <!-- 放进浏览器的顶层（popover），才能盖在对话框上面，也不会被对话框的滚动区域裁掉 -->
  <div ref="panelRef" popover="manual" class="icon-picker" :style="panelStyle" role="dialog" aria-label="选择图标"
    @keydown="onKeydown" @focusout="onFocusOut" @toggle="onToggle">
    <div class="search">
      <FluentIcon name="search" :size="16" class="search-icon" />
      <input ref="searchRef" v-model="query" type="text" class="search-input" placeholder="搜索图标，中英文都行"
        aria-label="搜索图标" spellcheck="false" autocomplete="off" />
    </div>
    <button ref="autoRef" type="button" class="auto-option" :class="{ 'is-selected': !modelValue }"
      :aria-pressed="!modelValue" @click="pick(undefined)">
      <FluentIcon name="sparkle" :size="20" />
      <span>自动</span>
      <span class="auto-preview">按名称和网址配：</span>
      <SubLinkIcon :name="guessed" class="auto-guess" />
    </button>
    <div v-if="open" ref="gridRef" class="icon-grid" role="listbox" aria-label="图标">
      <button v-for="(name, index) in results" :key="name" :ref="(el) => setCell(el, index)" type="button"
        role="option" class="icon-cell" :class="{ 'is-selected': modelValue === name }"
        :aria-selected="modelValue === name" :title="subLinkIconLabel(name)" :aria-label="subLinkIconLabel(name)"
        :tabindex="index === focusIndex ? 0 : -1" @click="pick(name)" @focus="focusIndex = index">
        <SubLinkIcon :name="name" />
      </button>
      <p v-if="!results.length" class="empty">没有找到“{{ query.trim() }}”</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from './FluentIcon.vue'
import SubLinkIcon from './SubLinkIcon.vue'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { guessSubLinkIcon, searchSubLinkIcons, subLinkIconLabel } from '../data/subLinkIcons'

const props = defineProps<{ modelValue?: string; name: string; url: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string | undefined] }>()

const COLUMNS = 8

const triggerRef = ref<HTMLButtonElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const searchRef = ref<HTMLInputElement | null>(null)
const autoRef = ref<HTMLButtonElement | null>(null)
const gridRef = ref<HTMLElement | null>(null)
const cells: HTMLButtonElement[] = []
const setCell = (el: unknown, index: number) => {
  if (el instanceof HTMLButtonElement) cells[index] = el
}

const open = ref(false)
const panelStyle = ref<Record<string, string>>({})
const focusIndex = ref(0)
const query = ref('')
const results = computed(() => searchSubLinkIcons(query.value))

// 换了搜索词，回到第一个结果
watch(results, () => {
  focusIndex.value = 0
  cells.length = 0
  gridRef.value?.scrollTo({ top: 0 })
})

const guessed = computed(() => guessSubLinkIcon({ name: props.name, url: props.url }))
const shown = computed(() => props.modelValue ?? guessed.value)

// 面板贴着按钮下方，放不下就翻到上方；左右不超出窗口
const place = () => {
  const trigger = triggerRef.value
  const panel = panelRef.value
  if (!trigger || !panel) return
  const rect = trigger.getBoundingClientRect()
  const width = panel.offsetWidth
  const height = panel.offsetHeight
  const gap = 6
  const margin = 8
  let top = rect.bottom + gap
  if (top + height > window.innerHeight - margin && rect.top - gap - height >= margin) top = rect.top - gap - height
  const left = Math.min(Math.max(margin, rect.left - 6), window.innerWidth - width - margin)
  panelStyle.value = { top: `${Math.round(top)}px`, left: `${Math.round(left)}px` }
}

const show = async () => {
  const panel = panelRef.value
  if (!panel || open.value) return
  query.value = ''
  panel.showPopover()
  place()
  window.addEventListener('pointerdown', onWindowPointerDown, true)
  window.addEventListener('resize', closePanel)
  window.addEventListener('scroll', onScroll, true)
  await nextTick()
  // 打开就能打字搜索；选过的图标滚到看得见的地方
  const selected = props.modelValue ? results.value.indexOf(props.modelValue) : -1
  focusIndex.value = Math.max(0, selected)
  cells[selected]?.scrollIntoView({ block: 'center' })
  searchRef.value?.focus()
}

const hide = (returnFocus = false) => {
  const panel = panelRef.value
  if (panel && open.value) panel.hidePopover()
  if (returnFocus === true) triggerRef.value?.focus()
}

const closePanel = () => hide()

const toggle = () => (open.value ? hide() : void show())

const onToggle = (event: Event) => {
  open.value = (event as ToggleEvent).newState === 'open'
  if (!open.value) cleanup()
}

const cleanup = () => {
  window.removeEventListener('pointerdown', onWindowPointerDown, true)
  window.removeEventListener('resize', closePanel)
  window.removeEventListener('scroll', onScroll, true)
}

const onWindowPointerDown = (event: PointerEvent) => {
  const target = event.target as Node | null
  if (target && (panelRef.value?.contains(target) || triggerRef.value?.contains(target))) return
  hide()
}

// 对话框内容滚动时按钮会移开，面板跟着关掉；面板自己不滚动
const onScroll = (event: Event) => {
  if (event.target instanceof Node && panelRef.value?.contains(event.target)) return
  closePanel()
}

const onFocusOut = (event: FocusEvent) => {
  const next = event.relatedTarget as Node | null
  if (next && (panelRef.value?.contains(next) || triggerRef.value?.contains(next))) return
  if (next) hide()
}

const pick = (name: string | undefined) => {
  emit('update:modelValue', name)
  hide(true)
}

const moveFocus = (index: number) => {
  if (!results.value.length) return
  focusIndex.value = Math.min(Math.max(0, index), results.value.length - 1)
  cells[focusIndex.value]?.focus()
}

const onKeydown = (event: KeyboardEvent) => {
  // Esc 只关面板，不让它关掉整个对话框
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    hide(true)
    return
  }
  const active = document.activeElement
  // 搜索框：↓ 到“自动”，回车直接选第一个结果
  if (active === searchRef.value) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      autoRef.value?.focus()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (results.value[0]) pick(results.value[0])
    }
    return
  }
  const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS }
  if (!(event.key in step) && event.key !== 'Home' && event.key !== 'End') return
  event.preventDefault()
  if (active === autoRef.value) {
    if (event.key === 'ArrowUp') searchRef.value?.focus()
    else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') moveFocus(focusIndex.value)
    return
  }
  const index = cells.indexOf(active as HTMLButtonElement)
  if (index < 0) return
  if (event.key === 'Home') return moveFocus(0)
  if (event.key === 'End') return moveFocus(results.value.length - 1)
  if (event.key === 'ArrowUp' && index < COLUMNS) {
    autoRef.value?.focus()
    return
  }
  moveFocus(index + step[event.key]!)
}

onUnmounted(cleanup)
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

// 名称输入框左边的小按钮，位置和其他输入框的图标一样
.icon-trigger {
  position: absolute;
  top: 50%;
  left: 6px;
  z-index: 1;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-primary-color);
  cursor: default;
  transform: translateY(-50%);
  transition:
    background-color 0.1s ease,
    transform 0.1s ease;

  &:hover,
  &.is-open {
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

// 面板的外观和右键菜单一样
.icon-picker {
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 6px;
  width: max-content;
  border: 0.5px solid var(--search-border-color);
  border-radius: 20px;
  corner-shape: superellipse(1.5);
  background-color: var(--context-menu-bg-color);
  box-shadow: var(--shadow-flyout);
  backdrop-filter: blur(10px);
  color: var(--text-primary-color);
  overflow: visible;

  &:popover-open {
    animation: picker-in 0.16s cubic-bezier(0.17, 0.84, 0.44, 1);
  }
}

@keyframes picker-in {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.98);
  }
}

.search {
  position: relative;
  margin-bottom: 4px;

  .search-icon {
    position: absolute;
    top: 50%;
    left: 12px;
    transform: translateY(-50%);
    color: var(--text-secondary-color);
    pointer-events: none;
  }
}

// 和其他输入框同一套颜色，小一号
.search-input {
  width: 100%;
  height: 36px;
  padding: 0 12px 0 36px;
  border: 0.5px solid var(--search-border-color);
  border-radius: 13px;
  corner-shape: superellipse(1.5);
  background-color: var(--search-bg-color);
  color: var(--text-primary-color);
  font: inherit;
  font-size: 14px;
  outline: none;

  &::placeholder {
    color: var(--text-secondary-color);
  }

  &:focus-visible {
    border-color: var(--accent-color);
    box-shadow: 0 0 0 1px var(--accent-color);
  }
}

.auto-option {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  margin-bottom: 4px;
  padding: 8px 12px;
  border: none;
  border-radius: 15px;
  corner-shape: superellipse(1.5);
  background: transparent;
  color: var(--text-primary-color);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  cursor: default;

  .auto-preview {
    margin-left: auto;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--text-secondary-color);
  }

  .auto-guess {
    color: var(--text-secondary-color);
  }
}

.icon-grid {
  display: grid;
  grid-template-columns: repeat(8, 36px);
  grid-auto-rows: 36px;
  gap: 4px;
  height: 284px; // 7 行，搜索时高度不跳
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.empty {
  grid-column: 1 / -1;
  align-self: center;
  margin: 0;
  text-align: center;
  font-size: 13px;
  color: var(--text-secondary-color);
}

.icon-cell {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 12px;
  corner-shape: superellipse(1.5);
  background: transparent;
  color: var(--text-primary-color);
  cursor: default;
  transition:
    background-color 0.08s ease,
    transform 0.08s ease;
}

.auto-option,
.icon-cell {
  &:hover {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:active {
    transform: scale(0.94);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }

  // 当前选中的：强调色淡底，和其他选中状态一致
  &.is-selected {
    background-color: rgba(var(--accent-color-rgb), 0.12);
    color: var(--accent-color);

    .auto-guess {
      color: var(--accent-color);
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .icon-picker:popover-open {
    animation: none;
  }
}
</style>
