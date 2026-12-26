<template>
  <div class="new-tab-page" :class="{ 'no-entrance': !settingsStore.entranceAnimation || returning }">
    <div class="content-container">
      <UserGreeting />
      <SearchBox ref="searchBoxRef" :text-over="textOver" @focus-grid="focusGridItem(0)" />
      <TransitionGroup ref="gridRef" tag="div" name="shortcut" class="shortcuts-grid"
        :class="{ 'is-reordering': drag.active, 'is-link-over': linkOver }" @keydown="onGridKeydown"
        @before-leave="pinForLeave">
        <ShortcutItem v-for="shortcut in displayShortcuts" :key="shortcut.id" :shortcut="shortcut"
          :data-shortcut-id="shortcut.id" :class="{
            'is-drag-placeholder': drag.active && drag.id === shortcut.id,
            'is-landing-slot': landingIds.has(shortcut.id),
            'is-match': uiStore.matchedShortcutId === shortcut.id,
            'is-pressed': heldShortcut?.id === shortcut.id,
            'is-taking-in': drag.takeInId === shortcut.id || imageOverId === shortcut.id,
          }" :mod-hint="modHint" :drop-hint="imageOverId === shortcut.id ? IMAGE_HINT : dropHintFor(shortcut.id)" link-drag
          :renaming="renamingId === shortcut.id" @rename="finishRename" @pointerdown="onPointerDown" @dragstart="(event: DragEvent) => onDragStart(event, shortcut)"
          @contextmenu="(event: MouseEvent) => openContextMenu(event, shortcut)" />
        <AddShortcutButton key="add" :label="linkOver ? '松开添加' : 'Add'" @click="uiStore.openAddShortcutModal()" />
      </TransitionGroup>
    </div>

    <ModalDialog :is-open="uiStore.isAddShortcutModalOpen" @close="uiStore.closeAddShortcutModal()">
      <AddShortcutModal @close="uiStore.closeAddShortcutModal()" />
    </ModalDialog>

    <ModalDialog :is-open="!!uiStore.subLinksShortcutId" @close="uiStore.closeSubLinksModal()">
      <SubLinksModal @close="uiStore.closeSubLinksModal()" />
    </ModalDialog>

    <SettingsPane />

    <ModalDialog :is-open="uiStore.isLensModalOpen" @close="uiStore.closeLensModal()">
      <LensSearchPanel @close="uiStore.closeLensModal()" />
    </ModalDialog>

    <ContextMenu v-if="contextMenu.visible" :visible="contextMenu.visible" :x="contextMenu.x" :y="contextMenu.y"
      :shortcut="contextMenu.shortcut" :flip-up="contextMenu.flipUp" :dragged-tab-id="draggedTabId" :by-keyboard="contextMenu.byKeyboard" @close="closeContextMenu" @edit="handleEditShortcut"
      @delete="handleDeleteShortcut" @search="handleSearchShortcut" @sub-links="handleSubLinks"
      @open="handleOpenSubLink" @switch-tab="handleSwitchTab" @tab-closed="handleTabClosed" @close-extras="handleCloseExtras" @drag-link="handleDragSubLink" @sort-link="handleSortSubLink"
      @drag-tab="handleDragTab" @add="handleBlankAdd"
      @settings="handleBlankSettings" />

    <!-- 拖拽排序时跟随指针的浮起副本 -->
    <Teleport to="body">
      <div v-for="ghost in ghosts" :key="ghost.key" class="drag-ghost" :data-ghost-key="ghost.key" :class="{
          'is-lifted': ghost.lifted,
          'is-landing': ghost.landing,
          'is-outside': ghost.outside,
          'is-born': ghost.born,
          'is-taken': ghost.lifted && (!!drag.takeInId || drag.shelf === 'over'),
          'is-absorbing': ghost.absorbing,
        }" :style="{ width: `${ghost.width}px`, height: `${ghost.height}px`, transform: `translate3d(${ghost.x}px, ${ghost.y}px, 0)` }"
        aria-hidden="true" @transitionend="(event: TransitionEvent) => onGhostTransitionEnd(event, ghost)">
        <div class="drag-ghost-inner">
          <ShortcutItem :shortcut="ghost.shortcut" tabindex="-1" />
        </div>
      </div>
    </Teleport>

    <ReadLaterShelf :link-dragging="linkDragging || !!drag.shelf" :over="shelfOver || drag.shelf === 'over'" />

    <ToastHost />

    <WallpaperCredit />

    <PageBackdrop />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import UserGreeting from './components/UserGreeting.vue'
import SearchBox from './components/SearchBox.vue'
import ShortcutItem from './components/ShortcutItem.vue'
import AddShortcutButton from './components/AddShortcutButton.vue'
import ModalDialog from './components/ModalDialog.vue'
import ContextMenu from './components/ContextMenu.vue'
import ToastHost from './components/ToastHost.vue'
import PageBackdrop from './components/PageBackdrop.vue'
import WallpaperCredit from './components/WallpaperCredit.vue'
import ReadLaterShelf from './components/ReadLaterShelf.vue'
import { stripTracking } from './utils/cleanUrl'
import { pinForLeave } from './utils/pinLeave'
import { cleanImages } from './utils/imageStore'
import { isReturning, playReturnAnimation } from './utils/openReturn'
import { openApart, openPage } from './open/openPage'
import { boxSpot, gridSpot } from './open/spot'

import { useUiStore } from './stores/ui'
import { useSettingsStore } from './stores/settings'
import { useShortcutsStore, type Shortcut } from './stores/shortcuts'
import { useToastStore } from './stores/toast'
import { siteSearchOf } from './data/siteSearch'
import type { SubLink } from './data/subLinks'
import type { OpenTab } from './utils/openTabMatch'
import { reopenTab } from './utils/suggest/browser'
import { clipTitle } from './model/readLater'
import { useContextMenu } from './composables/useContextMenu'
import { useShortcutReorder, type DropHint } from './composables/useShortcutReorder'
import { useSubLinkMoves } from './composables/useSubLinkMoves'
import { useSync } from './composables/useSync'
import { useModifierHint } from './composables/useModifierHint'
import { usePageBackground } from './composables/usePageBackground'
import { useWallpaperPeek } from './composables/useWallpaperPeek'
import { useIsDark } from './composables/useTheme'
import { effectiveBackground } from './wallpaper/page'
import { useExternalData } from './composables/useExternalData'
import { useGridKeyboard } from './composables/useGridKeyboard'
import { useRename } from './composables/useRename'
import { useReadLaterDropped } from './composables/useReadLaterDropped'
import { usePageDrop } from './composables/usePageDrop'
import { useExtraTabs } from './composables/useExtraTabs'

// 子页面编辑框用到时再加载
// 对话框和设置面板不在第一屏，单独打包，页面先显示出来；空闲时预先加载，第一次打开不用等
const loadAddShortcut = () => import('./views/AddShortcutModal.vue')
const loadSettings = () => import('./views/SettingsPane.vue')
const loadLens = () => import('./views/LensSearchPanel.vue')
const loadSubLinks = () => import('./views/SubLinksModal.vue')
const AddShortcutModal = defineAsyncComponent(loadAddShortcut)
const SettingsPane = defineAsyncComponent(loadSettings)
const LensSearchPanel = defineAsyncComponent(loadLens)
const SubLinksModal = defineAsyncComponent(loadSubLinks)
const preloadPanels = () => {
  for (const load of [loadSettings, loadAddShortcut, loadLens, loadSubLinks]) void load().catch(() => undefined)
  // 以前存的原图缩小一次，再清掉没有设置在用的图
  void import('./utils/shrinkStoredImages').then(({ shrinkStoredImages }) => shrinkStoredImages()).then(() => cleanImages()).catch(() => undefined)
}

const uiStore = useUiStore()
const settingsStore = useSettingsStore()
// 从网站后退回来时页面收回到图标，这时不播入场动画
const returning = isReturning()
onMounted(() => playReturnAnimation(settingsStore.openAnimation))
// 打开或添加链接前去掉跟踪参数（设置里能关）
const cleanLink = (url: string) => (settingsStore.suggest.stripTracking ? stripTracking(url) : url)
const shortcutsStore = useShortcutsStore()
const toastStore = useToastStore()

// --- 深浅色、强调色和自定义背景 ---
usePageBackground()

// 背景是图片时，在空白处按住可以看没有模糊、没有底色的原图（开着对话框或设置时不管）
const isDark = useIsDark()
useWallpaperPeek(
  computed(() => {
    const bg = effectiveBackground(isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight)
    return bg.type === 'image' && !!bg.value && !uiStore.isAnyModalOpen
  }),
)

// 第一次用（没有快捷方式）时放几个默认的。默认图标是内嵌图片，比较大，只在这时才加载
if (shortcutsStore.shortcuts.length === 0) {
  void import('./data/defaultShortcuts').then(({ DEFAULT_SHORTCUTS }) => {
    if (shortcutsStore.shortcuts.length === 0) void shortcutsStore.addShortcuts(DEFAULT_SHORTCUTS)
  })
}

// 登录同一个 Google 账号的电脑之间同步（设置里打开）
useSync()

// 别的新标签页改了数据，这里跟着更新
useExternalData()

// 在网页或标签栏上放进稍后读时挤掉了旧的，在这里说一声
useReadLaterDropped()

const isModalOpen = () => uiStore.isAnyModalOpen

const { contextMenu, heldShortcut, openContextMenu, closeContextMenu } = useContextMenu<Shortcut | null>()

// 在图标以外的空白处右键：同一种菜单，放“添加快捷方式”和“设置”
const onPageContextMenu = (event: MouseEvent) => {
  if (event.defaultPrevented || isModalOpen()) return
  const target = event.target as HTMLElement
  if (target.closest('input, textarea, a, button, dialog, [popover], .context-menu, .search-box-wrapper, .shortcut-item-wrapper, .read-later')) return
  event.preventDefault()
  openContextMenu(event, null)
}
// 页面内容不一定占满整个窗口，所以监听在 window 上
onMounted(() => window.addEventListener('contextmenu', onPageContextMenu))
onUnmounted(() => window.removeEventListener('contextmenu', onPageContextMenu))

const handleBlankAdd = () => {
  closeContextMenu()
  uiStore.openAddShortcutModal()
}

const handleBlankSettings = () => {
  closeContextMenu()
  uiStore.openSettingsModal()
}

const { sortLink } = useSubLinkMoves()

const gridRef = ref<HTMLElement | null>(null)
const {
  drag,
  ghosts,
  landingIds,
  displayShortcuts,
  dropHintFor,
  draggedTabId,
  onPointerDown,
  takeSubLinkOut,
  onOpenPagePointerDown,
  onDragStart,
  onGhostTransitionEnd,
} = useShortcutReorder(gridRef, { visible: () => contextMenu.visible, close: closeContextMenu })

// 拖着快捷方式排序时背景暗一点、糊一点，被拖的那个更浮起来（样式在 PageBackdrop）
watch(
  () => drag.active,
  (on) => document.documentElement.classList.toggle('is-shortcut-drag', on),
)
onUnmounted(() => document.documentElement.classList.remove('is-shortcut-drag'))

// 子页面被拖出了右键菜单
const handleDragSubLink = (event: PointerEvent, link: SubLink) => {
  if (contextMenu.shortcut) takeSubLinkOut(event, contextMenu.shortcut, link)
}

// 子页面在右键菜单里拖着换了顺序。菜单还开着，跟着用改过的那一份；没存下时顺序会退回去，再换一次
const handleSortSubLink = (shortcut: Shortcut, link: SubLink, to: number) => {
  const refreshMenu = () => {
    if (contextMenu.shortcut?.id !== shortcut.id) return
    contextMenu.shortcut = shortcutsStore.shortcuts.find((s) => s.id === shortcut.id) ?? contextMenu.shortcut
  }
  void sortLink(shortcut.id, link, to).then(refreshMenu)
  refreshMenu()
}

// 从右键菜单里往外拖开着的标签页
const handleDragTab = (event: PointerEvent, tab: OpenTab) => {
  if (!contextMenu.shortcut) return
  onOpenPagePointerDown(event, contextMenu.shortcut, { id: tab.id, url: cleanLink(tab.url), title: tab.title ?? '' })
}

// 在右键菜单里用中键关掉了一页，菜单还开着，能接着关
const handleTabClosed = (tab: OpenTab, label: string) => {
  toastStore.show(`已关掉“${clipTitle(label)}”`, { actionLabel: '撤销', action: () => void reopenTab(tab.url) })
}

const closeExtraTabs = useExtraTabs()
const handleCloseExtras = (groups: OpenTab[][]) => {
  closeContextMenu()
  void closeExtraTabs(groups)
}

// 从右键菜单打开时页面从点的那一行展开，后退时收回到这个快捷方式的图标。菜单收掉之前先记下位置
const menuSpot = (row: HTMLElement) => boxSpot(row, { plate: '.mi', glyph: '.sub-link-icon, .tab-icon > *' })

// 切到右键菜单里点的那个标签页；它刚好关了就在这里打开那一页
const handleSwitchTab = (tab: OpenTab, row: HTMLElement) => {
  openPage({ url: tab.url, from: menuSpot(row), home: contextMenu.shortcut?.id, switchTo: tab })
  closeContextMenu()
}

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

const handleSubLinks = (shortcut: Shortcut) => {
  closeContextMenu()
  uiStore.openSubLinksModal(shortcut.id)
}

const handleOpenSubLink = (url: string, newTab: boolean, row: HTMLElement) => {
  if (newTab) openApart(url)
  else openPage({ url, from: menuSpot(row), home: contextMenu.shortcut?.id, switchTo: 'page' })
  closeContextMenu()
}

const handleSearchShortcut = (shortcut: Shortcut) => {
  const matched = siteSearchOf(shortcut)
  if (matched) {
    uiStore.activateSiteSearch({ name: matched.name, urlTemplate: matched.urlTemplate })
  }
  closeContextMenu()
}

// --- 键盘操作 ---
const searchBoxRef = ref<InstanceType<typeof SearchBox> | null>(null)

const gridElement = (): HTMLElement | null => {
  const value = gridRef.value as unknown
  if (value instanceof HTMLElement) return value
  const el = (value as { $el?: unknown } | null)?.$el
  return el instanceof HTMLElement ? el : null
}

const { focusGridItem, onGridKeydown } = useGridKeyboard(gridElement, {
  focusSearch: () => searchBoxRef.value?.focus(),
  deleteShortcut: handleDeleteShortcut,
})

// F2 原地改名
const { renamingId, finishRename } = useRename(gridElement, {
  blocked: () => isModalOpen() || contextMenu.visible || drag.active,
})

const isTextField = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el as HTMLElement).isContentEditable)

// 修饰键预览：弹窗、右键菜单、拖动时不出现；光标在输入框里时，只有鼠标停在快捷方式上才出现（免得打大写字母时闪）
const { hint: modHint } = useModifierHint(
  () =>
    isModalOpen() ||
    contextMenu.visible ||
    drag.active ||
    !!renamingId.value ||
    (isTextField(document.activeElement) && !document.querySelector('.shortcut-item-wrapper:hover')),
)

const onWindowKeydown = (event: KeyboardEvent) => {
  if (isModalOpen() || contextMenu.visible || drag.active) return
  const active = document.activeElement

  // Alt+1…9 打开第几个快捷方式
  if (event.altKey && !event.ctrlKey && !event.metaKey && /^Digit[1-9]$/.test(event.code)) {
    const shortcut = shortcutsStore.shortcuts[Number(event.code.slice(5)) - 1]
    if (shortcut) {
      event.preventDefault()
      uiStore.setActiveShortcut(shortcut.id)
      openPage({
        url: shortcut.url,
        from: gridSpot(shortcut.id),
        home: shortcut.id,
        switchTo: 'site',
        onSwitched: () => uiStore.setActiveShortcut(null),
      })
    }
    return
  }

  if (isTextField(active)) return
  if (event.ctrlKey || event.metaKey || event.altKey) return

  if (event.key === '/') {
    event.preventDefault()
    searchBoxRef.value?.focus()
    return
  }
  // 在空白处直接打字：把焦点交给搜索框，这个字会落进去
  if ((event.key.length === 1 && event.key !== ' ') || event.key === 'Process' || event.isComposing) {
    searchBoxRef.value?.focus()
  }
}

// --- 粘贴、拖进图片识图（停在图标上就换成它的图标），拖进链接加快捷方式或放进稍后读，拖进文字放进搜索框 ---
const IMAGE_HINT: DropHint = { icon: 'image', label: '换成这张图' }
const { linkOver, linkDragging, shelfOver, imageOverId, textOver } = usePageDrop({
  isModalOpen,
  isTextField,
  cleanLink,
  dropText: (text) => searchBoxRef.value?.dropText(text),
})

onMounted(() => {
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => void })
    .requestIdleCallback
  if (idle) idle(preloadPanels, { timeout: 2000 })
  else setTimeout(preloadPanels, 500)
  window.addEventListener('keydown', onWindowKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onWindowKeydown)
})
</script>

<style lang="scss" scoped>
@use './styles/variables' as *; // Keep SCSS variables for non-theme related things if any
@use 'sass:math';

.new-tab-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center; // 新增：使内容垂直居中
  padding-bottom: calc(20px + var(--shelf-space, 0px));
  width: 100%;
  background-color: transparent; // 背景由 body 控制，支持自定义背景
  overflow-x: hidden;
  overflow-y: auto;
  position: relative;
  // 页面按内容高度居中，上沿正好贴着头像。多留 16px 再用负外边距抵回去，
  // 位置不变，头像的焦点描边和悬停阴影就不会被这里的 overflow 裁掉
  padding-top: 16px;
  margin-top: -16px;
}

// 入场：问候、搜索框、图标依次淡入并上升 8px，前后差 0.05 秒。设置里可以关掉
@media (prefers-reduced-motion: no-preference) {
  .new-tab-page:not(.no-entrance) .content-container > * {
    animation: page-rise 0.48s cubic-bezier(0.17, 0.84, 0.44, 1) backwards;
  }

  .new-tab-page:not(.no-entrance) .content-container > :nth-child(2) {
    animation-delay: 0.05s;
  }

  .new-tab-page:not(.no-entrance) .content-container > :nth-child(3) {
    animation-delay: 0.1s;
  }
}

@keyframes page-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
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
  // 拖着链接经过页面时，“添加”变成落点
  border-radius: 30px;
  transition: background-color 0.2s ease;

  // 拖动时其他图标不响应悬停
  &.is-reordering > * {
    pointer-events: none;
  }

  // 拖动的那一项留出空位
  > .is-drag-placeholder {
    visibility: hidden;
  }

  // 副本还在飞回来：格子先透明，但照常能点、能悬停、能右键、能再拖，副本落下时接上
  > .is-landing-slot:not(.is-drag-placeholder) {
    opacity: 0;
  }

  // 其余图标让位的 FLIP 动画
  > .shortcut-move {
    transition: transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  // 新加入（拖进链接、撤销删除）的图标弹出来
  > .shortcut-enter-active {
    animation: shortcut-born 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  // 删除的图标原地缩小淡出（位置在离开前钉住），其余图标同时平滑补位
  > .shortcut-leave-active {
    transition:
      opacity 0.16s ease-in,
      transform 0.16s ease-in;
    pointer-events: none;
    z-index: 0;
  }

  > .shortcut-leave-to {
    opacity: 0;
    transform: scale(0.6);
  }

  &.is-link-over {
    background-color: rgba(var(--accent-color-rgb), 0.06);
  }
}

@keyframes shortcut-born {
  from {
    transform: scale(0.4);
    opacity: 0;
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

  // 拖出窗口（去书签栏、别的窗口）时副本先隐去
  &.is-outside {
    opacity: 0;
  }

  // 停在能收它的图标上、停在稍后读架子上：缩小一圈，露出下面亮起来的地方，名字先隐去。
  // 上移 5px 是让它绕图标方块的中心缩小，而不是绕整格（图标加名字）的中心
  :deep(.shortcut-name) {
    transition: opacity 0.15s ease-out;
  }

  &.is-taken .drag-ghost-inner {
    transform: translateY(-5px) scale(0.56);
  }

  &.is-taken :deep(.shortcut-name),
  &.is-absorbing :deep(.shortcut-name) {
    opacity: 0;
  }

  // 从右键菜单里拿出来的：从小到大浮出来
  &.is-born .drag-ghost-inner {
    transition:
      transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1),
      opacity 0.12s ease-out;
  }

  &.is-born:not(.is-lifted, .is-landing, .is-absorbing) .drag-ghost-inner {
    opacity: 0;
    transform: translateY(-5px) scale(0.5);
  }

  // 收进图标：一边移过去一边缩小淡掉
  &.is-absorbing {
    transition: transform 0.24s cubic-bezier(0.17, 0.84, 0.44, 1);

    .drag-ghost-inner {
      opacity: 0;
      transform: translateY(-8px) scale(0.3);
      transition:
        transform 0.24s cubic-bezier(0.17, 0.84, 0.44, 1),
        opacity 0.16s ease-in 0.06s;
    }
  }

  :deep(.shortcut-icon-container) {
    transition: box-shadow 0.2s ease-out;
  }

  &.is-lifted :deep(.shortcut-icon-container) {
    box-shadow:
      var(--shadow-lifted);
  }
}
</style>
