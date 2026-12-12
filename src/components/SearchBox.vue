<template>
  <div ref="wrapperRef" class="search-box-wrapper" @dragover.prevent="handleDragOver" @dragleave="handleDragLeave" @drop="handleDrop"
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
      :placeholder="placeholderText" v-model="searchQuery"
      @keydown="handleKeydown" @input="handleInput" @keyup="updateCaret" @click="updateCaret" @focus="onFocus"
      @blur="onBlur" @compositionstart="composing = true" @compositionend="onCompositionEnd" />
    <div ref="hintRef" class="search-hint" :class="{ 'is-visible': hintVisible }" aria-live="polite">
      <template v-if="smart?.kind === 'color'">
        <span class="hint-swatch" :style="{ '--swatch': smart.css }" aria-hidden="true"></span>
        <span v-for="(item, i) in smart.items" :key="item.format" class="hint-color-item"
          :class="{ 'is-selected': i === colorIndex }" :title="'复制 ' + item.text" @mousedown.prevent
          @click="copyText(item.text)">{{ item.text }}</span>
        <span class="hint-item"><kbd>↵</kbd>复制</span>
      </template>
      <template v-else-if="smart?.kind === 'calc'">
        <span class="hint-calc">= {{ smart.value }}</span>
        <span class="hint-item"><kbd>↵</kbd>复制</span>
      </template>
      <template v-else-if="smart?.kind === 'convert'">
        <span class="hint-calc" :title="smart.source">{{ smart.text }}</span>
        <span v-if="smart.copy !== null" class="hint-item"><kbd>{{ smart.explicit ? '↵' : 'Tab' }}</kbd>复制</span>
      </template>
      <template v-else-if="smart?.kind === 'link'">
        <span class="hint-item"><kbd>↵</kbd>打开 {{ smart.short }}</span>
        <span v-if="!smart.onlyLink" class="hint-item"><kbd>⇧↵</kbd>搜索</span>
        <span class="hint-item"><kbd>Tab</kbd>二维码</span>
      </template>
      <template v-else-if="smart?.kind === 'zone'">
        <span class="hint-zone">{{ smart.glance.name }} <b>{{ smart.glance.time }}</b></span>
        <span class="hint-zone-detail">{{ [smart.glance.day, smart.glance.weekday].filter(Boolean).join(' ') }} · {{
          smart.glance.diff }}</span>
      </template>
      <template v-else>
        <span v-if="keywordSite" class="hint-item"><kbd>空格</kbd>在 {{ keywordSite.name }} 中搜索</span>
        <span v-else-if="completion?.site" class="hint-item"><kbd>Tab</kbd>在 {{ completion.site.name }} 中搜索</span>
        <span v-if="activeShortcut" class="hint-item"><kbd>↵</kbd>打开</span>
        <span v-else-if="qrTarget && !keywordSite && !completion?.site" class="hint-item"><kbd>Tab</kbd>二维码</span>
      </template>
    </div>
    <!-- 剪贴板里正好是个网址：在输入框右侧轻轻提示一下 -->
    <Transition name="clip-fade">
      <div v-if="clipVisible" class="clip-link" :title="clip.link.value ?? ''">
        <button type="button" class="clip-open" @mousedown.prevent @click="openClipLink()">
          <span class="font-icon" aria-hidden="true">&#xE71B;</span>打开刚复制的链接
          <span class="clip-host">{{ clipShort }}</span>
        </button>
        <button type="button" class="clip-close font-icon" aria-label="不用了" title="不用了" @mousedown.prevent
          @click="clip.dismiss()">&#xE711;</button>
      </div>
    </Transition>
    <QrPopover v-if="qrOpen && qrTarget" :href="qrTarget" :anchor="wrapperRef" />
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
      <button class="btn btn--icon search-action-icon font-icon" @click="performSearch()" title="Search">
        
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, computed, onUnmounted, defineAsyncComponent } from 'vue'
import { useUiStore } from '../stores/ui'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { findSiteSearchPattern } from '../data/siteSearch'
import { findKeyword } from '../data/keywords'
import { resolveInput } from '../utils/url'
import { searchWeb } from '../utils/search'
import { findCompletion } from '../utils/completion'
import { evaluateExpression } from '../utils/calc'
import { detectFormat, formatColor, formatHex, parseColor, type ColorFormat } from '../utils/color'
import { formatAmount, parseConversion, plainAmount, CURRENCIES } from '../utils/convert'
import { cachedRates, convertCurrency, loadRates, type RateTable } from '../utils/rates'
import { findPlace, glance, type ZoneGlance } from '../utils/timezone'
import { findLinkInText, shortLink } from '../utils/linkText'
import { useClipboardLink } from '../composables/useClipboardLink'
// 二维码库只在按 Tab 时才加载，不拖慢新标签页打开
const QrPopover = defineAsyncComponent(() => import('./QrPopover.vue'))

const emit = defineEmits<{ 'focus-grid': [] }>()

const uiStore = useUiStore()
const shortcutsStore = useShortcutsStore()
const toastStore = useToastStore()
const searchQuery = ref('')
const isDragOver = ref(false)
const searchInputRef = ref<HTMLInputElement | null>(null)
const chipRef = ref<HTMLElement | null>(null)
const wrapperRef = ref<HTMLElement | null>(null)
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

// --- 前缀关键词：yt、b 后面按空格直接进站内搜索 ---
// 通过关键词进入时记下它，退格退出时还原成原来的字
const keywordOrigin = ref<string | null>(null)
const keywordSite = computed(() => {
  if (uiStore.siteSearchContext || composing.value) return null
  const text = searchQuery.value.trim()
  // 单字母的 b 也能用，只是不提示，免得打字时一闪一闪
  if (text.length < 2 || text !== searchQuery.value) return null
  return findKeyword(text)
})

const enterKeyword = (keyword: string) => {
  const site = findKeyword(keyword)
  if (!site) return false
  uiStore.activateSiteSearch({ name: site.name, urlTemplate: site.urlTemplate })
  keywordOrigin.value = keyword
  return true
}

// --- 粘贴的文字里有链接：回车直接打开 ---
const pastedLink = ref<string | null>(null)

// --- 汇率（只在出现货币换算时才去取） ---
const rates = ref<RateTable | null>(cachedRates())
const ratesFailed = ref(false)
let ratesRequested = false

// --- 时区一瞥：显示时每 15 秒刷新一次 ---
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | null = null

// --- 颜色：Tab 在几种写法间切换，回车复制选中的那种 ---
const COLOR_FORMATS: { format: ColorFormat; label: string }[] = [
  { format: 'hex', label: 'HEX' },
  { format: 'rgb', label: 'RGB' },
  { format: 'oklch', label: 'OKLCH' },
]
const colorIndex = ref(0)

type Smart =
  | { kind: 'color'; css: string; items: { format: ColorFormat; text: string }[] }
  | { kind: 'calc'; value: string }
  | { kind: 'convert'; text: string; copy: string | null; explicit: boolean; source: string }
  | { kind: 'link'; href: string; short: string; onlyLink: boolean }
  | { kind: 'zone'; glance: ZoneGlance }

// 输入框右边的“智能”提示，按优先级只显示一种
const smart = computed<Smart | null>(() => {
  if (uiStore.siteSearchContext || composing.value) return null
  const text = searchQuery.value.trim()
  if (!text) return null

  const color = parseColor(text)
  if (color) {
    const inputFormat = detectFormat(text)
    return {
      kind: 'color',
      css: formatHex(color),
      // 和输入相同的写法排到最后，回车默认复制另一种
      items: [...COLOR_FORMATS]
        .sort((a, b) => Number(a.format === inputFormat) - Number(b.format === inputFormat))
        .map(({ format }) => ({ format, text: formatColor(color, format) })),
    }
  }

  const calc = evaluateExpression(text)
  if (calc !== null) return { kind: 'calc', value: calc }

  const conversion = parseConversion(text)
  if (conversion?.kind === 'unit') {
    return {
      kind: 'convert',
      text: `= ${formatAmount(conversion.result)} ${conversion.to}`,
      copy: plainAmount(conversion.result),
      explicit: conversion.explicit,
      source: '',
    }
  }
  if (conversion?.kind === 'currency') {
    const table = rates.value
    const value = table ? convertCurrency(table, conversion.amount, conversion.from, conversion.to) : null
    const name = CURRENCIES[conversion.to] ?? conversion.to
    if (value === null) {
      const waiting = !ratesFailed.value && (!table || !(conversion.from in table.rates))
      return {
        kind: 'convert',
        text: table && !waiting ? `没有 ${conversion.from} 或 ${conversion.to} 的汇率` : ratesFailed.value ? '没能取到汇率' : '正在取汇率…',
        copy: null,
        explicit: conversion.explicit,
        source: '',
      }
    }
    const date = new Date(table!.updatedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
    return {
      kind: 'convert',
      text: `≈ ${formatAmount(value, true)} ${conversion.to}`,
      copy: plainAmount(value, true),
      explicit: conversion.explicit,
      source: `${name}，汇率来自 ${table!.source}，${date} 更新`,
    }
  }

  if (pastedLink.value) {
    const onlyLink = resolveInput(text).kind === 'url'
    return { kind: 'link', href: pastedLink.value, short: shortLink(pastedLink.value), onlyLink }
  }

  // 有补全或关键词时让给它们
  if (completion.value || keywordSite.value) return null
  const place = findPlace(text)
  if (place) return { kind: 'zone', glance: glance(place, now.value) }
  return null
})

watch(
  () => searchQuery.value,
  () => {
    colorIndex.value = 0
  },
)

// 第一次需要汇率时才请求
watch(
  () => (smart.value?.kind === 'convert' && parseConversion(searchQuery.value)?.kind === 'currency'),
  (needsRates) => {
    if (!needsRates || ratesRequested) return
    ratesRequested = true
    loadRates()
      .then((table) => {
        rates.value = table
        ratesFailed.value = false
      })
      .catch(() => {
        ratesFailed.value = true
        // 过一会儿允许再试
        setTimeout(() => (ratesRequested = false), 30000)
      })
  },
)

watch(
  () => focused.value && smart.value?.kind === 'zone',
  (ticking) => {
    if (ticking && !clock) {
      now.value = new Date()
      clock = setInterval(() => (now.value = new Date()), 15000)
    } else if (!ticking && clock) {
      clearInterval(clock)
      clock = null
    }
  },
)
onUnmounted(() => clock && clearInterval(clock))

// --- 链接二维码：输入框里是网址时按 Tab，手机扫码打开 ---
const qrOpen = ref(false)
const qrTarget = computed(() => {
  if (uiStore.siteSearchContext || composing.value) return null
  const current = smart.value
  if (current?.kind === 'link') return current.href
  if (current) return null
  const resolved = resolveInput(searchQuery.value.trim())
  return resolved.kind === 'url' ? resolved.url : null
})
watch([searchQuery, qrTarget], () => {
  qrOpen.value = false
})

// --- 打开刚复制的链接 ---
const clip = useClipboardLink()
const clipVisible = computed(
  () => !!clip.link.value && !searchQuery.value && !uiStore.siteSearchContext && !composing.value,
)
const clipShort = computed(() => (clip.link.value ? shortLink(clip.link.value, 28) : ''))
const openClipLink = () => {
  const href = clip.link.value
  if (!href) return
  clip.dismiss()
  window.location.href = href
}

const hintVisible = computed(
  () =>
    focused.value &&
    (!!smart.value ||
      !!keywordSite.value ||
      !!completion.value?.site ||
      !!activeShortcut.value ||
      !!qrTarget.value),
)
// 右边提示出现时，输入框的文字区域给它让位
const inputPaddingRight = computed(() => (hintVisible.value ? Math.max(hintWidth.value + 125, 115) : 115))
// 提示出现时占位文字不要和它叠在一起
const placeholderText = computed(() => {
  if (uiStore.siteSearchContext) return '搜索...'
  return clipVisible.value ? '' : 'What are you looking for today?'
})

watch(
  [hintVisible, smart, completion, activeShortcut, keywordSite],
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
  const inputEvent = event as InputEvent
  const inputType = inputEvent.inputType ?? ''
  // 删除时不重新补全，免得删一个字又补回来
  dismissed.value = inputType.startsWith('delete')
  updateCaret()

  // 粘贴进来的文字里有链接就记下；之后再打字就不算了
  if (inputType === 'insertFromPaste' || inputType === 'insertFromDrop') {
    pastedLink.value = findLinkInText(searchQuery.value)
  } else if (pastedLink.value && !findLinkInText(searchQuery.value)) {
    pastedLink.value = null
  } else if (inputType.startsWith('insert')) {
    pastedLink.value = null
  }

  // 关键词后面打了空格
  if (
    !uiStore.siteSearchContext &&
    inputType === 'insertText' &&
    (inputEvent.data === ' ' || inputEvent.data === '　')
  ) {
    const m = /^(\S+)[ 　]$/.exec(searchQuery.value)
    if (m) enterKeyword(m[1])
  }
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
  qrOpen.value = false
}

// 当站内搜索模式激活时，自动聚焦输入框并计算 chip 宽度
watch(() => uiStore.siteSearchContext, async (ctx) => {
  if (ctx) {
    searchQuery.value = ''
    pastedLink.value = null
    await nextTick()
    chipPadding.value = chipRef.value ? chipRef.value.offsetWidth + 20 : 22
    setTimeout(() => searchInputRef.value?.focus(), 0)
  } else {
    chipPadding.value = 22
    keywordOrigin.value = null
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
  const current = smart.value

  switch (event.key) {
    case 'Enter':
      event.preventDefault()
      // 输入框空着时回车打开刚复制的链接
      if (plain && !event.shiftKey && clipVisible.value) {
        openClipLink()
        return
      }
      if (event.shiftKey && plain && current?.kind === 'link') {
        performSearch({ ignoreLink: true })
        return
      }
      performSearch()
      return
    case 'Tab':
      if (!plain || event.shiftKey) return
      if (current?.kind === 'color') {
        // 在几种写法间切换
        event.preventDefault()
        colorIndex.value = (colorIndex.value + 1) % current.items.length
        return
      }
      if (current?.kind === 'calc') {
        // 把结果填回去接着算
        event.preventDefault()
        searchQuery.value = current.value
        return
      }
      if (current?.kind === 'convert') {
        if (current.copy !== null) {
          event.preventDefault()
          copyText(current.copy)
        }
        return
      }
      if (!uiStore.siteSearchContext && enterKeyword(searchQuery.value.trim())) {
        event.preventDefault()
        return
      }
      if (completion.value?.site) {
        event.preventDefault()
        const site = completion.value.site
        uiStore.activateSiteSearch({ name: site.name, urlTemplate: site.urlTemplate })
        return
      }
      if (qrTarget.value && !activeShortcut.value) {
        event.preventDefault()
        qrOpen.value = !qrOpen.value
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
        // 从关键词进来的，退回去时把关键词还给输入框
        event.preventDefault()
        const origin = keywordOrigin.value
        uiStore.clearSiteSearch()
        if (origin) searchQuery.value = origin
      }
      return
    case 'Escape':
      if (qrOpen.value) qrOpen.value = false
      else if (ghostRest.value) dismissed.value = true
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

const copyText = (value: string) => {
  navigator.clipboard
    ?.writeText(value)
    .then(() => toastStore.show(`已复制 ${value}`, { duration: 2500 }))
    .catch(() => toastStore.show(`结果是 ${value}，没能写入剪贴板`))
}

const performSearch = (options: { ignoreLink?: boolean } = {}) => {
  if (searchQuery.value.trim() === '') return

  // 站内搜索模式
  if (uiStore.siteSearchContext) {
    const url = uiStore.siteSearchContext.urlTemplate.replace('{query}', encodeURIComponent(searchQuery.value.trim()))
    searchQuery.value = ''
    uiStore.clearSiteSearch()
    window.location.href = url
    return
  }

  const current = smart.value
  // 颜色、算式、写了目标单位的换算：复制结果，输入框保持不变
  if (current?.kind === 'color') {
    copyText(current.items[colorIndex.value].text)
    return
  }
  if (current?.kind === 'calc') {
    copyText(current.value)
    return
  }
  if (current?.kind === 'convert' && current.explicit) {
    if (current.copy !== null) copyText(current.copy)
    return
  }
  // 粘贴的文字里有链接：打开链接
  if (current?.kind === 'link' && !options.ignoreLink) {
    searchQuery.value = ''
    pastedLink.value = null
    window.location.href = current.href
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

  const query = searchQuery.value
  searchQuery.value = ''
  pastedLink.value = null
  if (options.ignoreLink) {
    searchWeb(query.trim())
    return
  }
  const resolved = resolveInput(query)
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

    .font-icon {
      font-size: 14px;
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
      background-color: var(--search-suggestion-hover-bg-color);
      color: var(--text-primary-color);
    }

    &:active {
      transform: scale(0.97);
    }
  }

  .clip-close {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    font-size: 10px;
    opacity: 0.7;

    &:hover {
      opacity: 1;
      background-color: var(--search-suggestion-hover-bg-color);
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

  // 时区一瞥
  .hint-zone {
    font-size: 14px;
    color: var(--text-primary-color);

    b {
      font-size: 16px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      margin-left: 2px;
    }
  }

  .hint-zone-detail {
    margin-left: -4px;
  }

  // 颜色预览：色块 + 几种写法，选中的那种像按键一样有底
  .hint-swatch {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background:
      linear-gradient(var(--swatch), var(--swatch)),
      repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 8px 8px;
    box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.2);
    flex: none;
  }

  .hint-color-item {
    height: 24px;
    display: inline-flex;
    align-items: center;
    padding: 0 8px;
    margin: 0 -4px;
    border-radius: 8px;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary-color);
    transition:
      background-color 0.15s ease,
      color 0.15s ease;

    &.is-selected {
      color: var(--text-primary-color);
      background: var(--search-suggestion-hover-bg-color);
      box-shadow: inset 0 0 0 0.5px var(--search-border-color);
    }
  }

  &.is-visible .hint-color-item {
    pointer-events: auto;

    &:hover {
      color: var(--text-primary-color);
    }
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
