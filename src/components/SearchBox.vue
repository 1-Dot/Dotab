<template>
  <div ref="wrapperRef" class="search-box-wrapper" @dragover.prevent="handleDragOver" @dragleave="handleDragLeave" @drop="handleDrop"
    :class="{ 'drag-over': isDragOver || uiStore.shortcutDragOverSearch, 'has-popup': listVisible || jsonVisible }">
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
    <div v-if="ghostRest" class="search-ghost no-autospace" :style="{ paddingLeft: chipPadding + 'px' }" aria-hidden="true">
      <span class="ghost-typed">{{ searchQuery }}</span><span class="ghost-rest">{{ ghostRest }}</span>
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
      :placeholder="placeholderText" v-model="searchQuery"
      @keydown="handleKeydown" @input="handleInput" @keyup="updateCaret" @click="updateCaret" @focus="onFocus"
      @mousedown="onInputPress"
      @blur="onBlur" @compositionstart="composing = true" @compositionend="onCompositionEnd" />
    <div ref="hintRef" class="search-hint" :class="{ 'is-visible': hintVisible, 'is-compact': hintCompact }"
      :style="hintRoom !== null ? { maxWidth: hintRoom + 'px' } : undefined" aria-live="polite">
      <template v-if="smart?.kind === 'color'">
        <span class="hint-swatch" :style="{ '--swatch': smart.css }" aria-hidden="true"></span>
        <span v-for="(item, i) in smart.items" :key="item.format" class="hint-color-item"
          :class="{ 'is-selected': i === colorIndex }" :title="'复制 ' + item.text" @mousedown.prevent
          @click="copyText(item.text)">{{ item.text }}</span>
        <span class="hint-item"><kbd>↵</kbd>复制</span>
      </template>
      <template v-else-if="smart?.kind === 'char'">
        <span v-for="(item, i) in smart.items" :key="item.label" class="hint-color-item"
          :class="{ 'is-selected': smart.explicit && i === charIndex, 'hint-char-glyph': item.label === '字符', 'hint-char-name': item.label === '名称' }"
          :title="'复制' + item.label + '：' + item.text" @mousedown.prevent
          @click="copyText(item.text, '已复制' + item.label + (item.label === '字符' ? '' : ' ' + clip40(item.text)))">{{ item.display }}</span>
        <span v-if="smart.pendingName" class="hint-zone-detail">…</span>
        <span class="hint-item"><kbd>{{ smart.explicit ? '↵' : 'Tab' }}</kbd>{{ smart.explicit ? '复制' : '复制码点' }}</span>
      </template>
      <template v-else-if="smart?.kind === 'json'">
        <span v-if="smart.result.ok" class="hint-zone">JSON <b>{{ smart.result.summary }}</b></span>
        <span v-else class="hint-zone">{{ smart.result.error }}</span>
        <template v-if="smart.result.ok">
          <span class="hint-item"><kbd>↵</kbd>复制格式化</span>
          <span class="hint-item"><kbd>Tab</kbd>复制压缩</span>
        </template>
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
        <span v-if="extraSiteHint" class="hint-item"><kbd>Tab</kbd>同时在 {{ extraSiteHint.name }} 中搜索</span>
        <span v-else-if="multiSearchHint" class="hint-item"><kbd>↵</kbd>{{ multiSearchHint }}</span>
        <span v-if="keywordSite" class="hint-item"><kbd>{{ keywordKey }}</kbd>在 {{ keywordSite.name }} 中搜索</span>
        <span v-else-if="completion?.site" class="hint-item"><kbd>Tab</kbd>在 {{ completion.site.name }} 中搜索</span>
        <span v-if="activeShortcut || activeAutofill || sureJump" class="hint-item"><kbd>↵</kbd>打开</span>
        <span v-else-if="qrTarget && !keywordSite && !completion?.site" class="hint-item"><kbd>Tab</kbd>二维码</span>
      </template>
    </div>
    <!-- 剪贴板里正好是个网址：在输入框右侧轻轻提示一下 -->
    <Transition name="clip-fade">
      <div v-if="clipVisible" class="clip-link" :title="clip.link.value ?? ''">
        <button type="button" class="clip-open" @mousedown.prevent @click="openClipLink()">
          <FluentIcon name="link" :size="16" />打开刚复制的链接
          <span class="clip-host no-autospace">{{ clipShort }}</span>
        </button>
        <button type="button" class="clip-close" aria-label="不用了" title="不用了" @mousedown.prevent
          @click="clip.dismiss()"><FluentIcon name="dismiss" :size="12" /></button>
      </div>
    </Transition>
    <QrPopover v-if="qrOpen && qrTarget" :href="qrTarget" :anchor="wrapperRef" />
    <!-- 地址栏式推荐 -->
    <SuggestionList :rows="allRows" :selected="selected" :query="typedQuery" :visible="listVisible" :list-id="LIST_ID"
      :popup-style="popupStyle" @pick="(row, newTab) => activateRow(row, newTab)" @remove="removeRow"
      @press="holdFocus" @release="releaseFocus" :offer="suggestions.siteOffer.value"
      @accept-offer="acceptSiteOffer" @decline-offer="suggestions.declineOffer()" />
    <!-- 粘贴的 JSON 就地格式化（挂到 body 上，页面容器会裁掉超出的部分） -->
    <Teleport to="body">
    <Transition name="suggest-pop">
      <div v-if="jsonVisible && smart?.kind === 'json' && smart.result.ok" class="json-preview" :style="popupStyle"
        @mousedown.prevent>
        <pre>{{ smart.result.pretty }}</pre>
        <div class="json-actions">
          <button type="button" class="btn btn--secondary" @click="copyText(smart.result.minified, '已复制压缩的 JSON')">复制压缩</button>
          <button type="button" class="btn btn--primary" @click="copyText(smart.result.pretty, '已复制格式化的 JSON')">复制格式化</button>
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
      <button class="btn btn--icon search-action-icon" @click="performSearch()" title="Search">
        <FluentIcon name="search" :size="24" filled />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from './FluentIcon.vue'
import { ref, watch, nextTick, computed, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { MAX_SITE_SEARCH, useUiStore } from '../stores/ui'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { useSettingsStore } from '../stores/settings'
import { stripTracking } from '../utils/cleanUrl'
import { findKeyword, keywordBySpace } from '../data/keywords'
import { isWebUrl, resolveInput, urlWithTld, type ResolvedInput } from '../utils/url'
import { searchWeb } from '../utils/search'
import { findCompletion } from '../utils/completion'
import { parseConversion } from '../utils/convert'
import { cachedRates, loadRates, type RateTable } from '../utils/rates'
import { findLinkInText, shortLink } from '../utils/linkText'
import { useClipboardLink } from '../composables/useClipboardLink'
import { useSuggestions } from '../composables/useSuggestions'
import { useAnchoredPopup } from '../composables/useAnchoredPopup'
import { usePlaceholderMorph } from '../composables/usePlaceholderMorph'
import SuggestionList from './SuggestionList.vue'
import { deleteHistoryUrl, openInNewTab, openInThisTab, openSearchTabs, switchToTab } from '../utils/suggest/browser'
import { SUGGESTION_DRAG_TYPE, type SuggestionRow, type UrlRow } from '../utils/suggest/rank'
import { findDirectJump } from '../utils/directJump'
import { focusRequested } from '../utils/focusTakeover'
import { findCodec, parseJsonInput } from '../utils/devTools'
import { describeName, loadCharNames } from '../utils/charInfo'
import { clip40, detectSmart, smartEnter, smartTab, type Smart, type SmartAction } from '../search/smartHint'
// 二维码库只在按 Tab 时才加载，不拖慢新标签页打开
const QrPopover = defineAsyncComponent(() => import('./QrPopover.vue'))

const emit = defineEmits<{ 'focus-grid': [] }>()

const uiStore = useUiStore()
const shortcutsStore = useShortcutsStore()
const toastStore = useToastStore()
const settingsStore = useSettingsStore()
// 打开前去掉跟踪参数（设置里能关）
const clean = (url: string) => (settingsStore.suggest.stripTracking ? stripTracking(url) : url)
const searchQuery = ref('')
const isDragOver = ref(false)
const searchInputRef = ref<HTMLInputElement | null>(null)
const chipsRef = ref<{ $el: HTMLElement } | null>(null)
const wrapperRef = ref<HTMLElement | null>(null)
const hintRef = ref<HTMLElement | null>(null)
const chipPadding = ref(22)
const hintWidth = ref(0)

// --- 补全和算式 ---
const focused = ref(false)
const composing = ref(false) // 输入法组字中不补全
const dismissed = ref(false) // 按了 Esc、退格或 Delete，这次不再补全
const caretAtEnd = ref(true)

// --- 推荐列表：方向键选中一行时输入框先显示那一行（预览），你打的字另外记着 ---
const LIST_ID = 'dotab-suggestions'
const typedQuery = ref('')
const selected = ref(-1)
const previewing = computed(() => selected.value >= 0)
const listDismissed = ref(false) // 按了 Esc，这次不再显示列表
const zeroOpen = ref(false) // 空搜索框被点了一下：显示空框时的推荐（其他设备的标签页）
watch(searchQuery, (value) => {
  // 行内补全把补出来的字也写进了输入框，那部分不算你打的
  if (selected.value < 0 && !(inline.value && value === inline.value.full)) typedQuery.value = value
})

// --- 行内补全：像地址栏一样把常去的网址直接补进输入框，补出来的部分选中 ---
// 接着打字会盖掉选中的部分，退格删掉它，回车打开，→ 或 End 收下
interface InlineFill {
  typed: string // 你打的字
  full: string // 补全后输入框里的字
  url: string
}
const inline = ref<InlineFill | null>(null)
const inlineActive = computed(() => !!inline.value && !previewing.value && searchQuery.value === inline.value.full)

const completion = computed(() => {
  if (uiStore.siteSearchContext || composing.value || previewing.value) return null
  return findCompletion(searchQuery.value, shortcutsStore.shortcuts)
})
const activeShortcut = computed(() => (!dismissed.value && completion.value?.shortcut) || null)
const ghostRest = computed(() => {
  if (!focused.value || dismissed.value || !caretAtEnd.value || previewing.value) return ''
  return completion.value?.rest ?? ''
})

// --- 前缀关键词：yt、b 后面按空格直接进站内搜索 ---
// 通过关键词进入时记下它（存在标签上），退格退出时还原成原来的字
const keywordSite = computed(() => {
  if (uiStore.siteSearchContext || composing.value || previewing.value) return null
  const text = searchQuery.value.trim()
  // 单字母的 b 也能用，只是不提示，免得打字时一闪一闪
  if (text.length < 2 || text !== searchQuery.value) return null
  return findKeyword(text)
})

// so、pin 这类本身是常用单词的关键词只能按 Tab 进入
const keywordKey = computed(() => (keywordBySpace(searchQuery.value.trim()) ? '空格' : 'Tab'))

const enterKeyword = (keyword: string) => {
  const site = findKeyword(keyword)
  if (!site) return false
  uiStore.activateSiteSearch({ name: site.name, urlTemplate: site.urlTemplate, origin: keyword })
  return true
}

// --- 已经有站内搜索标签时再加一个：打关键词或快捷方式名字，按 Tab ---
// 只在 Tab 时加，空格照常打字；不显示灰字补全，只在右边提示一下
const extraSite = computed(() => {
  const sites = uiStore.siteSearches
  if (sites.length === 0 || sites.length >= MAX_SITE_SEARCH || composing.value || previewing.value) return null
  const text = searchQuery.value.trim()
  if (!text || text !== searchQuery.value) return null
  const keyword = findKeyword(text)
  const found = keyword ?? findCompletion(text, shortcutsStore.shortcuts)?.site ?? null
  if (!found || sites.some((s) => s.urlTemplate === found.urlTemplate)) return null
  // 单字母的 b 也能加，只是不提示，和没有标签时一样；关键词加的退格时还原成关键词
  return { name: found.name, urlTemplate: found.urlTemplate, origin: keyword ? text : undefined, quiet: text.length < 2 }
})
const extraSiteHint = computed(() => (extraSite.value && !extraSite.value.quiet ? extraSite.value : null))

// 几个标签一起搜：每个站一个网址
const siteUrls = (query: string) =>
  uiStore.siteSearches.map((site) => site.urlTemplate.replace('{query}', encodeURIComponent(query)))

// --- 粘贴的文字里有链接：回车直接打开 ---
const pastedLink = ref<string | null>(null)

// --- 汇率（只在出现货币换算时才去取） ---
const rates = ref<RateTable | null>(cachedRates())
const ratesFailed = ref(false)
let ratesRequested = false

// --- 时区一瞥：显示时每 15 秒刷新一次 ---
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | null = null

// --- 颜色、字符：Tab 在几种写法间切换，回车复制选中的那种 ---
// --- 字符查找：名称表第一次用到时才读，读好后让提示刷新 ---
const charIndex = ref(0)
const charNamesVersion = ref(0)
const pastedInput = ref(false)
let charNamesRequested = false

const colorIndex = ref(0)

// 字符名称；名称表还没读就去读，读好后让提示刷新
const charName = (codePoints: number[]) => {
  void charNamesVersion.value
  const name = describeName(codePoints)
  if (name === null && !charNamesRequested) {
    charNamesRequested = true
    void loadCharNames().then((table) => {
      if (!table) charNamesRequested = false
      charNamesVersion.value++
    })
  }
  return { name, pending: charNamesRequested }
}

// 输入框右边的“智能”提示，按优先级只显示一种（顺序在 search/smartHint.ts）
const smart = computed<Smart | null>(() => {
  if (uiStore.siteSearchContext || composing.value || previewing.value) return null
  return detectSmart({
    query: searchQuery.value,
    pasted: pastedInput.value,
    rates: rates.value,
    ratesFailed: ratesFailed.value,
    now: now.value,
    pastedLink: pastedLink.value,
    // 有补全或关键词时让给它们
    yieldToSuggest: () => !!completion.value || !!keywordSite.value,
    charName,
  })
})

// 回车、Tab 交给提示时
const runSmart = (action: SmartAction, newTab = false) => {
  switch (action.type) {
    case 'copy':
      copyText(action.text, action.message)
      return
    case 'fill':
      searchQuery.value = action.text
      return
    case 'cycle':
      if (smart.value?.kind === 'color' && action.which === 'color') {
        colorIndex.value = (colorIndex.value + 1) % smart.value.items.length
      } else if (smart.value?.kind === 'char' && action.which === 'char') {
        charIndex.value = (charIndex.value + 1) % smart.value.items.length
      }
      return
    case 'open':
      go(action.href, newTab)
      return
    case 'stop':
      return
  }
}
watch(
  () => searchQuery.value,
  () => {
    colorIndex.value = 0
    charIndex.value = /^\s*(?:[uU]\+|\\u|&#)/.test(searchQuery.value) ? 0 : 1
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

// --- 地址栏式推荐 ---

// JSON、要编码解码的文字可能有密钥之类的，不发给搜索引擎
const sensitive = computed(() => {
  const text = typedQuery.value.trim()
  return text.length > 200 || !!parseJsonInput(text) || !!findCodec(text)
})
const suggestions = useSuggestions({
  query: computed(() => (sensitive.value ? '' : typedQuery.value)),
  active: focused,
  // 一个标签时用这个网站自己的联想（有的话）；几个标签时各站联想混在一起说不清，按普通网页搜索出
  site: computed(() => {
    const sites = uiStore.siteSearches
    if (sites.length <= 1) return sites[0] ?? null
    return { name: sites.map((s) => s.name).join('、'), urlTemplate: '' }
  }),
})

// 站内搜索标签的网站有自己的联想（B站）但要权限：在下拉底部点“允许”时问 Chrome
const acceptSiteOffer = () => {
  const name = suggestions.siteOffer.value?.name ?? ''
  void suggestions.acceptOffer().then((granted) => {
    if (!granted) toastStore.show(`没有拿到权限，${name} 标签下继续用搜索引擎的联想`)
  })
}

// 编号直达：BV 号、av 号、owner/repo、npm 包
const jump = computed(() => {
  if (composing.value) return null
  // 几个标签一起搜时回车就是各开一个，不直达
  if (uiStore.siteSearches.length > 1) return null
  const found = findDirectJump(typedQuery.value, uiStore.siteSearchContext?.urlTemplate)
  if (!found || found.sure) return found
  // 去过这个仓库就算有把握
  const key = found.url.replace(/^https:\/\//, '').toLowerCase()
  const visited = suggestions.rows.value.some((r) => r.kind === 'url' && r.key === 'u:' + key)
  return visited ? { ...found, sure: true } : found
})
const sureJump = computed(() => (!previewing.value && jump.value?.sure ? jump.value : null))

// 现在补进输入框的网址
const activeAutofill = computed(() => (inlineActive.value && inline.value ? { text: inline.value.full, url: inline.value.url } : null))

const selectInline = (fill: InlineFill) => {
  void nextTick(() => {
    const input = searchInputRef.value
    if (!input || searchQuery.value !== fill.full || document.activeElement !== input) return
    input.setSelectionRange(fill.typed.length, fill.full.length)
    caretAtEnd.value = false
  })
}

// 补全还没被动过：输入框里正好是补全的字，选中的正好是补出来的那段
const inlineUntouched = () => {
  const fill = inline.value
  const input = searchInputRef.value
  if (!fill || !input || searchQuery.value !== fill.full) return false
  return input.selectionStart === fill.typed.length && input.selectionEnd === fill.full.length
}

const applyInline = (typed: string, fill: { text: string; url: string }) => {
  const next: InlineFill = { typed, full: typed + fill.text.slice(typed.length), url: fill.url }
  inline.value = next
  searchQuery.value = next.full
  selectInline(next)
}

// 推荐里有可以补全的网址时补进去（快捷方式的补全、关键词、算式、编号直达等优先）
const maybeInline = () => {
  const fill = suggestions.autofill.value
  if (!fill || !focused.value || dismissed.value || previewing.value || composing.value) return
  if (uiStore.siteSearchContext || sensitive.value) return
  const current = inline.value
  // 已经补过：只在还没被动过、补的东西变了时换掉
  if (current) {
    if (!inlineUntouched() || current.typed !== typedQuery.value) return
    if (current.url === fill.url && current.full.toLowerCase() === fill.text.toLowerCase()) return
  } else {
    if (searchQuery.value !== typedQuery.value || !caretAtEnd.value) return
  }
  const typed = typedQuery.value
  if (!typed || fill.text.length <= typed.length || !fill.text.toLowerCase().startsWith(typed.toLowerCase())) return
  // 快捷方式名字也能补时：同一个网站就用快捷方式；不同网站时，浏览记录里明显更常去的那个优先（像地址栏一样回车就到）
  const shortcut = completion.value?.shortcut
  if (shortcut && (suggestions.sameSite(shortcut.url, fill.url) || suggestions.siteWeight(fill.url) <= suggestions.siteWeight(shortcut.url) * 1.5)) return
  if (keywordSite.value || jump.value) return
  if (smart.value && !current) return
  applyInline(typed, fill)
}
watch(() => suggestions.autofill.value, maybeInline)

// 光标挪走了（→、End、点了一下）：补全的字算你收下了，回车仍然打开那个网址
const settleInline = () => {
  const fill = inline.value
  if (!fill || searchQuery.value !== fill.full || inlineUntouched()) return
  typedQuery.value = fill.full
}

// 退回你打的字，去掉补出来的部分
const dropInline = () => {
  const fill = inline.value
  inline.value = null
  if (fill && searchQuery.value === fill.full) searchQuery.value = fill.typed
  dismissed.value = true
}

const allRows = computed<SuggestionRow[]>(() => {
  const rows = suggestions.rows.value
  const j = jump.value
  if (!j) return rows
  return [{ kind: 'jump', key: 'j:' + j.url, url: j.url, label: j.label, target: j.target }, ...rows.filter((r) => r.kind !== 'url' || r.url.replace(/\/$/, '') !== j.url)]
})

const listVisible = computed(
  () =>
    focused.value &&
    !listDismissed.value &&
    !qrOpen.value &&
    (!!typedQuery.value.trim() || (zeroOpen.value && !uiStore.siteSearchContext)) &&
    smart.value?.kind !== 'json' &&
    allRows.value.length > 0,
)
const jsonVisible = computed(
  () => focused.value && !listDismissed.value && smart.value?.kind === 'json' && smart.value.result.ok,
)
const popupStyle = useAnchoredPopup(
  wrapperRef,
  computed(() => listVisible.value || jsonVisible.value),
)

// 列表变了，选中的那行不在了就回到你打的字
watch(allRows, (rows) => {
  if (selected.value >= rows.length) restoreTyped()
})

const rowText = (row: SuggestionRow) => (row.kind === 'search' ? row.text : row.kind === 'jump' ? row.target : row.url)

const select = (index: number) => {
  const rows = allRows.value
  if (index < 0 || index >= rows.length) {
    restoreTyped()
    return
  }
  selected.value = index
  searchQuery.value = rowText(rows[index])
  void nextTick(() => {
    const input = searchInputRef.value
    input?.setSelectionRange(input.value.length, input.value.length)
  })
}

const restoreTyped = () => {
  if (selected.value < 0) return
  selected.value = -1
  // 选推荐之前有行内补全的，连补全一起还原
  const fill = inline.value
  if (fill && fill.typed === typedQuery.value) {
    searchQuery.value = fill.full
    selectInline(fill)
  } else {
    searchQuery.value = typedQuery.value
  }
}

// 预览的文字当成你打的，接着编辑
const commitPreview = () => {
  if (selected.value < 0) return
  selected.value = -1
  inline.value = null
  typedQuery.value = searchQuery.value
}

const leavePage = () => {
  selected.value = -1
  inline.value = null
  searchQuery.value = ''
  pastedLink.value = null
}

// 打开网址：chrome://、about:、file:// 这类网页里跳不过去，改用标签页接口
const go = (raw: string, newTab = false) => {
  const url = clean(raw)
  if (newTab) {
    openInNewTab(url, true)
    return
  }
  leavePage()
  if (isWebUrl(url)) {
    window.location.href = url
    return
  }
  void openInThisTab(url).then((ok) => {
    if (!ok) toastStore.show('这个地址只能在地址栏里打开')
  })
}

const activateRow = (row: SuggestionRow, newTab = false, foreground = false) => {
  if (row.kind === 'search') {
    if (uiStore.siteSearches.length > 1) {
      const urls = siteUrls(row.text)
      if (!newTab) {
        leavePage()
        uiStore.clearSiteSearch()
      }
      void openSearchTabs(urls, { inPlace: !newTab, foreground })
      return
    }
    const site = uiStore.siteSearchContext
    if (site) {
      const url = site.urlTemplate.replace('{query}', encodeURIComponent(row.text))
      if (newTab) return openInNewTab(url, foreground)
      leavePage()
      uiStore.clearSiteSearch()
      window.location.href = url
      return
    }
    if (!newTab) leavePage()
    searchWeb(row.text, newTab)
    return
  }
  // 记下这次打的字选了这个网页
  suggestions.remember(typedQuery.value, row.url, row.kind === 'url' ? row.title : '')
  if (newTab) {
    openInNewTab(clean(row.url), foreground)
    return
  }
  if (row.kind === 'url' && row.source === 'tab' && row.tabId !== undefined && row.windowId !== undefined) {
    const tab = { url: row.url, title: row.title, tabId: row.tabId, windowId: row.windowId }
    void switchToTab(tab).then((ok) => {
      if (ok) leavePage()
      else window.location.href = row.url
    })
    return
  }
  leavePage()
  if (uiStore.siteSearchContext) uiStore.clearSiteSearch()
  window.location.href = clean(row.url)
}

// 从浏览记录里删掉这一条（地址栏里的 Shift+Delete）
const removeRow = (row: UrlRow) => {
  if (!row.inHistory && !row.picked) return
  const index = allRows.value.findIndex((r) => r.key === row.key)
  if (index === selected.value) restoreTyped()
  const urls = row.inHistory ? suggestions.historyUrlsFor(row.url) : []
  void Promise.all(urls.map((url) => deleteHistoryUrl(url))).then((done) => {
    const ok = done.every(Boolean)
    if (ok) suggestions.forget(row.url)
    else toastStore.show('没能从浏览记录中删除')
  })
}

// --- 链接二维码：输入框里是网址时按 Tab，手机扫码打开 ---
const qrOpen = ref(false)
const qrTarget = computed(() => {
  if (uiStore.siteSearchContext || composing.value || previewing.value) return null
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
const openClipLink = (newTab = false) => {
  const href = clip.link.value
  if (!href) return
  clip.dismiss()
  if (newTab) openInNewTab(clean(href), true)
  else window.location.href = clean(href)
}

// 几个标签时提示回车会开几个标签页
const multiSearchHint = computed(() => {
  const count = uiStore.siteSearches.length
  if (count < 2 || !searchQuery.value.trim() || previewing.value) return ''
  return `打开 ${count} 个标签页`
})

const hintVisible = computed(
  () =>
    focused.value &&
    (!!smart.value ||
      !!extraSiteHint.value ||
      !!multiSearchHint.value ||
      !!keywordSite.value ||
      !!completion.value?.site ||
      !!activeShortcut.value ||
      !!activeAutofill.value ||
      !!sureJump.value ||
      !!qrTarget.value),
)
// 右边提示出现时，输入框的文字区域给它让位
const inputPaddingRight = computed(() => (hintVisible.value ? Math.max(hintWidth.value + 125, 115) : 115))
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
const morphShown = computed(() => !searchQuery.value && !!placeholderText.value)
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

// 右边提示和你打的字放不下时：先收起次要的部分（颜色只留选中的格式、时区只留时间），还放不下就从左边截掉。
// 放得下时一点不动，和原来一样
const TEXT_ROOM_MIN = 40
let measureCtx: CanvasRenderingContext2D | null = null
const typedWidth = () => {
  const input = searchInputRef.value
  if (!input) return 0
  measureCtx ??= document.createElement('canvas').getContext('2d')
  if (!measureCtx) return 0
  const cs = getComputedStyle(input)
  measureCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  return measureCtx.measureText(input.value).width
}
const hintCompact = ref(false)
const hintRoom = ref<number | null>(null)
const fitHint = async () => {
  await nextTick()
  const hint = hintRef.value
  const wrapper = wrapperRef.value
  if (!hint || !wrapper) return
  const room = Math.max(0, wrapper.clientWidth - 112 - chipPadding.value - 2 - 16 - Math.max(TEXT_ROOM_MIN, typedWidth()))
  hintCompact.value = false
  hintRoom.value = null
  await nextTick()
  if (hint.scrollWidth > room) {
    hintCompact.value = true
    await nextTick()
    if (hint.scrollWidth > room) hintRoom.value = room
  }
  hintWidth.value = Math.min(hint.offsetWidth, room)
}
watch([hintVisible, smart, completion, activeShortcut, keywordSite, extraSiteHint, multiSearchHint, activeAutofill, sureJump, colorIndex, chipPadding, searchQuery], fitHint, {
  flush: 'post',
})
let hintResize: ResizeObserver | null = null
onMounted(() => {
  if (typeof ResizeObserver === 'undefined' || !wrapperRef.value) return
  hintResize = new ResizeObserver(() => void fitHint())
  hintResize.observe(wrapperRef.value)
})
onUnmounted(() => hintResize?.disconnect())

// 补全命中的快捷方式，图标下亮一个小点
watch(
  () => (focused.value && activeShortcut.value ? activeShortcut.value.id : null),
  (id) => uiStore.setMatchedShortcut(id),
)

const updateCaret = () => {
  const input = searchInputRef.value
  if (!input) return
  caretAtEnd.value = input.selectionStart === input.value.length && input.selectionEnd === input.value.length
  settleInline()
}

const handleInput = (event: Event) => {
  zeroOpen.value = false
  const inputEvent = event as InputEvent
  const inputType = inputEvent.inputType ?? ''
  // 删除时不重新补全，免得删一个字又补回来
  dismissed.value = inputType.startsWith('delete')
  selected.value = -1
  const previous = inline.value
  // v-model 先改了值，Vue 在两个 input 监听之间就可能已经把这次的补全补进去了（浏览记录已经在手上时）：
  // 这时输入框里是补全后的整串，你打的字还是 typedQuery，补全留着
  const justFilled = !!previous && searchQuery.value === previous.full && previous.typed === typedQuery.value && inputType.startsWith('insert')
  if (!justFilled) {
    inline.value = null
    typedQuery.value = searchQuery.value
  }
  listDismissed.value = false
  updateCaret()
  // 打的字正好是补全里接下来的字：补全留着，不等浏览记录重新查，免得一闪
  const value = searchQuery.value
  if (
    !justFilled &&
    previous &&
    inputType === 'insertText' &&
    caretAtEnd.value &&
    value.length > previous.typed.length &&
    value.length < previous.full.length &&
    previous.full.toLowerCase().startsWith(value.toLowerCase())
  ) {
    applyInline(value, { text: previous.full, url: previous.url })
  }

  // 粘贴进来的文字里有链接就记下；之后再打字就不算了
  pastedInput.value = inputType === 'insertFromPaste' || inputType === 'insertFromDrop'
  if (inputType === 'insertFromPaste' || inputType === 'insertFromDrop') {
    pastedLink.value = findLinkInText(typedQuery.value)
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
    if (m && keywordBySpace(m[1])) enterKeyword(m[1])
  }
}

const onCompositionEnd = () => {
  composing.value = false
  updateCaret()
  maybeInline()
}

// 设置里打开了“光标进搜索框”，并且这一页是换过来的新标签页：直接把光标放进来
onMounted(() => {
  if (focusRequested()) searchInputRef.value?.focus({ preventScroll: true })
})

const onFocus = () => {
  focused.value = true
  listDismissed.value = false
  updateCaret()
}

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

// 点一下空搜索框：像地址栏一样列出空框时的推荐
const onInputPress = (event: MouseEvent) => {
  if (event.button !== 0 || searchQuery.value || uiStore.siteSearchContext) return
  zeroOpen.value = true
  listDismissed.value = false
}

const onBlur = () => {
  if (held) return
  zeroOpen.value = false
  commitPreview()
  focused.value = false
  qrOpen.value = false
}

// 进入站内搜索时清空输入框；之后再加标签时你打的字留着（用 Tab 加的那次例外，在那边清掉）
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
watch(
  () => uiStore.siteSearches.length,
  (count, before) => {
    if (count > 0 && !before) {
      searchQuery.value = ''
      pastedLink.value = null
    }
    void measureChips()
    dismissed.value = false
  },
)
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
const handleDragOver = (event: DragEvent) => {
  event.preventDefault()
  isDragOver.value = true
}

const handleDragLeave = () => {
  isDragOver.value = false
}

// 拖进来的文字或链接放进搜索框，和在浏览器地址栏里拖放一样。
// 图片交给页面去识图；快捷方式自己拖到搜索框上由拖动排序那边处理，不会到这里
const handleDrop = (event: DragEvent) => {
  isDragOver.value = false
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
  const text = (link ?? dt.getData('text/plain')).trim()
  const input = searchInputRef.value
  if (!text || !input) return
  input.focus({ preventScroll: true })
  input.value = text
  // 走一遍正常输入的处理，和拖进输入框里一样（会记下拖进来的链接）
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromDrop', data: text }))
}

const handleKeydown = (event: KeyboardEvent) => {
  // 输入法组字中的按键交给输入法
  if (event.isComposing || composing.value || event.keyCode === 229) return
  const plain = !event.ctrlKey && !event.metaKey && !event.altKey
  const current = smart.value
  const rows = allRows.value

  // 推荐列表的方向键、Tab、Shift+Delete
  if (listVisible.value && plain) {
    if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey && previewing.value)) {
      event.preventDefault()
      select(selected.value + 1 >= rows.length ? -1 : selected.value + 1)
      return
    }
    if (event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey && previewing.value)) {
      event.preventDefault()
      select(selected.value < 0 ? rows.length - 1 : selected.value - 1)
      return
    }
    if (event.key === 'Delete' && event.shiftKey && previewing.value) {
      const row = rows[selected.value]
      if (row?.kind === 'url' && (row.inHistory || row.picked)) {
        event.preventDefault()
        removeRow(row)
      }
      return
    }
  }
  if (previewing.value && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) commitPreview()

  switch (event.key) {
    case 'Enter': {
      event.preventDefault()
      // Ctrl+回车：和地址栏一样补上 www. 和 .com
      if (event.ctrlKey && !event.altKey && !event.metaKey && !uiStore.siteSearchContext) {
        const typed = inlineActive.value && inline.value ? inline.value.typed : searchQuery.value
        const url = urlWithTld(typed)
        if (url) {
          go(url, event.shiftKey)
          return
        }
      }
      // Alt+回车（Mac 上 ⌘+回车）：在新标签页打开
      const newTab = event.altKey || event.metaKey
      if (previewing.value) {
        const row = rows[selected.value]
        if (row) activateRow(row, newTab || event.shiftKey, newTab)
        return
      }
      if (inlineActive.value && inline.value) {
        suggestions.remember(inline.value.typed, inline.value.url)
        go(inline.value.url, newTab)
        return
      }
      // 编号直达；Shift+回车照常搜索
      if (sureJump.value && !event.shiftKey) {
        activateRow({ kind: 'jump', key: '', url: sureJump.value.url, label: '', target: '' }, newTab, newTab)
        return
      }
      if (event.shiftKey && jump.value) {
        performSearch({ ignoreLink: true, newTab })
        return
      }
      // 输入框空着时回车打开刚复制的链接
      if (!event.shiftKey && clipVisible.value) {
        openClipLink(newTab)
        return
      }
      if (event.shiftKey && current?.kind === 'link') {
        performSearch({ ignoreLink: true, newTab })
        return
      }
      performSearch({ newTab })
      return
    }
    case 'Tab': {
      if (!plain || event.shiftKey) return
      const action = smartTab(current)
      if (action === 'pass') return
      if (action) {
        event.preventDefault()
        runSmart(action)
        return
      }
      if (!uiStore.siteSearchContext && enterKeyword(searchQuery.value.trim())) {
        event.preventDefault()
        return
      }
      if (extraSite.value) {
        event.preventDefault()
        const { name, urlTemplate, origin } = extraSite.value
        if (uiStore.activateSiteSearch({ name, urlTemplate, origin })) searchQuery.value = ''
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
    }
    case 'ArrowRight':
      if (ghostRest.value && plain && !event.shiftKey) {
        if (activeShortcut.value) {
          event.preventDefault()
          searchQuery.value = activeShortcut.value.name
        }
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
        // 去掉最后一个标签；从关键词进来的，把关键词还给输入框
        event.preventDefault()
        const removed = uiStore.popSiteSearch()
        if (removed?.origin) searchQuery.value = removed.origin
      }
      return
    case 'Escape':
      // 先还原：预览的推荐 → 你打的字，补出来的字 → 去掉；再按一下清空
      if (previewing.value) restoreTyped()
      else if (inlineActive.value && inlineUntouched()) dropInline()
      else if (qrOpen.value) qrOpen.value = false
      else if (ghostRest.value) dismissed.value = true
      else if (uiStore.siteSearchContext) uiStore.clearSiteSearch()
      else if (searchQuery.value) searchQuery.value = ''
      else searchInputRef.value?.blur()
      return
    case 'ArrowDown':
      if (plain && !searchQuery.value && !uiStore.siteSearchContext) {
        event.preventDefault()
        emit('focus-grid')
      }
      return
  }
}

const copyText = (value: string, message?: string) => {
  navigator.clipboard
    ?.writeText(value)
    .then(() => toastStore.show(message ?? `已复制 ${value.length > 60 ? value.slice(0, 59) + '…' : value}`, { duration: 2500 }))
    .catch(() => toastStore.show(`结果是 ${value}，没能写入剪贴板`))
}

const performSearch = (options: { ignoreLink?: boolean; newTab?: boolean } = {}) => {
  const newTab = !!options.newTab
  if (searchQuery.value.trim() === '') return

  // 站内搜索模式
  if (uiStore.siteSearches.length > 1) {
    const urls = siteUrls(searchQuery.value.trim())
    if (!newTab) {
      searchQuery.value = ''
      uiStore.clearSiteSearch()
    }
    void openSearchTabs(urls, { inPlace: !newTab, foreground: true })
    return
  }
  if (uiStore.siteSearchContext) {
    const url = uiStore.siteSearchContext.urlTemplate.replace('{query}', encodeURIComponent(searchQuery.value.trim()))
    if (newTab) return openInNewTab(url, true)
    searchQuery.value = ''
    uiStore.clearSiteSearch()
    window.location.href = url
    return
  }

  // 颜色、算式、写了目标单位的换算等：复制结果，输入框保持不变；粘贴的文字里有链接：打开链接
  const action = smartEnter(smart.value, { color: colorIndex.value, char: charIndex.value }, options.ignoreLink)
  if (action) {
    runSmart(action, newTab)
    return
  }

  // 补全命中了快捷方式：直接打开
  if (activeShortcut.value) {
    const shortcut = activeShortcut.value
    if (newTab) return openInNewTab(shortcut.url, true)
    uiStore.setActiveShortcut(shortcut.id)
    searchQuery.value = ''
    window.location.href = shortcut.url
    return
  }

  // 补进输入框的常去网址：直接打开
  if (activeAutofill.value && !options.ignoreLink) {
    suggestions.remember(inline.value?.typed ?? typedQuery.value, activeAutofill.value.url)
    go(activeAutofill.value.url, newTab)
    return
  }

  const query = searchQuery.value
  const resolved: ResolvedInput = options.ignoreLink
    ? { kind: 'search', query: query.trim() }
    : resolveInput(query, { browserSchemes: true })
  if (resolved.kind === 'url') {
    if (!sensitive.value && /^https?:/i.test(resolved.url)) suggestions.remember(typedQuery.value, resolved.url)
    go(resolved.url, newTab)
    return
  }
  if (!resolved.query) return
  if (!newTab) leavePage()
  searchWeb(resolved.query, newTab)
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
      background-color: var(--search-suggestion-hover-bg-color);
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

  // 放不下时从左边截掉，右边的按键提示总留着
  justify-content: flex-end;
  overflow: clip;
  overflow-clip-margin: 4px;

  &.is-compact {
    .hint-color-item:not(.is-selected):not(.hint-char-glyph),
    .hint-zone-detail {
      display: none;
    }
  }

  > * {
    flex-shrink: 0;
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

  .hint-char-glyph {
    font-size: 15px;
    color: var(--text-primary-color);
  }

  .hint-char-name {
    max-width: 220px;
    display: inline-block;
    line-height: 24px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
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
    background-color: var(--search-suggestion-hover-bg-color);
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
