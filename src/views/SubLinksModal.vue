<template>
  <div class="sub-links-modal">
    <form @submit.prevent="handleSubmit">
      <div class="modal-body">
        <h2>子页面</h2>
        <p class="hint">右键“{{ shortcut?.name }}”时可以直接打开这些页面，按住 Ctrl 点击在新标签页打开。点名称前的图标可以换一个。</p>

        <TransitionGroup name="row" tag="div" class="rows">
          <div v-for="(row, index) in rows" :key="row.key" class="row">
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
import { computed, nextTick, ref, watch } from 'vue'
import { useShortcutsStore } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { useToastStore } from '../stores/toast'
import { presetSubLinks, subLinkName, subLinksOf, type SubLink } from '../data/subLinks'
import { resolveInput } from '../utils/url'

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

const toRows = (links: SubLink[]): Row[] => links.map((l) => ({ ...l, key: nextKey++ }))

watch(
  () => uiStore.subLinksShortcutId,
  () => {
    rows.value = shortcut.value ? toRows(subLinksOf(shortcut.value)) : []
  },
  { immediate: true },
)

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

const sameLinks = (a: SubLink[], b: SubLink[]) =>
  a.length === b.length &&
  a.every((link, i) => link.name === b[i].name && link.url === b[i].url && link.icon === b[i].icon)

const matchesPresets = computed(() => sameLinks(cleaned(), presets.value))

const addRow = () => {
  rows.value.push({ name: '', url: '', key: nextKey++ })
  const index = rows.value.length - 1
  void nextTick(() => urlInputs[index]?.focus())
}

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
  const links = cleaned()
  const bad = links.find((link) => !/^https?:\/\//i.test(link.url))
  if (bad) {
    toastStore.show(`“${bad.name}”的网址不对`)
    return
  }
  // 和预设一样就不单独存，以后预设更新了也能跟着更新
  const saved = await shortcutsStore.setSubLinks(
    target.id,
    sameLinks(links, presets.value) ? undefined : links,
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

  .row {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-bottom: 12px;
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

@media (prefers-reduced-motion: reduce) {
  .row-enter-active,
  .row-leave-active,
  .row-move {
    transition: none;
  }
}
</style>
