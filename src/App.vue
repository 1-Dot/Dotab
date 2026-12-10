<template>
  <div class="new-tab-page">
    <div class="content-container">
      <UserGreeting />
      <SearchBox />
      <TransitionGroup ref="gridRef" tag="div" name="shortcut" class="shortcuts-grid"
        :class="{ 'is-reordering': drag.active }">
        <ShortcutItem v-for="shortcut in displayShortcuts" :key="shortcut.id" :shortcut="shortcut"
          :data-shortcut-id="shortcut.id" :class="{ 'is-drag-placeholder': drag.active && drag.id === shortcut.id }"
          @pointerdown="onPointerDown" @contextmenu="(event: MouseEvent) => openContextMenu(event, shortcut)" />
        <AddShortcutButton key="add" @click="uiStore.openAddShortcutModal()" />
      </TransitionGroup>
    </div>
    <button class="settings-button btn btn--icon" @click="uiStore.openSettingsModal()"></button>

    <ModalDialog :is-open="uiStore.isAddShortcutModalOpen" @close="uiStore.closeAddShortcutModal()">
      <AddShortcutModal @close="uiStore.closeAddShortcutModal()" />
    </ModalDialog>

    <ModalDialog :is-open="uiStore.isSettingsModalOpen" @close="uiStore.closeSettingsModal()">
      <SettingsModalContent />
    </ModalDialog>

    <ModalDialog :is-open="uiStore.isLensModalOpen" @close="uiStore.closeLensModal()">
      <LensSearchPanel @close="uiStore.closeLensModal()" />
    </ModalDialog>

    <ContextMenu v-if="contextMenu.visible" :visible="contextMenu.visible" :x="contextMenu.x" :y="contextMenu.y"
      :shortcut="contextMenu.shortcut" @close="closeContextMenu" @edit="handleEditShortcut"
      @delete="handleDeleteShortcut" @search="handleSearchShortcut" />

    <!-- 拖拽排序时跟随指针的浮起副本 -->
    <Teleport to="body">
      <div v-if="drag.active && draggedShortcut" class="drag-ghost"
        :class="{ 'is-lifted': drag.lifted, 'is-landing': drag.landing }"
        :style="{ width: `${drag.width}px`, height: `${drag.height}px`, transform: `translate3d(${drag.x}px, ${drag.y}px, 0)` }"
        aria-hidden="true" @transitionend="onGhostTransitionEnd">
        <div class="drag-ghost-inner">
          <ShortcutItem :shortcut="draggedShortcut" tabindex="-1" />
        </div>
      </div>
    </Teleport>

    <ToastHost />
  </div>
</template>

<script setup lang="ts">
import { ref, watchEffect, onMounted, onUnmounted } from 'vue'
import UserGreeting from './components/UserGreeting.vue'
import SearchBox from './components/SearchBox.vue'
import ShortcutItem from './components/ShortcutItem.vue'
import AddShortcutButton from './components/AddShortcutButton.vue'
import ModalDialog from './components/ModalDialog.vue'
import AddShortcutModal from './views/AddShortcutModal.vue'
import SettingsModalContent from './views/SettingsModalContent.vue'
import LensSearchPanel from './views/LensSearchPanel.vue'
import ContextMenu from './components/ContextMenu.vue'
import ToastHost from './components/ToastHost.vue'

import { useUiStore } from './stores/ui'
import { useSettingsStore, type BackgroundSetting } from './stores/settings'
import { useShortcutsStore, type Shortcut } from './stores/shortcuts'
import { useToastStore } from './stores/toast'
import { findSiteSearchPattern } from './data/siteSearch'
import { useContextMenu } from './composables/useContextMenu'
import { useShortcutReorder } from './composables/useShortcutReorder'
import { DEFAULT_SHORTCUTS } from './data/defaultShortcuts'

const uiStore = useUiStore()
const settingsStore = useSettingsStore()
const shortcutsStore = useShortcutsStore()
const toastStore = useToastStore()

// --- 自定义背景 ---
const isDark = ref(window.matchMedia('(prefers-color-scheme: dark)').matches)
const mql = window.matchMedia('(prefers-color-scheme: dark)')
const onColorSchemeChange = (e: MediaQueryListEvent) => { isDark.value = e.matches }
onMounted(() => mql.addEventListener('change', onColorSchemeChange))
onUnmounted(() => mql.removeEventListener('change', onColorSchemeChange))

const applyBackground = (bg: BackgroundSetting) => {
  const body = document.body
  if (bg.type === 'color') {
    body.style.backgroundColor = bg.value
    body.style.backgroundImage = ''
  } else if (bg.type === 'image') {
    body.style.backgroundImage = `url(${bg.value})`
    body.style.backgroundSize = 'cover'
    body.style.backgroundPosition = 'center'
    body.style.backgroundRepeat = 'no-repeat'
    body.style.backgroundAttachment = 'fixed'
  } else {
    // default: 清除自定义背景，使用 CSS 变量
    body.style.backgroundColor = ''
    body.style.backgroundImage = ''
    body.style.backgroundSize = ''
    body.style.backgroundPosition = ''
    body.style.backgroundRepeat = ''
    body.style.backgroundAttachment = ''
  }
}

watchEffect(() => {
  const bg = isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight
  applyBackground(bg)
})

if (shortcutsStore.shortcuts.length === 0) {
  for (const shortcut of DEFAULT_SHORTCUTS) shortcutsStore.addShortcut(shortcut)
}

const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<Shortcut>()

const gridRef = ref<HTMLElement | null>(null)
const { drag, displayShortcuts, draggedShortcut, onPointerDown, onGhostTransitionEnd } =
  useShortcutReorder(gridRef)

const handleEditShortcut = (shortcut: Shortcut) => {
  uiStore.openEditShortcutModal(shortcut)
  closeContextMenu()
}

// 直接删除，提示条里可以撤销
const handleDeleteShortcut = (shortcut: Shortcut) => {
  closeContextMenu()
  const removed = shortcutsStore.deleteShortcut(shortcut.id)
  if (!removed) return
  toastStore.show(`已删除“${removed.shortcut.name}”`, {
    actionLabel: '撤销',
    action: () => shortcutsStore.restoreShortcut(removed.shortcut, removed.index),
  })
}

const handleSearchShortcut = (shortcut: Shortcut) => {
  const matched = findSiteSearchPattern(shortcut.url)
  if (matched) {
    uiStore.activateSiteSearch({ name: matched.name, urlTemplate: matched.urlTemplate })
  }
  closeContextMenu()
}
</script>

<style lang="scss" scoped>
@use './styles/variables' as *; // Keep SCSS variables for non-theme related things if any
@use 'sass:math';

.new-tab-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center; // 新增：使内容垂直居中
  padding-bottom: 20px;
  width: 100%;
  background-color: transparent; // 背景由 body 控制，支持自定义背景
  overflow-x: hidden;
  overflow-y: auto;
  position: relative;
}

.content-container {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 8 * $shortcut-wrapper-width + 7 * $shortcut-gap + ($shortcut-icon-container-size - $shortcut-wrapper-width);
}

.shortcuts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, $shortcut-wrapper-width);
  gap: $shortcut-gap;
  width: 8 * $shortcut-wrapper-width + 7 * $shortcut-gap;
  padding: 16px 0;
  margin-top: 7px;
  margin-left: math.div($shortcut-icon-container-size - $shortcut-wrapper-width, 2);
  margin-right: math.div($shortcut-icon-container-size - $shortcut-wrapper-width, 2);
  position: relative;
  /* For absolute positioning of dragging item if needed */
}

.shortcuts-grid {
  // 拖动时其他图标不响应悬停
  &.is-reordering > * {
    pointer-events: none;
  }

  // 拖动的那一项留出空位
  > .is-drag-placeholder {
    visibility: hidden;
  }

  // 其余图标让位的 FLIP 动画
  > .shortcut-move {
    transition: transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
}

.drag-ghost {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 1001;
  pointer-events: none;
  will-change: transform;

  &.is-landing {
    transition: transform 0.32s cubic-bezier(0.17, 0.84, 0.44, 1);
  }

  .drag-ghost-inner {
    transition: transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);
  }

  &.is-landing .drag-ghost-inner {
    transition-duration: 0.32s;
  }

  &.is-lifted .drag-ghost-inner {
    transform: scale(1.08);
  }

  :deep(.shortcut-icon-container) {
    transition: box-shadow 0.2s ease-out;
  }

  &.is-lifted :deep(.shortcut-icon-container) {
    box-shadow:
      0px 2px 6px 0px rgba(0, 0, 0, 0.12),
      0px 14px 32px 0px rgba(39, 49, 74, 0.22);
  }
}

.settings-button {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 2;
  color: var(--text-secondary-color);
  font-size: 22px;
  font-weight: 590;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  corner-shape: round;
  background-color: var(--search-bg-color);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);
  border: 0.5px solid var(--search-border-color);
  transition:
    background-color 0.15s ease,
    box-shadow 0.15s ease,
    transform 0.15s ease,
    color 0.15s ease;

  &:hover {
    background-color: var(--shortcut-item-hover-bg-color);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
    color: var(--text-primary-color);
  }

  &:active {
    transform: scale(0.92);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  }
}
</style>
