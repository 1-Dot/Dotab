<template>
  <!-- 挂到 body 上：页面容器会裁掉超出的部分 -->
  <Teleport to="body">
  <Transition name="suggest-pop">
    <ul v-if="visible" :id="listId" class="suggest-list" :class="{ 'is-dragging': dragging }" role="listbox" aria-label="推荐"
      :style="popupStyle" @mousedown="onListMouseDown">
      <template v-for="(row, i) in rows" :key="row.key">
      <!-- 空搜索框时按设备分组，组名不是可选的一行 -->
      <li v-if="groupHead(i)" class="suggest-group" role="presentation">
        <FluentIcon name="phone_laptop" :size="16" />{{ groupHead(i) }}
      </li>
      <li :id="`${listId}-${i}`" class="suggest-row"
        :class="{ 'is-selected': i === selected, 'is-url': row.kind === 'url' }" role="option"
        :aria-selected="i === selected" :title="row.kind === 'url' ? row.url : undefined"
        :draggable="row.kind !== 'search'" @dragstart="(e: DragEvent) => onDragStart(e, row)" @dragend="onDragEnd"
        @click="(e: MouseEvent) => emit('pick', row, e.ctrlKey || e.metaKey || e.shiftKey)"
        @auxclick="(e: MouseEvent) => e.button === 1 && emit('pick', row, true)">
        <!-- 图标：搜索联想是放大镜（人物、地点等有小图），网页是网站图标 -->
        <span class="row-icon" aria-hidden="true">
          <img v-if="row.kind === 'search' && row.image && !failed.has(row.key)" class="row-thumb" draggable="false" :src="row.image"
            alt="" loading="lazy" referrerpolicy="no-referrer" :style="row.color ? { backgroundColor: row.color } : undefined"
            @error="failed.add(row.key)" />
          <FluentIcon v-else-if="row.kind === 'search'" name="search" :size="16" />
          <img v-else-if="!failed.has(row.key)" class="row-favicon" draggable="false" :src="faviconOf(row.url)" alt="" loading="lazy"
            @error="failed.add(row.key)" />
          <FluentIcon v-else-if="row.kind === 'jump'" name="open" :size="16" class="is-accent" />
          <FluentIcon v-else name="globe" :size="16" />
        </span>
        <span class="row-text">
          <template v-if="row.kind === 'search'">
            <span class="row-main"><span v-if="row.prefix" class="row-prefix">{{ row.prefix }}</span><span
                v-for="(seg, j) in searchSegments(row.shown ?? row.text)" :key="j" :class="{ em: seg.hit }">{{ seg.text
                }}</span></span>
            <span v-if="row.detail" class="row-sub" :class="{ 'is-answer': row.answer }">{{ row.detail }}</span>
          </template>
          <template v-else-if="row.kind === 'jump'">
            <span class="row-main">打开{{ row.label }} <span class="em">{{ row.target }}</span></span>
            <span class="row-sub no-autospace">{{ displayUrl(row.url) }}</span>
          </template>
          <template v-else>
            <span v-if="row.title" class="row-main"><span v-for="(seg, j) in segments(row.title)" :key="j"
                :class="{ em: seg.hit }">{{ seg.text }}</span></span>
            <span class="row-sub no-autospace" :class="{ 'is-only': !row.title }"><span v-for="(seg, j) in segments(displayUrl(row.url))"
                :key="j" :class="{ em: seg.hit }">{{ seg.text }}</span></span>
          </template>
        </span>
        <!-- 同一个网页可能同时是打开的标签页、收藏和浏览记录，只列一次：能切换过去的最有用，星和删除照常 -->
        <span v-if="row.kind === 'url' && row.bookmarked" class="row-mark" title="收藏夹"
          aria-label="收藏夹"><FluentIcon name="star" :size="16" filled /></span>
        <span v-if="row.kind === 'url' && row.device && query.trim()" class="row-device" :title="'在 ' + row.device + ' 上开着'">
          <FluentIcon name="phone_laptop" :size="16" />{{ row.device }}
        </span>
        <span v-if="row.kind === 'url' && row.source === 'tab'" class="row-tag">
          <FluentIcon name="open" :size="16" />切换到此标签页
        </span>
        <button v-if="row.kind === 'url' && (row.inHistory || row.picked)" type="button"
          class="row-remove" :title="row.inHistory ? '从浏览记录中删除（Shift+Delete）' : '不再推荐（Shift+Delete）'"
          :aria-label="row.inHistory ? '从浏览记录中删除' : '不再推荐'"
          tabindex="-1" @click.stop="emit('remove', row)"><FluentIcon name="dismiss" :size="12" /></button>
      </li>
      </template>
      <!-- 站内搜索标签的网站有自己的联想、但要多一条权限时，在底部问一句（不是可选的一行，方向键不会停在这里） -->
      <li v-if="offer" class="suggest-offer" role="presentation">
        <FluentIcon name="search_sparkle" :size="16" class="offer-icon" />
        <span class="offer-text">用 {{ offer.name }} 自己的联想词</span>
        <button type="button" class="offer-accept" tabindex="-1" @click.stop="emit('accept-offer')">允许</button>
        <button type="button" class="offer-dismiss" tabindex="-1" title="不用，继续用搜索引擎的联想"
          aria-label="不用" @click.stop="emit('decline-offer')"><FluentIcon name="dismiss" :size="12" /></button>
      </li>
    </ul>
  </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { localFirstFavicon } from '../utils/favicon'
import FluentIcon from './FluentIcon.vue'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { displayUrl, queryTerms, SUGGESTION_DRAG_TYPE, type SuggestionRow, type UrlRow } from '../utils/suggest/rank'

const props = defineProps<{
  rows: SuggestionRow[]
  selected: number
  query: string
  visible: boolean
  listId: string
  popupStyle: Record<string, string>
  offer?: { name: string } | null
}>()

const emit = defineEmits<{
  pick: [row: SuggestionRow, newTab: boolean]
  remove: [row: UrlRow]
  press: []
  release: [dropped: boolean]
  'accept-offer': []
  'decline-offer': []
}>()

// 窗口矮、列表要滚动时，让选中的一行露出来
watch(
  () => props.selected,
  (i) => {
    if (i < 0) return
    void nextTick(() => document.getElementById(`${props.listId}-${i}`)?.scrollIntoView({ block: 'nearest' }))
  },
)

const failed = reactive(new Set<string>())

// --- 网页推荐可以拖走：拖到快捷方式区加成快捷方式，拖到底部的架子放进稍后读 ---
const dragging = ref(false)
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
// 空搜索框时每台设备的第一行上面放设备名
const groupHead = (i: number): string => {
  if (props.query.trim()) return ''
  const row = props.rows[i]
  if (row?.kind !== 'url' || !row.device) return ''
  const prev = props.rows[i - 1]
  return prev?.kind === 'url' && prev.device === row.device ? '' : row.device
}

const onDragStart = (event: DragEvent, row: SuggestionRow) => {
  const dt = event.dataTransfer
  if (!dt || row.kind === 'search') return
  const title = row.kind === 'url' ? row.title : row.label + ' ' + row.target
  dt.effectAllowed = 'copyLink'
  dt.setData('text/uri-list', row.url)
  dt.setData('text/plain', row.url)
  dt.setData('text/html', `<a href="${escapeHtml(row.url)}">${escapeHtml(title || row.url)}</a>`)
  dt.setData(SUGGESTION_DRAG_TYPE, row.url)
  // 拖起来以后列表让开，露出下面的快捷方式
  setTimeout(() => (dragging.value = true), 0)
}
const onDragEnd = (event: DragEvent) => {
  dragging.value = false
  emit('release', (event.dataTransfer?.dropEffect ?? 'none') !== 'none')
}
// 按住网页行时不能拦住默认行为，否则拖不起来；输入框暂时失焦，由搜索框接回来
const onListMouseDown = (event: MouseEvent) => {
  const target = event.target as Element
  if (event.button === 0 && target.closest('[draggable="true"]') && !target.closest('button')) {
    emit('press')
    return
  }
  event.preventDefault()
}

// 扩展里用 Chrome 自己缓存的网站图标（不联网）；开发模式里借用 Google 的图标服务
const faviconOf = (url: string): string => localFirstFavicon(url, 32)

const terms = computed(() => queryTerms(props.query))

interface Segment {
  text: string
  hit: boolean
}

// 把打过的词标出来
const segments = (text: string): Segment[] => {
  const lower = text.toLowerCase()
  const marks: boolean[] = Array.from({ length: text.length }, () => false)
  for (const term of terms.value) {
    let from = 0
    for (;;) {
      const i = lower.indexOf(term, from)
      if (i < 0) break
      for (let k = i; k < i + term.length; k++) marks[k] = true
      from = i + term.length
    }
  }
  const result: Segment[] = []
  for (let i = 0; i < text.length; i++) {
    const last = result[result.length - 1]
    if (last && last.hit === marks[i]) last.text += text[i]
    else result.push({ text: text[i], hit: marks[i] })
  }
  return result
}

// 搜索联想像地址栏一样反过来：打过的部分正常，联想出来的部分加粗
const searchSegments = (text: string): Segment[] => {
  const typed = props.query.trim()
  if (typed && text.toLowerCase().startsWith(typed.toLowerCase())) {
    return [
      { text: text.slice(0, typed.length), hit: false },
      { text: text.slice(typed.length), hit: true },
    ].filter((s) => s.text)
  }
  return [{ text, hit: false }]
}
</script>

<style lang="scss" scoped>
@use '@/styles/variables' as *;

// 和右键菜单同一种材质：半透明底、模糊、细边、同样的圆角和阴影
.suggest-list.is-dragging {
  visibility: hidden;
}

.suggest-list {
  position: fixed; // top、left、width 由搜索框给出
  z-index: 40;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  list-style: none;
  margin: 0;
  padding: 2px 0;
  background-color: var(--context-menu-bg-color);
  border-radius: 20px;
  corner-shape: superellipse(1.5);
  border: 0.5px solid var(--search-border-color);
  box-shadow: var(--shadow-flyout);
  backdrop-filter: blur(10px);
  font-family: var(--font-primary);
  cursor: default;
  user-select: none;
}

.suggest-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
  margin: 2px 4px;
  padding: 0 10px 0 14px;
  border-radius: 15px;
  corner-shape: superellipse(1.5);
  color: var(--text-primary-color);
  font-size: 14px;
  transition:
    background-color 0.08s ease,
    transform 0.08s ease;

  &:hover,
  &.is-selected {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:active {
    transform: scale(0.985);
  }

  // 键盘选中时左边亮一小条强调色，和设置侧栏一样
  &::before {
    content: '';
    position: absolute;
    left: 3px;
    top: 50%;
    width: 3px;
    height: 16px;
    border-radius: 2px;
    background: var(--accent-color);
    transform: translateY(-50%) scaleY(0);
    transition: transform 0.16s cubic-bezier(0.17, 0.84, 0.44, 1);
  }

  &.is-selected::before {
    transform: translateY(-50%) scaleY(1);
  }

  &:first-child {
    margin-top: 4px;
  }

  &:last-child {
    margin-bottom: 4px;
  }
}

.row-icon {
  flex: none;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary-color);

  .is-accent {
    color: var(--accent-color);
  }
}

.row-favicon {
  width: 16px;
  height: 16px;
}

.row-thumb {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  object-fit: cover;
}

.row-text {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  white-space: nowrap;
  overflow: hidden;
}

.row-main {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 500;

  .em {
    font-weight: 700;
  }
}

.row-sub {
  flex: 0 10000 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13px;
  font-weight: 400;
  color: var(--text-secondary-color);

  .em {
    color: var(--text-primary-color);
    font-weight: 600;
  }

  &.is-only {
    font-size: 14px;
    flex-shrink: 1;
  }

  // 天气、汇率等直接给出的答案，比简介醒目一点
  &.is-answer {
    color: var(--text-primary-color);
    font-weight: 500;
  }
}

.row-prefix {
  margin-right: 3px;
  color: var(--text-secondary-color);
  font-weight: 400;
}

.suggest-group {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px 4px 18px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary-color);
  cursor: default;

  &:not(:first-child) {
    margin-top: 4px;
  }
}

.row-device {
  flex: none;
  display: flex;
  align-items: center;
  gap: 5px;
  max-width: 160px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 12.5px;
  color: var(--text-secondary-color);
}

.row-tag {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--accent-color);
}

.row-mark {
  flex: none;
  display: flex;
  color: var(--text-secondary-color);
}

.row-remove {
  flex: none;
  width: 26px;
  height: 26px;
  margin-right: -4px;
  border: none;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: var(--text-secondary-color);
  opacity: 0;
  transition:
    opacity 0.1s ease,
    background-color 0.1s ease;

  &:hover {
    background-color: var(--context-menu-hover-bg-color);
    color: var(--text-primary-color);
  }
}

.suggest-row:hover .row-remove,
.suggest-row.is-selected .row-remove {
  opacity: 1;
}

// 底部问权限的一行：细线隔开，字小一号，不抢联想词的风头
.suggest-offer {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  margin: 4px 4px 4px;
  padding: 4px 6px 0 16px;
  border-top: 0.5px solid var(--search-border-color);
  font-size: 13px;
  color: var(--text-secondary-color);
  cursor: default;

  .offer-icon {
    flex: none;
    color: var(--text-secondary-color);
  }

  .offer-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  button {
    flex: none;
    border: none;
    background: transparent;
    font: inherit;
    cursor: default;
    transition:
      background-color 0.1s ease,
      transform 0.08s ease;

    &:hover {
      background-color: var(--context-menu-hover-bg-color);
    }

    &:active {
      transform: scale(0.96);
    }
  }

  .offer-accept {
    height: 28px;
    padding: 0 12px;
    border-radius: 14px;
    corner-shape: superellipse(1.5);
    font-weight: 600;
    color: var(--accent-color);
  }

  .offer-dismiss {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary-color);

    &:hover {
      color: var(--text-primary-color);
    }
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

@media (prefers-reduced-motion: reduce) {
  .suggest-pop-enter-active,
  .suggest-row::before {
    transition: opacity 0.1s ease;
  }

  .suggest-pop-enter-from {
    transform: none;
  }
}
</style>
