<template>
  <div ref="wrapperRef" class="search-box-wrapper" @dragover="handleDragOver" @dragleave="handleDragLeave" @drop="handleDrop"
    :class="{ 'drag-over': isDragOver || textOver || uiStore.shortcutDragOverSearch, 'has-popup': listVisible || jsonVisible }">
    <!-- 站内搜索标签：可以叠几个，点一下去掉那一个 -->
    <TransitionGroup ref="chipsRef" tag="div" name="chip-pop" class="site-search-chips no-select"
      :class="{ 'is-crowded': uiStore.siteSearches.length > 2 }" @before-leave="pinLeavingChip" @leave="leaveChip">
      <div v-for="site in uiStore.siteSearches" :key="site.urlTemplate" class="site-search-chip"
        :class="{ 'is-morph-target': uiStore.morphingSite === site.urlTemplate }" :data-site="site.urlTemplate"
        :title="uiStore.siteSearches.length > 2 ? site.name : undefined" @click="removeChip(site.urlTemplate)">
        <span class="chip-label">{{ site.name }}</span>
        <FluentIcon name="dismiss" :size="12" class="chip-close" />
      </div>
    </TransitionGroup>
    <!-- 补全的灰字：和输入框同样的字体和内边距，叠在输入框下面 -->
    <div v-if="ghost" class="search-ghost no-autospace" :style="{ paddingLeft: chipPadding + 'px' }" aria-hidden="true">
      <span class="ghost-typed">{{ text }}</span><span class="ghost-rest">{{ ghost }}</span>
    </div>
    <!-- 占位文字动画打开时，占位文字由这一层画（输入框自己的占位文字透明），好让它收成光标 -->
    <div v-if="morphOn" class="search-placeholder no-autospace" :class="{ 'is-hidden': !morphShown, 'is-animating': morph.animating.value }"
      :style="{ paddingLeft: chipPadding + 'px', paddingRight: inputPaddingRight + 'px' }" aria-hidden="true">
      <span class="ph-inner">
        <span ref="phTextRef" class="ph-text">{{ morphText }}</span>
        <span ref="phCaretRef" class="ph-caret"></span>
      </span>
    </div>
    <input ref="searchInputRef" type="text" class="search-input" role="combobox" aria-autocomplete="list"
      :class="{ 'ph-custom': morphOn, 'caret-hidden': morphOn && morph.animating.value }"
      :aria-expanded="listVisible" :aria-controls="LIST_ID"
      :aria-activedescendant="listVisible && selected >= 0 ? `${LIST_ID}-${selected}` : undefined"
      :style="{ paddingLeft: chipPadding + 'px', paddingRight: inputPaddingRight + 'px' }"
      :placeholder="placeholderText" @keydown="box.onKeydown" @input="box.onInput" @keyup="box.onCaret" @click="box.onCaret"
      @focus="box.onFocus" @mousedown.left="box.onPress" @blur="onBlur" @compositionstart="box.onCompositionStart"
      @compositionend="box.onCompositionEnd" @dragstart="ownDrag = true" @dragend="ownDrag = false" />
    <SearchHint ref="hintRef" :visible="hintVisible" :smart="smart" :pick="state.pick" :extra-site="extraSiteHint?.name" :tabs="tabsHint"
      :keyword="keywordHint" :site="completion?.site?.name" :opens="opensHint" :qr="!!qrTarget" :compact="fit.compact.value"
      :room="fit.room.value" @copy="box.copy" />
    <!-- 剪贴板里正好是个网址：在输入框右侧轻轻提示一下 -->
    <Transition name="clip-fade">
      <div v-if="clipVisible" class="clip-link" :title="clip.link.value ?? ''">
        <button type="button" class="clip-open" @mousedown.prevent @click="box.openClip()">
          <FluentIcon name="link" :size="16" />打开刚复制的链接
          <span class="clip-host no-autospace">{{ clipShort }}</span>
        </button>
        <button type="button" class="clip-close" aria-label="不用了" title="不用了" @mousedown.prevent
          @click="clip.dismiss()"><FluentIcon name="dismiss" :size="12" /></button>
      </div>
    </Transition>
    <QrPopover v-if="qrOpen && qrTarget" :href="qrTarget" :anchor="wrapperRef" />
    <!-- 地址栏式推荐 -->
    <SuggestionList :rows="rows" :selected="selected" :query="typed" :visible="listVisible" :list-id="LIST_ID"
      :popup-style="popupStyle" @pick="(row, newTab) => box.openRow(row, newTab)" @remove="box.removeRow"
      @press="holdFocus" @release="releaseFocus" :offer="siteOffer"
      @accept-offer="box.acceptOffer" @decline-offer="box.declineOffer" />
    <!-- 粘贴的 JSON 就地格式化（挂到 body 上，页面容器会裁掉超出的部分） -->
    <Teleport to="body">
    <Transition name="suggest-pop">
      <div v-if="jsonVisible && smart?.kind === 'json' && smart.result.ok" class="json-preview" :style="popupStyle"
        @mousedown.prevent>
        <pre>{{ smart.result.pretty }}</pre>
        <div class="json-actions">
          <button type="button" class="btn btn--secondary" @click="box.copy(smart.result.minified, '已复制压缩的 JSON')">复制压缩</button>
          <button type="button" class="btn btn--primary" @click="box.copy(smart.result.pretty, '已复制格式化的 JSON')">复制格式化</button>
        </div>
      </div>
    </Transition>
    </Teleport>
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
      <button class="btn btn--icon search-action-icon" @click="box.submit" title="Search">
        <FluentIcon name="search" :size="24" filled />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
// 搜索框的界面：画出来、量尺寸、播动画、接鼠标和拖放。
// 打字、补全、推荐、每个键做什么都在 composables/useSearchBox.ts
import FluentIcon from './FluentIcon.vue'
import { ref, watch, nextTick, computed, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { useUiStore } from '../stores/ui'
import { useSettingsStore } from '../stores/settings'
import { shortLink } from '../utils/linkText'
import { boxSpot } from '../open/spot'
import { useClipboardLink } from '../composables/useClipboardLink'
import { useSearchBox } from '../composables/useSearchBox'
import { useHintFit } from '../composables/useHintFit'
import { useAnchoredPopup } from '../composables/useAnchoredPopup'
import { usePlaceholderMorph } from '../composables/usePlaceholderMorph'
import SearchHint from './SearchHint.vue'
import SuggestionList from './SuggestionList.vue'
import { SUGGESTION_DRAG_TYPE } from '../utils/suggest/rank'
import { focusRequested } from '../utils/focusTakeover'
import { isTextDrag } from '../utils/textDrag'
// 二维码库只在按 Tab 时才加载，不拖慢新标签页打开
const QrPopover = defineAsyncComponent(() => import('./QrPopover.vue'))

// textOver：页面上正拖着一段文字，松手会放进这里
defineProps<{ textOver?: boolean }>()
const emit = defineEmits<{ 'focus-grid': [] }>()

const uiStore = useUiStore()
const settingsStore = useSettingsStore()
const isDragOver = ref(false)
const searchInputRef = ref<HTMLInputElement | null>(null)
const chipsRef = ref<{ $el: HTMLElement } | null>(null)
const wrapperRef = ref<HTMLElement | null>(null)
const hintRef = ref<InstanceType<typeof SearchHint> | null>(null)
const LIST_ID = 'dotab-suggestions'

const clip = useClipboardLink()
const clipShort = computed(() => (clip.link.value ? shortLink(clip.link.value, 28) : ''))

const box = useSearchBox({
  port: {
    value: () => searchInputRef.value?.value ?? '',
    caret: () => ({ start: searchInputRef.value?.selectionStart ?? 0, end: searchInputRef.value?.selectionEnd ?? 0 }),
    write(text, caret) {
      const el = searchInputRef.value
      if (!el) return
      const changed = el.value !== text
      if (changed) el.value = text
      // 没有焦点时不动选区
      if (document.activeElement !== el) return
      if (changed || el.selectionStart !== caret.start || el.selectionEnd !== caret.end) el.setSelectionRange(caret.start, caret.end)
    },
    blur: () => searchInputRef.value?.blur(),
  },
  clip,
  focusGrid: () => emit('focus-grid'),
  spots: {
    row: (index) => boxSpot(document.getElementById(`${LIST_ID}-${index}`), { glyph: '.row-icon > *' }),
    clip: () => boxSpot(wrapperRef.value?.querySelector('.clip-open'), { glyph: '.fluent-icon' }),
  },
})

// 在搜索框里打字时（光标在里面、已经打了字），背景下面清楚的那段也蒙上一层轻模糊，候选列表更好读；
// 只是光标停在空的搜索框里不算，壁纸平时总有清楚的部分（样式在 PageBackdrop）
watch(
  () => box.focused.value && !!box.text.value,
  (on) => document.documentElement.classList.toggle('is-search-focus', on),
  { immediate: true },
)
onUnmounted(() => document.documentElement.classList.remove('is-search-focus'))
const {
  state, text, typed, focused, ghost, completion, keywordHint, extraSiteHint, tabsHint, opensHint, hintVisible, smart, qrTarget,
  qrOpen, rows, selected, listVisible, jsonVisible, clipVisible, siteOffer,
} = box

const popupStyle = useAnchoredPopup(
  wrapperRef,
  computed(() => listVisible.value || jsonVisible.value),
)

// 标签占掉的左边、提示占掉的右边，输入框的文字给它们让位
const chipPadding = ref(22)
const fit = useHintFit({
  hint: () => hintRef.value?.$el ?? null,
  wrapper: wrapperRef,
  input: searchInputRef,
  left: chipPadding,
  // 这些变了提示的宽度可能就变
  sources: [hintVisible, smart, completion, keywordHint, extraSiteHint, tabsHint, opensHint, () => state.value.pick.color, () => state.value.pick.media, text],
})
const inputPaddingRight = computed(() => (hintVisible.value ? Math.max(fit.width.value + 125, 115) : 115))
// 提示出现时占位文字不要和它叠在一起
const placeholderText = computed(() => {
  if (uiStore.siteSearchContext) return '搜索...'
  return clipVisible.value ? '' : 'What are you looking for today?'
})

// --- 占位文字收成光标（实验，设置 → 外观 → 占位文字动画）---
const phTextRef = ref<HTMLElement | null>(null)
const phCaretRef = ref<HTMLElement | null>(null)
const morphOn = computed(() => settingsStore.placeholderFade)
// 最后一次显示过的占位文字：清空提示时文字不在了也能把动画播完
const morphText = ref(placeholderText.value)
watch(placeholderText, (text) => {
  if (text) morphText.value = text
})
// 框里有字、或者没有占位文字（比如提示“打开刚复制的链接”）时整层藏起来，和原生占位文字一样
const morphShown = computed(() => !text.value && !!placeholderText.value)
const morph = usePlaceholderMorph({
  mode: () => (settingsStore.placeholderFade ? 'fade' : 'off'),
  text: phTextRef,
  caret: phCaretRef,
  input: searchInputRef,
})
watch(focused, (on) => {
  if (!morphOn.value) return
  // 框里有字时占位文字本来就不显示：不演，免得真光标被藏一下
  if (!morphShown.value) morph.jumpTo(on ? 1 : 0)
  else if (on) morph.collapse()
  else morph.expand()
})
// 框里有字以后不用再演：光标在框里就停在收好的样子，不在就还原（之后清空时占位文字直接在）
watch(morphShown, (shown) => {
  if (!morphOn.value) return
  if (!shown) morph.jumpTo(focused.value ? 1 : 0)
  else if (!focused.value) morph.jumpTo(0)
})
onUnmounted(() => morph.stop())
watch(morphOn, (on) => {
  if (!on) morph.stop()
  else void nextTick(() => morph.jumpTo(focused.value ? 1 : 0))
})

// 设置里打开了“光标进搜索框”，并且这一页是换过来的新标签页：直接把光标放进来
onMounted(() => {
  if (focusRequested()) searchInputRef.value?.focus({ preventScroll: true })
})

// 按住推荐行（可能要拖走）时输入框会失焦，这段时间列表照常显示，松手后把焦点和选区还回去
let held: { start: number | null; end: number | null } | null = null
const holdFocus = () => {
  const el = searchInputRef.value
  if (!el) return
  held = { start: el.selectionStart, end: el.selectionEnd }
  window.addEventListener('mouseup', () => releaseFocus(false), { once: true, capture: true })
}
const releaseFocus = (dropped: boolean) => {
  if (!held) return
  const sel = held
  held = null
  const el = searchInputRef.value
  // 拖去加了快捷方式就收起列表；否则回到输入框接着打
  if (dropped || !el) {
    onBlur()
    return
  }
  setTimeout(() => {
    if (document.activeElement === el) return
    el.focus({ preventScroll: true })
    if (sel.start !== null && sel.end !== null) el.setSelectionRange(sel.start, sel.end)
  }, 0)
}
const onBlur = () => {
  if (!held) box.onBlur()
}

// --- 站内搜索标签 ---
// 标签变了就重新量标签那一排的宽度，输入框的文字从它右边开始
const measureChips = async () => {
  await nextTick()
  const row = chipsRef.value?.$el
  if (!row || uiStore.siteSearches.length === 0) {
    chipPadding.value = 22
    return
  }
  // 正在退场的标签不算（它已经脱离排版）
  let right = 0
  for (const el of Array.from(row.children) as HTMLElement[]) {
    if (el.classList.contains('chip-pop-leave-active')) continue
    right = Math.max(right, el.offsetLeft + el.offsetWidth)
  }
  chipPadding.value = right ? right + 22 : 22
}
watch(() => uiStore.siteSearches.length, measureChips)
watch(
  () => uiStore.siteSearchPing,
  () => {
    setTimeout(() => searchInputRef.value?.focus(), 0)
  },
)

// 退场的标签钉在原地，旁边的标签平滑挪过去补位
const pinLeavingChip = (el: Element) => {
  const chip = el as HTMLElement
  chip.style.left = chip.offsetLeft + 'px'
  chip.style.top = chip.offsetTop + 'px'
  chip.style.width = chip.offsetWidth + 'px'
}

// 按站认标签，不按位置：别的标签正在退场、挪位时点下去也不会点错
const removeChip = (urlTemplate: string) => {
  const index = uiStore.siteSearches.findIndex((site) => site.urlTemplate === urlTemplate)
  if (index !== -1) uiStore.removeSiteSearch(index)
  searchInputRef.value?.focus()
}

// 退场用脚本动画：鼠标还停在标签上时，悬停的半透明和按下的缩小会盖过 CSS 的退场样式，
// 标签缩一下就停在原地，等兜底超时才消失。脚本动画不受这些状态影响，播完立刻收掉
const leaveChip = (el: Element, done: () => void) => {
  const chip = el as HTMLElement
  chip.style.pointerEvents = 'none'
  if (typeof chip.animate !== 'function') return done()
  let finished = false
  const finish = () => {
    if (finished) return
    finished = true
    done()
  }
  chip
    .animate(
      [
        { opacity: getComputedStyle(chip).opacity, transform: getComputedStyle(chip).transform },
        { opacity: 0, transform: 'scale(0.6) translateX(-8px)' },
      ],
      { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    )
    .finished.then(finish, finish)
  setTimeout(finish, 250)
}

// --- 拖放搜索 ---
// 拖的是框里自己选中的字：浏览器会把它挪过去，这里不管
const ownDrag = ref(false)

const handleDragOver = (event: DragEvent) => {
  if (ownDrag.value) return
  event.preventDefault()
  if (event.dataTransfer && isTextDrag(event.dataTransfer.types)) event.dataTransfer.dropEffect = 'copy'
  isDragOver.value = true
}

const handleDragLeave = () => {
  isDragOver.value = false
}

// 拖进来的文字或链接放进搜索框，等你按回车。拖到页面别处的文字也由页面交到这里
const takeDrop = (text: string, link: boolean) => {
  if (!text.trim()) return
  searchInputRef.value?.focus({ preventScroll: true })
  box.drop(text, link)
}

// 图片交给页面去识图；快捷方式自己拖到搜索框上由拖动排序那边处理，不会到这里
const handleDrop = (event: DragEvent) => {
  isDragOver.value = false
  if (ownDrag.value) return
  const dt = event.dataTransfer
  if (!dt) return
  const types = Array.from(dt.types)
  // 推荐拖起来又放回搜索框：什么都不做（别加成快捷方式）
  if (types.includes(SUGGESTION_DRAG_TYPE)) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  if (types.includes('Files')) return
  event.preventDefault()
  const link = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((line) => line && !line.startsWith('#'))
  takeDrop(link ?? dt.getData('text/plain'), link !== undefined)
}

defineExpose({
  focus: () => searchInputRef.value?.focus(),
  dropText: (text: string) => takeDrop(text, false),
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
    var(--shadow-contact),
    var(--shadow-ambient);
  padding: 0;
  position: relative;
  border: 0.5px solid var(--search-border-color); // 设计稿边框
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  // 推荐列表展开时盖在图标上面
  &.has-popup {
    z-index: 20;
  }

  &.drag-over {
    border-color: var(--accent-color);
    box-shadow:
      var(--shadow-contact),
      var(--shadow-ambient),
      0 0 0 2px var(--accent-color);
  }
}

.search-input {
  border-radius: inherit;
  corner-shape: inherit;
  padding-left: 22px;
  padding-right: 115px;
  flex: 1 1 0;
  // 提示很宽时右内边距跟着变大，不写这两行输入框会被撑得比搜索框还宽，蓝色外框就跑出去了
  min-width: 0;
  width: 0;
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

// 占位文字动画打开时：输入框自己的占位文字透明，由 .search-placeholder 画同样的字
.search-input.ph-custom::placeholder {
  color: transparent;
}

// 收成光标的过程中藏起真光标，用 .ph-caret 代替
.search-input.caret-hidden {
  caret-color: transparent;
}

// 盒模型和输入框一致（2px 边框 + 同样的左右内边距），字的位置才和原生占位文字重合
.search-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  border: 2px solid transparent;
  border-radius: inherit;
  font-family: var(--font-primary);
  font-size: 17px;
  font-weight: 400;
  color: var(--search-placeholder-color);
  white-space: pre;
  overflow: hidden;
  pointer-events: none;
  transition: padding-left 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &.is-hidden {
    visibility: hidden;
  }

  .ph-inner {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-width: 0;
  }

  .ph-text {
    display: inline-block;
    line-height: normal;
    transform-origin: left center;
  }

  // 假光标：在文字开头，和真光标同样的位置、粗细和颜色
  .ph-caret {
    position: absolute;
    left: 0;
    top: 50%;
    width: 1px;
    height: 20px;
    translate: 0 calc(-50% + 0.5px); // 真光标比正中低半个像素
    background-color: var(--accent-color);
    opacity: 0;
    visibility: hidden;
  }

  &.is-animating .ph-caret {
    visibility: visible;
  }

  // 动画时盖在原句上、按字拆开的那层（由脚本生成，所以用 :deep）
  :deep(.ph-glyphs) {
    position: absolute;
    inset: 0;
    line-height: normal;
  }

  :deep(.ph-glyph) {
    position: absolute;
    top: 0;
    transform-origin: left center;
    will-change: transform, opacity;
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

// 剪贴板里正好是个网址：盖在占位文字的位置
.clip-link {
  position: absolute;
  right: 112px;
  left: 22px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 2px;
  pointer-events: none;

  button {
    pointer-events: auto;
    border: none;
    background: transparent;
    font-family: inherit;
    color: var(--text-secondary-color);
    cursor: default;
    transition: background-color 0.12s ease, color 0.12s ease, transform 0.08s ease;
  }

  .clip-open:focus-visible,
  .clip-close:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }

  .clip-open {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    height: 33px;
    padding: 0 12px 0 10px;
    margin-left: -10px;
    border-radius: 14px;
    corner-shape: superellipse(1.5);
    font-size: 14px;
    font-weight: 500;

    .fluent-icon {
      color: var(--accent-color);
    }

    .clip-host {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 400;
      opacity: 0.75;
    }

    &:hover {
      background-color: var(--context-menu-hover-bg-color);
      color: var(--text-primary-color);
    }

    &:active {
      transform: scale(0.97);
    }
  }

  .clip-close {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    opacity: 0.7;

    &:hover {
      opacity: 1;
      background-color: var(--context-menu-hover-bg-color);
    }
  }
}

.clip-fade-enter-active,
.clip-fade-leave-active {
  transition: opacity 0.18s ease;
}

.clip-fade-enter-from,
.clip-fade-leave-to {
  opacity: 0;
}

// 粘贴的 JSON：和推荐列表同样的材质，等宽字体
.json-preview {
  position: fixed; // top、left、width 由 useAnchoredPopup 给出
  z-index: 40;
  overflow: auto;
  padding: 6px;
  background-color: var(--context-menu-bg-color);
  border-radius: 20px;
  corner-shape: superellipse(1.5);
  border: 0.5px solid var(--search-border-color);
  box-shadow: var(--shadow-flyout);
  backdrop-filter: blur(10px);

  pre {
    margin: 0;
    max-height: min(360px, 50vh);
    overflow: auto;
    padding: 10px 14px;
    font-family: ui-monospace, 'Cascadia Code', 'SF Mono', Consolas, monospace;
    font-size: 12.5px;
    line-height: 1.55;
    color: var(--text-primary-color);
    white-space: pre;
    user-select: text;
  }

  .json-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 6px 6px 4px;
  }
}

.suggest-pop-enter-active {
  transition:
    opacity 0.14s ease-out,
    transform 0.18s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.suggest-pop-leave-active {
  transition: opacity 0.1s ease-in;
}

.suggest-pop-enter-from {
  opacity: 0;
  transform: translateY(-4px);
}

.suggest-pop-leave-to {
  opacity: 0;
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

// 搜索框里的两个图标按钮：和搜索框同心的圆角矩形。
// 按钮上下离搜索框外缘 4.5px（0.5 边框 + (54 - 46) / 2），圆角 = 25 - 4.5 = 20.5，角形也和外框一样用 superellipse(1.5)。
// 位置和大小不变。反馈和右键菜单一样：悬停一层底色，按下再收到 94%；光标保持箭头
.lens-action-icon,
.search-action-icon {
  color: var(--text-primary-color);
  background: none;
  border: none;
  width: 46px;
  height: 46px;
  cursor: default;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 20.5px;
  corner-shape: superellipse(1.5);
  transition:
    background-color 0.08s ease,
    transform 0.08s ease;

  &:hover,
  &:active {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:active {
    transform: scale(0.94);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }
}

.lens-action-icon svg {
  width: 22px;
  height: 22px;

  path {
    fill: var(--text-primary-color);
  }
}

// 站内搜索的标签：和搜索框同心的圆角矩形，不用胶囊形。
// 标签高 29.5px，上下离外缘 (55 - 29.5) / 2 = 12.75px，左边也留 12.75px（0.5 边框 + 12.25），圆角 = 25 - 12.75 = 12.25
// 几个标签排成一排，间距 4px。
// 这一排上下撑满搜索框、标签在里面竖直居中：退场的标签脱离排版时这一排高度不变，
// 最后一个标签退场时才不会跟着往下跳（之前按 top 50% + translateY(-50%) 居中，高度一变就跳）
.site-search-chips {
  position: absolute;
  left: 12.25px;
  top: 0;
  bottom: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 4px;
  pointer-events: none;
}

.site-search-chip {
  position: relative;
  pointer-events: auto;
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 5px 8px 5px 12px;
  background-color: var(--accent-color);
  color: var(--button-primary-text-color);
  border-radius: 12.25px;
  corner-shape: superellipse(1.5);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 0.15s ease, transform 0.15s ease;

  &:hover {
    opacity: 0.85;
  }

  &:active {
    transform: scale(0.95);
  }
}

// 快捷方式正在形变成这个标签：形变完之前真标签藏着，也不播自己的弹出动画
.site-search-chip.is-morph-target {
  opacity: 0 !important;
  transition: none !important;
}

// 三个以上时名字太长的截断，鼠标停上去看全名
.is-crowded .chip-label {
  max-width: 6.5em;
  overflow: hidden;
  text-overflow: ellipsis;
}

// Chip 弹出 / 消失动画；去掉一个时旁边的挪过去补位
.chip-pop-enter-active {
  transition: all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
}

// 退场的动画在脚本里（leaveChip），这里只让它脱离排版
.chip-pop-leave-active {
  position: absolute;
  transition: none;
}

.chip-pop-move {
  transition: transform 0.25s cubic-bezier(0.2, 0, 0, 1);
}

.chip-pop-enter-from {
  opacity: 0;
  transform: scale(0.6) translateX(-8px);
}

</style>
