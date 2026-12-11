<template>
  <div class="search-box-wrapper" @dragover.prevent="handleDragOver" @dragleave="handleDragLeave" @drop="handleDrop"
    :class="{ 'drag-over': isDragOver || uiStore.shortcutDragOverSearch }">
    <Transition name="chip-pop">
      <div v-if="uiStore.siteSearchContext" ref="chipRef" class="site-search-chip" @click="uiStore.clearSiteSearch()">
        <span class="chip-label">{{ uiStore.siteSearchContext.name }}</span>
        <span class="chip-close font-icon">&#xE711;</span>
      </div>
    </Transition>
    <!-- 补全的灰字：和输入框同样的字体和内边距，叠在输入框下面 -->
    <div v-if="ghostRest" class="search-ghost" :style="{ paddingLeft: chipPadding + 'px' }" aria-hidden="true">
      <span class="ghost-typed">{{ searchQuery }}</span><span class="ghost-rest">{{ ghostRest }}</span>
    </div>
    <input ref="searchInputRef" type="text" class="search-input"
      :style="{ paddingLeft: chipPadding + 'px', paddingRight: inputPaddingRight + 'px' }"
      :placeholder="uiStore.siteSearchContext ? '搜索...' : 'What are you looking for today?'" v-model="searchQuery"
      @keydown="handleKeydown" @input="handleInput" @keyup="updateCaret" @click="updateCaret" @focus="onFocus"
      @blur="onBlur" @compositionstart="composing = true" @compositionend="onCompositionEnd" />
    <div ref="hintRef" class="search-hint" :class="{ 'is-visible': hintVisible }" aria-live="polite">
      <template v-if="calcResult !== null">
        <span class="hint-calc">= {{ calcResult }}</span>
        <span class="hint-item"><kbd>↵</kbd>复制</span>
      </template>
      <template v-else>
        <span v-if="completion?.site" class="hint-item"><kbd>Tab</kbd>在 {{ completion.site.name }} 中搜索</span>
        <span v-if="activeShortcut" class="hint-item"><kbd>↵</kbd>打开</span>
      </template>
    </div>
    <div class="search-icons">
      <button class="btn btn--icon lens-action-icon" title="Search with Google Lens" @click="uiStore.openLensModal()">
        <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26" fill="none">
          <path
            d="M21.3083 24.3027C22.8456 24.3027 24.0917 23.0565 24.0917 21.5193C24.0917 19.982 22.8456 18.7358 21.3083 18.7358C19.7711 18.7358 18.5249 19.982 18.5249 21.5193C18.5249 23.0565 19.7711 24.3027 21.3083 24.3027Z"
            fill="currentColor" />
          <path
            d="M12.9581 18.7358C15.2639 18.7358 17.1332 16.8665 17.1332 14.5606C17.1332 12.2548 15.2639 10.3855 12.9581 10.3855C10.6522 10.3855 8.78296 12.2548 8.78296 14.5606C8.78296 16.8665 10.6522 18.7358 12.9581 18.7358Z"
            fill="currentColor" />
          <path
            d="M0.42041 19.9883C0.42041 23.1388 2.97594 25.6943 6.12642 25.6943H12.9458V22.9109L5.96985 22.8935C4.43897 22.8935 3.20383 21.4687 3.20383 19.7795V16.6482H0.42041V19.9883Z"
            fill="currentColor" />
          <path
            d="M25.4712 9.13301C25.4712 5.98253 22.9156 3.427 19.7652 3.427H16.425L19.9043 6.21042C21.4352 6.21042 22.6877 7.65258 22.6877 9.34177V14.5607H25.4712V9.13301Z"
            fill="currentColor" />
          <path
            d="M15.7292 0.643799H10.1624L8.07481 3.42722H6.12642C2.97594 3.42722 0.42041 5.98275 0.42041 9.13323V12.4733H3.20383V9.34198C3.20383 7.6528 4.45637 6.21064 5.98725 6.21064H19.9043L15.7292 0.643799Z"
            fill="currentColor" />
        </svg>
      </button>
      <button class="btn btn--icon search-action-icon font-icon" @click="performSearch" title="Search">
        
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, computed } from 'vue'
import { useUiStore } from '../stores/ui'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { findSiteSearchPattern } from '../data/siteSearch'
import { resolveInput } from '../utils/url'
import { searchWeb } from '../utils/search'
import { findCompletion } from '../utils/completion'
import { evaluateExpression } from '../utils/calc'

const emit = defineEmits<{ 'focus-grid': [] }>()

const uiStore = useUiStore()
const shortcutsStore = useShortcutsStore()
const toastStore = useToastStore()
const searchQuery = ref('')
const isDragOver = ref(false)
const searchInputRef = ref<HTMLInputElement | null>(null)
const chipRef = ref<HTMLElement | null>(null)
const hintRef = ref<HTMLElement | null>(null)
const chipPadding = ref(22)
const hintWidth = ref(0)

// --- 补全和算式 ---
const focused = ref(false)
const composing = ref(false) // 输入法组字中不补全
const dismissed = ref(false) // 按了 Esc、退格或 Delete，这次不再补全
const caretAtEnd = ref(true)

const completion = computed(() => {
  if (uiStore.siteSearchContext || composing.value) return null
  return findCompletion(searchQuery.value, shortcutsStore.shortcuts)
})
const activeShortcut = computed(() => (!dismissed.value && completion.value?.shortcut) || null)
const ghostRest = computed(() => {
  if (!focused.value || dismissed.value || !caretAtEnd.value || !completion.value) return ''
  return completion.value.rest
})
const calcResult = computed(() => (uiStore.siteSearchContext ? null : evaluateExpression(searchQuery.value)))
const hintVisible = computed(
  () => focused.value && (calcResult.value !== null || !!completion.value?.site || !!activeShortcut.value),
)
// 右边提示出现时，输入框的文字区域给它让位
const inputPaddingRight = computed(() => (hintVisible.value ? Math.max(hintWidth.value + 125, 115) : 115))

watch(
  [hintVisible, calcResult, completion, activeShortcut],
  async () => {
    await nextTick()
    hintWidth.value = hintRef.value?.offsetWidth ?? 0
  },
  { flush: 'post' },
)

// 补全命中的快捷方式，图标下亮一个小点
watch(
  () => (focused.value && activeShortcut.value ? activeShortcut.value.id : null),
  (id) => uiStore.setMatchedShortcut(id),
)

const updateCaret = () => {
  const input = searchInputRef.value
  if (!input) return
  caretAtEnd.value = input.selectionStart === input.value.length && input.selectionEnd === input.value.length
}

const handleInput = (event: Event) => {
  const inputType = (event as InputEvent).inputType ?? ''
  // 删除时不重新补全，免得删一个字又补回来
  dismissed.value = inputType.startsWith('delete')
  updateCaret()
}

const onCompositionEnd = () => {
  composing.value = false
  updateCaret()
}

const onFocus = () => {
  focused.value = true
  updateCaret()
}

const onBlur = () => {
  focused.value = false
}

// 当站内搜索模式激活时，自动聚焦输入框并计算 chip 宽度
watch(() => uiStore.siteSearchContext, async (ctx) => {
  if (ctx) {
    searchQuery.value = ''
    await nextTick()
    chipPadding.value = chipRef.value ? chipRef.value.offsetWidth + 20 : 22
    setTimeout(() => searchInputRef.value?.focus(), 0)
  } else {
    chipPadding.value = 22
  }
  dismissed.value = false
})

// --- 拖放搜索 ---
const handleDragOver = (event: DragEvent) => {
  event.preventDefault()
  isDragOver.value = true
}

const handleDragLeave = () => {
  isDragOver.value = false
}

const handleDrop = (event: DragEvent) => {
  event.preventDefault()
  isDragOver.value = false
  const shortcutId = event.dataTransfer?.getData('text/plain')
  if (!shortcutId) return
  const shortcut = shortcutsStore.shortcuts.find(s => s.id === shortcutId)
  if (!shortcut) return
  const matched = findSiteSearchPattern(shortcut.url)
  if (matched) {
    uiStore.activateSiteSearch({ name: matched.name, urlTemplate: matched.urlTemplate })
  }
}

const handleKeydown = (event: KeyboardEvent) => {
  // 输入法组字中的按键交给输入法
  if (event.isComposing || composing.value || event.keyCode === 229) return
  const plain = !event.ctrlKey && !event.metaKey && !event.altKey

  switch (event.key) {
    case 'Enter':
      event.preventDefault()
      performSearch()
      return
    case 'Tab':
      if (!plain || event.shiftKey) return
      if (calcResult.value !== null) {
        // 把结果填回去接着算
        event.preventDefault()
        searchQuery.value = calcResult.value
        return
      }
      if (completion.value?.site) {
        event.preventDefault()
        const site = completion.value.site
        uiStore.activateSiteSearch({ name: site.name, urlTemplate: site.urlTemplate })
      }
      return
    case 'ArrowRight':
      if (ghostRest.value && activeShortcut.value && plain && !event.shiftKey) {
        event.preventDefault()
        searchQuery.value = activeShortcut.value.name
      }
      return
    case 'Backspace':
    case 'Delete':
      if (ghostRest.value) {
        // 第一下只收起补全
        event.preventDefault()
        dismissed.value = true
        return
      }
      if (event.key === 'Backspace' && searchQuery.value === '' && uiStore.siteSearchContext) {
        uiStore.clearSiteSearch()
      }
      return
    case 'Escape':
      if (ghostRest.value) dismissed.value = true
      else if (uiStore.siteSearchContext) uiStore.clearSiteSearch()
      else if (searchQuery.value) searchQuery.value = ''
      else searchInputRef.value?.blur()
      return
    case 'ArrowDown':
      if (!searchQuery.value && !uiStore.siteSearchContext) {
        event.preventDefault()
        emit('focus-grid')
      }
      return
  }
}

const copyResult = (value: string) => {
  navigator.clipboard
    ?.writeText(value)
    .then(() => toastStore.show(`已复制 ${value}`, { duration: 2500 }))
    .catch(() => toastStore.show(`结果是 ${value}，没能写入剪贴板`))
}

const performSearch = () => {
  if (searchQuery.value.trim() === '') return

  // 站内搜索模式
  if (uiStore.siteSearchContext) {
    const url = uiStore.siteSearchContext.urlTemplate.replace('{query}', encodeURIComponent(searchQuery.value.trim()))
    searchQuery.value = ''
    uiStore.clearSiteSearch()
    window.location.href = url
    return
  }

  // 算式：复制结果，输入框保持不变
  if (calcResult.value !== null) {
    copyResult(calcResult.value)
    return
  }

  // 补全命中了快捷方式：直接打开
  if (activeShortcut.value) {
    const shortcut = activeShortcut.value
    uiStore.setActiveShortcut(shortcut.id)
    searchQuery.value = ''
    window.location.href = shortcut.url
    return
  }

  const resolved = resolveInput(searchQuery.value)
  searchQuery.value = ''
  if (resolved.kind === 'url') window.location.href = resolved.url
  else searchWeb(resolved.query)
}

defineExpose({
  focus: () => searchInputRef.value?.focus(),
})
</script>

<style lang="scss" scoped>
.search-box-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%; // 设计稿宽度
  height: 55px; // 设计稿高度
  background-color: var(--search-bg-color); // 设计稿背景色
  border-radius: 25px; // 设计稿圆角
  corner-shape: superellipse(1.5);
  box-shadow:
    0px 1px 4px 0px rgba(0, 0, 0, 0.12),
    0px 4px 16px 0px rgba(39, 49, 74, 0.1);
  padding: 0;
  position: relative;
  border: 0.5px solid var(--search-border-color); // 设计稿边框
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &.drag-over {
    border-color: var(--accent-color);
    box-shadow:
      0px 1px 4px 0px rgba(0, 0, 0, 0.12),
      0px 4px 16px 0px rgba(39, 49, 74, 0.1),
      0 0 0 2px var(--accent-color);
  }
}

.search-input {
  border-radius: inherit;
  corner-shape: inherit;
  padding-left: 22px;
  padding-right: 115px;
  flex-grow: 1;
  height: 55px;
  border: none;
  outline: none;
  font-family: var(--font-primary);
  background-color: transparent;
  font-size: 17px; // 设计稿字体大小
  font-weight: 500; // 设计稿字重
  color: var(--text-primary-color);
  border: 2px solid transparent;
  transition: border 0.08s ease-out, padding-left 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &::placeholder {
    color: var(--search-placeholder-color);
    font-weight: 400;
  }

  // 光标也用强调色，和“点”呼应
  caret-color: var(--accent-color);

  &:focus {
    border: 2px solid var(--accent-color);

    &::placeholder {
      color: transparent;
    }
  }
}

// 补全的灰字，盒模型和输入框一致才能对齐
.search-ghost {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  padding-right: 115px;
  border: 2px solid transparent;
  border-radius: inherit;
  font-family: var(--font-primary);
  font-size: 17px;
  font-weight: 500;
  white-space: pre;
  overflow: hidden;
  pointer-events: none;

  .ghost-typed {
    color: transparent;
  }

  .ghost-rest {
    color: var(--search-placeholder-color);
  }
}

// 输入框右侧的按键提示
.search-hint {
  position: absolute;
  right: 112px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-secondary-color);
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;

  &.is-visible {
    opacity: 1;
  }

  .hint-item {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .hint-calc {
    font-size: 16px;
    font-weight: 600;
    color: var(--text-primary-color);
  }

  kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    height: 20px;
    padding: 0 6px;
    border-radius: 6px;
    border: 0.5px solid var(--search-border-color);
    background: var(--search-suggestion-hover-bg-color);
    font-family: var(--font-primary);
    font-size: 11px;
    font-weight: 600;
    color: var(--text-primary-color);
  }
}

.search-icons {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  /* 垂直居中 */
  right: 13px;
  display: flex;
  align-items: center;
  gap: 4px; // 图标间距
}

.lens-action-icon {
  corner-shape: round;
  color: var(--text-primary-color); // 使用 CSS 变量
  background: none;
  border: none;
  width: 46px; // 增大点击区域
  height: 46px;
  cursor: pointer;
  display: flex; // To center the SVG if needed
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  transition: background-color 0.15s ease-out;

  svg {
    width: 22px; // Match search-action-icon font-size visually
    height: 22px;

    path {
      fill: var(--text-primary-color);
    }
  }

  &:hover {
    background-color: var(--search-suggestion-hover-bg-color); // 微妙的 hover 背景
  }

  &:active {
    background-color: var(--search-suggestion-active-bg-color); // 微妙的 active 背景
  }
}

.search-action-icon {
  corner-shape: round;
  color: var(--text-primary-color); // 使用 CSS 变量
  font-size: 23px; // 设计稿字体大小
  font-weight: 590; // 设计稿字重
  background: none;
  border: none;
  width: 46px; // 增大点击区域
  height: 46px;
  cursor: pointer;
  border-radius: 50%;
  transition: background-color 0.15s ease-out;

  &:hover {
    background-color: var(--search-suggestion-hover-bg-color); // 微妙的 hover 背景
  }

  &:active {
    background-color: var(--search-suggestion-active-bg-color); // 微妙的 active 背景
  }
}

.site-search-chip {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 8px 5px 12px;
  background-color: var(--accent-color);
  color: var(--button-primary-text-color);
  border-radius: 14px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 0.15s ease, transform 0.15s ease;

  &:hover {
    opacity: 0.85;
  }

  &:active {
    transform: translateY(-50%) scale(0.95);
  }

  .chip-close {
    font-size: 10px;
    line-height: 1;
  }
}

// Chip 弹出 / 消失动画
.chip-pop-enter-active {
  transition: all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.chip-pop-leave-active {
  transition: all 0.15s cubic-bezier(0.4, 0, 1, 1);
}

.chip-pop-enter-from {
  opacity: 0;
  transform: translateY(-50%) scale(0.6) translateX(-8px);
}

.chip-pop-leave-to {
  opacity: 0;
  transform: translateY(-50%) scale(0.6) translateX(-8px);
}
</style>
