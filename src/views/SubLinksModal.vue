<template>
  <div class="sub-links-modal">
    <form @submit.prevent="handleSubmit">
      <div ref="bodyRef" class="modal-body">
        <h2>子页面</h2>
        <p class="hint">右键“{{ shortcut?.name }}”时可以直接打开这些页面，按住 Ctrl 点击在新标签页打开。最上面是菜单里的搜索，%s 是搜的词。点名称前的图标可以换一个，拖左边的点换顺序<template
            v-if="rows.length > SUB_LINK_MENU_LIMIT">，菜单只列前 {{ SUB_LINK_MENU_LIMIT }} 个</template>。</p>

        <!-- 和菜单里一样，搜索在子页面上面。清空就是不要；内置过的清空以后能一键填回来 -->
        <div class="search-row">
          <div class="form-group name-group search-label no-select">
            <FluentIcon name="search" :size="20" class="input-icon" />搜索
          </div>
          <div class="form-group url-group">
            <input v-model="search" type="text" class="input-field" :placeholder="builtInSearch ? '不要搜索' : 'https://…/search?q=%s'"
              aria-label="搜索网址" />
            <FluentIcon name="link" :size="20" class="input-icon" />
          </div>
          <button v-if="search.trim() || !builtInSearch" type="button" class="btn btn--secondary circle-button"
            :class="{ 'is-hidden': !search.trim() }" aria-label="不要搜索" title="不要搜索" @click="search = ''">
            <FluentIcon name="dismiss" :size="20" />
          </button>
          <button v-else type="button" class="btn btn--secondary circle-button" aria-label="恢复默认的搜索" title="恢复默认的搜索"
            @click="search = builtInSearch">
            <FluentIcon name="arrow_clockwise" :size="20" />
          </button>
        </div>

        <TransitionGroup name="row" tag="div" class="rows" :class="{ 'is-sorting-list': sort.sorting.value }">
          <div v-for="(row, index) in rows" :key="row.key" class="row" :class="sort.rowClass(index)" :style="sort.rowStyle(index)">
            <div class="row-line">
              <span v-if="rows.length > 1" class="grip no-select" title="拖动换顺序"
                @pointerdown="(e: PointerEvent) => sort.start(e, index)">
                <FluentIcon name="re_order_dots_vertical" :size="16" />
              </span>
              <div class="form-group name-group">
                <SubLinkIconPicker v-model="row.icon" :name="row.name" :url="row.url" />
                <input v-model="row.name" type="text" class="input-field name-input" placeholder="名称"
                  aria-label="名称" @focus="fillName(row)" />
              </div>
              <div class="form-group url-group">
                <input :ref="(el) => setUrlInput(el, index)" v-model="row.url" type="text" class="input-field"
                  placeholder="URL" aria-label="URL" @blur="fillName(row)" />
                <FluentIcon name="link" :size="20" class="input-icon" />
              </div>
              <button type="button" class="btn btn--secondary circle-button" aria-label="移除" title="移除"
                @click="removeRow(index)">
                <FluentIcon name="dismiss" :size="20" />
              </button>
            </div>
          </div>
        </TransitionGroup>

        <p v-if="rows.length === 0" class="empty">还没有子页面。</p>

        <div class="list-actions">
          <button type="button" class="btn btn--secondary" @click="addRow()">
            <FluentIcon name="add" :size="20" /> 添加
          </button>
          <button v-if="presets.length && !matchesPresets" type="button" class="btn btn--secondary"
            @click="resetToPresets">
            <FluentIcon name="arrow_clockwise" :size="20" /> 恢复默认
          </button>
        </div>

        <!-- 239 这个网站常去的几页（本机的浏览记录和开着的标签页），一点就加到上面 -->
        <Transition name="suggest">
          <div v-if="shownSuggestions.length" class="suggest">
            <p class="suggest-title" title="来自这台电脑上的浏览记录和开着的标签页">常去的页面</p>
            <TransitionGroup name="chip" tag="div" class="suggest-list">
              <button v-for="item in shownSuggestions" :key="item.url" type="button" class="suggest-chip"
                :title="item.url" @click="addSuggestion(item)">
                <SubLinkIcon :name="subLinkIcon(item)" />
                <span class="suggest-name">{{ item.name }}</span>
                <FluentIcon name="add" :size="16" class="suggest-add" />
              </button>
            </TransitionGroup>
          </div>
        </Transition>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn--secondary" @click="emit('close')">取消</button>
        <button type="submit" class="btn btn--primary"><FluentIcon name="save" :size="20" />保存</button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from '../components/FluentIcon.vue'
import SubLinkIconPicker from '../components/SubLinkIconPicker.vue'
import SubLinkIcon from '../components/SubLinkIcon.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { moveItem, useShortcutsStore } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { useToastStore } from '../stores/toast'
import { findSiteSearchPattern, readSearchInput, showTemplate } from '../data/siteSearch'
import { presetSubLinks, sameLinks, SUB_LINK_MENU_LIMIT, subLinkName, subLinksOf, type SubLink } from '../data/subLinks'
import { useListSort } from '../composables/useListSort'
import { resolveInput } from '../utils/url'
import { subLinkIcon } from '../data/subLinkIcons'
import { shortcutUrlKey } from '../utils/newShortcut'
import { loadSiteVisits, rankSubLinkSuggestions, type SubLinkSuggestion } from '../utils/subLinkSuggestions'

// github.com/pulls 这种没写 https 的也认
const normalizeUrl = (input: string): string | null => {
  const resolved = resolveInput(input)
  return resolved.kind === 'url' ? resolved.url : null
}

const emit = defineEmits<{ close: [] }>()

const shortcutsStore = useShortcutsStore()
const uiStore = useUiStore()
const toastStore = useToastStore()

interface Row extends SubLink {
  key: number
}

let nextKey = 0
const rows = ref<Row[]>([])
const urlInputs: HTMLInputElement[] = []
const setUrlInput = (el: unknown, index: number) => {
  if (el instanceof HTMLInputElement) urlInputs[index] = el
}

const shortcut = computed(
  () => shortcutsStore.shortcuts.find((s) => s.id === uiStore.subLinksShortcutId) ?? null,
)
const presets = computed(() => (shortcut.value ? presetSubLinks(shortcut.value.url) : []))

// --- 搜索 ---
const search = ref('')
const builtInSearch = computed(() => {
  const site = shortcut.value && findSiteSearchPattern(shortcut.value.url)
  return site ? showTemplate(site.urlTemplate) : ''
})

const toRows = (links: SubLink[]): Row[] => links.map((l) => ({ ...l, key: nextKey++ }))

// --- 常去的页面 ---
// 多读几个备着：上面已有的、加过的不显示，删掉一行它又会回来
const suggestions = ref<SubLinkSuggestion[]>([])
let loadId = 0

async function loadSuggestions() {
  const id = ++loadId
  const target = shortcut.value
  suggestions.value = []
  if (!target) return
  const visits = await loadSiteVisits(target.url).catch(() => [])
  if (id !== loadId) return
  suggestions.value = rankSubLinkSuggestions(target, visits, [], { max: 12 })
}

watch(
  () => uiStore.subLinksShortcutId,
  () => {
    rows.value = shortcut.value ? toRows(subLinksOf(shortcut.value)) : []
    const own = shortcut.value?.search
    search.value = own === undefined ? builtInSearch.value : showTemplate(own)
    void loadSuggestions()
  },
  { immediate: true },
)

const rowKeys = computed(
  () => new Set(rows.value.map((row) => row.url.trim()).filter(Boolean).map((url) => shortcutUrlKey(normalizeUrl(url) ?? url))),
)
const shownSuggestions = computed(() =>
  suggestions.value.filter((item) => !rowKeys.value.has(shortcutUrlKey(item.url))).slice(0, 6),
)

const addSuggestion = (item: SubLinkSuggestion) => {
  rows.value.push({ name: item.name, url: item.url, key: nextKey++ })
}

const cleaned = (): SubLink[] =>
  rows.value
    .map((row) => ({ name: row.name.trim(), url: row.url.trim(), icon: row.icon }))
    .filter((row) => row.url)
    .map((row): SubLink => {
      const url = normalizeUrl(row.url) ?? row.url
      const link: SubLink = { name: row.name || subLinkName(url), url }
      // 没选过图标的不存，菜单里按名称和网址自动配
      return row.icon ? { ...link, icon: row.icon } : link
    })

const matchesPresets = computed(() => sameLinks(cleaned(), presets.value))

const addRow = () => {
  rows.value.push({ name: '', url: '', key: nextKey++ })
  const index = rows.value.length - 1
  void nextTick(() => urlInputs[index]?.focus())
}

// 拖每行左边的点换顺序，和右键菜单里拖着排一样；这里连菜单里列不下的也能排
const bodyRef = ref<HTMLElement | null>(null)
const sort = useListSort({
  root: () => bodyRef.value?.querySelector<HTMLElement>('.rows') ?? null,
  rows: () => Array.from(bodyRef.value?.querySelectorAll<HTMLElement>('.row:not(.row-leave-active) > .row-line') ?? []),
  onSort: (from, to) => {
    rows.value = moveItem(rows.value, from, to)
  },
  scroller: () => bodyRef.value,
})

const removeRow = (index: number) => {
  rows.value.splice(index, 1)
}

const resetToPresets = () => {
  rows.value = toRows(presets.value)
}

// 填好网址后，名称空着就按网址猜一个
const fillName = (row: Row) => {
  if (row.name.trim() || !row.url.trim()) return
  row.name = subLinkName(normalizeUrl(row.url.trim()) ?? row.url.trim())
}

const handleSubmit = async () => {
  const target = shortcut.value
  if (!target) {
    emit('close')
    return
  }
  const searchInput = readSearchInput(search.value, target.url)
  if (!searchInput.ok) {
    toastStore.show(searchInput.error)
    return
  }
  const links = cleaned()
  const bad = links.find((link) => !/^https?:\/\//i.test(link.url))
  if (bad) {
    toastStore.show(`“${bad.name}”的网址不对`)
    return
  }
  // 和预设一样就不单独存，以后预设更新了也能跟着更新
  const saved = await shortcutsStore.setMenu(
    target.id,
    sameLinks(links, presets.value) ? undefined : links,
    searchInput.search,
  )
  if (saved) emit('close')
}
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

// 外框和添加快捷方式对话框一样
.sub-links-modal {
  padding: 18px;

  .modal-body {
    margin: -18px;
    padding: 27px;
    padding-bottom: 14px;
    margin-bottom: -14px;
    border-bottom-left-radius: 40px;
    border-bottom-right-radius: 40px;
    outline: 1px solid var(--modal-body-border-color);
    corner-shape: superellipse(1.5);
    background-color: var(--modal-bg-color);
    max-height: 70vh;
    overflow-y: auto;
  }

  h2 {
    font-size: 22px;
    font-weight: 600;
    color: var(--text-primary-color);
    margin-top: 0;
    margin-bottom: 8px;
  }

  .hint {
    margin: 0 0 22px;
    font-size: 13px;
    color: var(--text-secondary-color);
  }

  .rows {
    position: relative;
  }

  // 列和下面的子页面对齐，左边是字，不是输入框
  .search-row {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-bottom: 12px;
  }

  .search-label {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    padding-left: 42px;
    font-size: 14px;
    color: var(--text-primary-color);
  }

  // 没有搜索可清时留着位置，打字时输入框不变宽
  .is-hidden {
    visibility: hidden;
  }

  .row {
    margin-bottom: 12px;

    // 拿起来的那一行盖在别的行上面
    &.is-raised {
      position: relative;
      z-index: 1;
    }
  }

  // 拖着换顺序时挪的是这一层；松手后退回原位的时长和曲线要和 .row-move 一样（见 useListSort）
  .row-line {
    position: relative;
    display: flex;
    align-items: center;
    gap: 9px;
    translate: var(--shift, none);
    transition: translate 0.24s cubic-bezier(0.17, 0.84, 0.44, 1);
  }

  .is-sorting .row-line {
    transition: none;
  }

  // 拖着的时候指针可能滑到别的输入框上：不响应，光标也不变
  .is-sorting-list {
    cursor: grabbing;

    .row {
      pointer-events: none;
    }
  }

  // 放在行左边的留白里，不挤输入框
  .grip {
    position: absolute;
    left: -23px;
    top: 0;
    bottom: 0;
    display: grid;
    place-items: center;
    width: 23px;
    color: var(--text-secondary-color);
    opacity: 0.45;
    cursor: grab;
    transition: opacity 0.15s ease;
  }

  .row:hover .grip {
    opacity: 0.8;
  }

  .is-sorting .grip {
    opacity: 1;
  }

  .form-group {
    position: relative;
    height: 43px;
    min-width: 0;

    .input-icon {
      position: absolute;
      pointer-events: none;
      top: 50%;
      left: 16px;
      transform: translateY(-50%);
    }

    .input-field {
      padding-left: 42px;
    }
  }

  // 名称前面是可以点的图标
  .name-group {
    flex: 0 0 132px;

    .name-input {
      padding-left: 42px;
    }
  }

  .url-group {
    flex: 1 1 auto;
    min-width: 0;
  }

  .circle-button {
    min-width: 43px;
    width: 43px;
    padding: 0;
    border-radius: 50%;
    corner-shape: superellipse(1) !important;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .empty {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--text-secondary-color);
  }

  .list-actions {
    display: flex;
    gap: 9px;
    margin-top: 4px;
    margin-bottom: 12px;
  }

  // 常去的页面：一排小块，和上面的行一样左对齐；点了就变成上面的一行
  .suggest {
    margin-bottom: 12px;
  }

  .suggest-title {
    margin: 6px 0 8px;
    font-size: 13px;
    color: var(--text-secondary-color);
  }

  .suggest-list {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .suggest-chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    max-width: 100%;
    height: 34px;
    padding: 0 9px 0 10px;
    border: 0;
    border-radius: 12px;
    corner-shape: superellipse(1.5);
    background-color: var(--context-menu-hover-bg-color);
    color: var(--text-primary-color);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: default;
    transition:
      background-color 0.08s ease,
      transform 0.08s ease;

    &:hover {
      background-color: color-mix(in srgb, var(--text-primary-color) 11%, transparent);
    }

    &:active {
      transform: scale(0.95);
    }

    &:focus-visible {
      outline: 2px solid var(--accent-color);
      outline-offset: 1px;
    }

    .suggest-name {
      min-width: 0;
      max-width: 13em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .suggest-add {
      color: var(--text-secondary-color);
    }
  }

  .modal-actions {
    display: flex;
    justify-content: center;
    gap: 12px;
    margin-top: 30px;

    .btn {
      min-width: 192px;
    }
  }
}

// 行的进出：高度不跳，轻轻淡入淡出
.row-enter-active,
.row-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.24s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.row-enter-from,
.row-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.row-leave-active {
  position: absolute;
  left: 0;
  right: 0;
}

.row-move {
  transition: transform 0.24s cubic-bezier(0.17, 0.84, 0.44, 1);
}

// 常去的页面：整块读到后淡入；点掉一个时它缩没，旁边的挪过来
.suggest-enter-active {
  transition: opacity 0.2s ease;
}

.suggest-enter-from {
  opacity: 0;
}

.suggest-leave-active {
  transition: opacity 0.12s ease;
}

.suggest-leave-to {
  opacity: 0;
}

.chip-enter-active,
.chip-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.chip-enter-from,
.chip-leave-to {
  opacity: 0;
  transform: scale(0.9);
}

.chip-leave-active {
  position: absolute;
}

.chip-move {
  transition: transform 0.24s cubic-bezier(0.17, 0.84, 0.44, 1);
}

@media (prefers-reduced-motion: reduce) {
  .sub-links-modal .row-line,
  .row-enter-active,
  .row-leave-active,
  .row-move,
  .chip-enter-active,
  .chip-leave-active,
  .chip-move,
  .suggest-enter-active,
  .suggest-leave-active {
    transition: none;
  }
}
</style>
