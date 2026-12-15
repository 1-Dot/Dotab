<template>
  <div class="new-tab-page" :class="{ 'no-entrance': !settingsStore.entranceAnimation }">
    <div class="content-container">
      <UserGreeting />
      <SearchBox ref="searchBoxRef" @focus-grid="focusGridItem(0)" />
      <TransitionGroup ref="gridRef" tag="div" name="shortcut" class="shortcuts-grid"
        :class="{ 'is-reordering': drag.active, 'is-link-over': linkOver }" @keydown="onGridKeydown"
        @before-leave="pinForLeave">
        <ShortcutItem v-for="shortcut in displayShortcuts" :key="shortcut.id" :shortcut="shortcut"
          :data-shortcut-id="shortcut.id" :class="{
            'is-drag-placeholder': drag.active && drag.id === shortcut.id,
            'is-match': uiStore.matchedShortcutId === shortcut.id,
          }" :mod-hint="modHint" link-drag @pointerdown="onPointerDown" @dragstart="(event: DragEvent) => onDragStart(event, shortcut)"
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
      :shortcut="contextMenu.shortcut" @close="closeContextMenu" @edit="handleEditShortcut"
      @delete="handleDeleteShortcut" @search="handleSearchShortcut" @sub-links="handleSubLinks"
      @open="handleOpenSubLink" @add="handleBlankAdd"
      @settings="handleBlankSettings" />

    <!-- 拖拽排序时跟随指针的浮起副本 -->
    <Teleport to="body">
      <div v-if="drag.active && draggedShortcut" class="drag-ghost"
        :class="{ 'is-lifted': drag.lifted, 'is-landing': drag.landing, 'is-outside': drag.outside }"
        :style="{ width: `${drag.width}px`, height: `${drag.height}px`, transform: `translate3d(${drag.x}px, ${drag.y}px, 0)` }"
        aria-hidden="true" @transitionend="onGhostTransitionEnd">
        <div class="drag-ghost-inner">
          <div class="drag-ghost-tilt" :style="{ transform: `rotate(${drag.tilt}deg)` }">
            <ShortcutItem :shortcut="draggedShortcut" tabindex="-1" />
          </div>
        </div>
      </div>
    </Teleport>

    <ReadLaterShelf :link-dragging="linkDragging" :over="shelfOver" />

    <ToastHost />
  </div>
</template>

<script setup lang="ts">
import { ref, watchEffect, onMounted, onUnmounted, nextTick, defineAsyncComponent } from 'vue'
import UserGreeting from './components/UserGreeting.vue'
import SearchBox from './components/SearchBox.vue'
import ShortcutItem from './components/ShortcutItem.vue'
import AddShortcutButton from './components/AddShortcutButton.vue'
import ModalDialog from './components/ModalDialog.vue'

import { scanQrCode } from './utils/qrScan'
import { qrWebLink } from './utils/linkText'
import ContextMenu from './components/ContextMenu.vue'
import ToastHost from './components/ToastHost.vue'
import ReadLaterShelf from './components/ReadLaterShelf.vue'
import {
  STORAGE_KEY as READ_LATER_KEY,
  parseReadLater,
  displayTitle as readLaterTitle,
  useReadLaterStore,
} from './stores/readLater'
import { titleFromDropHtml } from './utils/dropTitle'
import { stripTracking } from './utils/cleanUrl'
import { pinForLeave } from './utils/pinLeave'

import { useUiStore } from './stores/ui'
import {
  parseSettings,
  STORAGE_KEY as SETTINGS_KEY,
  useSettingsStore,
  type BackgroundSetting,
} from './stores/settings'
import {
  parseShortcuts,
  STORAGE_KEY as SHORTCUTS_KEY,
  useShortcutsStore,
  type Shortcut,
} from './stores/shortcuts'
import { useToastStore } from './stores/toast'
import { findSiteSearchPattern } from './data/siteSearch'
import { useContextMenu } from './composables/useContextMenu'
import { SHORTCUT_DRAG_TYPE, useShortcutReorder } from './composables/useShortcutReorder'
import { useTheme } from './composables/useTheme'
import { onExternalChange } from './utils/storage'
import { useSync } from './composables/useSync'
import { defaultShortcutName, findSameUrl } from './utils/newShortcut'
import { useModifierHint } from './composables/useModifierHint'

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
  // 以前存的原图缩小一次
  void import('./utils/shrinkStoredImages').then(({ shrinkStoredImages }) => shrinkStoredImages()).catch(() => undefined)
}

const uiStore = useUiStore()
const settingsStore = useSettingsStore()
// 打开或添加链接前去掉跟踪参数（设置里能关）
const cleanLink = (url: string) => (settingsStore.suggest.stripTracking ? stripTracking(url) : url)
const shortcutsStore = useShortcutsStore()
const toastStore = useToastStore()
const readLaterStore = useReadLaterStore()

// --- 深浅色、强调色和自定义背景 ---
const { isDark } = useTheme()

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

// 第一次用（没有快捷方式）时放几个默认的。默认图标是内嵌图片，比较大，只在这时才加载
if (shortcutsStore.shortcuts.length === 0) {
  void import('./data/defaultShortcuts').then(({ DEFAULT_SHORTCUTS }) => {
    if (shortcutsStore.shortcuts.length === 0) void shortcutsStore.addShortcuts(DEFAULT_SHORTCUTS)
  })
}

// 登录同一个 Google 账号的电脑之间同步（设置里打开）
useSync()

// 别的新标签页改了数据，这里跟着更新
const stopSync = onExternalChange((key, value) => {
  if (key === SHORTCUTS_KEY) void shortcutsStore.replaceAll(parseShortcuts(value), false)
  if (key === SETTINGS_KEY) settingsStore.replaceAll(parseSettings(value))
  if (key === READ_LATER_KEY) void readLaterStore.replaceAll(parseReadLater(value), false)
})
onUnmounted(stopSync)

const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<Shortcut | null>()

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

const gridRef = ref<HTMLElement | null>(null)
const { drag, displayShortcuts, draggedShortcut, onPointerDown, onDragStart, onGhostTransitionEnd } =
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

const handleSubLinks = (shortcut: Shortcut) => {
  closeContextMenu()
  uiStore.openSubLinksModal(shortcut.id)
}

const handleOpenSubLink = (url: string, newTab: boolean) => {
  closeContextMenu()
  if (newTab) window.open(url, '_blank', 'noopener')
  else window.location.href = url
}

const handleSearchShortcut = (shortcut: Shortcut) => {
  const matched = findSiteSearchPattern(shortcut.url)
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

// 网格里能聚焦的格子：快捷方式加最后的“添加”按钮（不算正在移除的）
const gridItems = (): HTMLElement[] =>
  Array.from(
    gridElement()?.querySelectorAll<HTMLElement>(':scope > .shortcut-item-wrapper:not(.shortcut-leave-active)') ?? [],
  )

const focusGridItem = (index: number) => {
  const items = gridItems()
  if (items.length === 0) return
  items[Math.min(Math.max(index, 0), items.length - 1)].focus()
}

// 一行有几格，按实际布局算
const columnCount = (items: HTMLElement[]) => {
  if (items.length === 0) return 1
  const top = items[0].offsetTop
  const count = items.findIndex((el) => el.offsetTop !== top)
  return count === -1 ? items.length : count
}

const isModalOpen = () =>
  uiStore.isAddShortcutModalOpen ||
  uiStore.isSettingsModalOpen ||
  uiStore.isLensModalOpen ||
  !!uiStore.subLinksShortcutId

const onGridKeydown = (event: KeyboardEvent) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const items = gridItems()
  const index = items.indexOf(document.activeElement as HTMLElement)
  if (index === -1) return
  const cols = columnCount(items)
  let next: number | null = null

  switch (event.key) {
    case 'ArrowRight':
      next = Math.min(index + 1, items.length - 1)
      break
    case 'ArrowLeft':
      next = Math.max(index - 1, 0)
      break
    case 'ArrowDown':
      next = index + cols < items.length ? index + cols : index
      break
    case 'ArrowUp':
      if (index < cols) {
        event.preventDefault()
        searchBoxRef.value?.focus()
        return
      }
      next = index - cols
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = items.length - 1
      break
    case 'Escape':
      event.preventDefault()
      searchBoxRef.value?.focus()
      return
    case 'Delete':
    case 'Backspace': {
      const shortcut = shortcutsStore.shortcuts.find((s) => s.id === items[index].dataset.shortcutId)
      if (!shortcut) return
      event.preventDefault()
      handleDeleteShortcut(shortcut)
      void nextTick(() => focusGridItem(index))
      return
    }
  }
  if (next !== null) {
    event.preventDefault()
    items[next].focus()
  }
}

const isTextField = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el as HTMLElement).isContentEditable)

// 190 修饰键预览：弹窗、右键菜单、拖动时不出现；光标在输入框里时，只有鼠标停在快捷方式上才出现（免得打大写字母时闪）
const { hint: modHint } = useModifierHint(
  () =>
    isModalOpen() ||
    contextMenu.visible ||
    drag.active ||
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
      window.location.href = shortcut.url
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

// --- 粘贴或拖进图片：有二维码先给二维码，没有就识图 ---
const clipText = (text: string, max = 48) => (text.length > max ? text.slice(0, max - 1) + '…' : text)

const handleImage = async (file: File) => {
  const text = await scanQrCode(file)
  if (!text) {
    uiStore.openLensWithImage(file)
    return
  }
  const lens = () => uiStore.openLensWithImage(file)
  const link = qrWebLink(text)
  if (link) {
    // 显示完整的域名，打开前看得清是哪个网站
    const shown = link.host + (link.pathname === '/' ? '' : link.pathname) + link.search
    toastStore.show(`二维码：${link.protocol === 'http:' ? 'http://' : ''}${clipText(shown, 56)}`, {
      actionLabel: '打开链接',
      action: () => {
        window.location.href = cleanLink(link.href)
      },
      secondaryLabel: '识图',
      secondaryAction: lens,
      duration: 12000,
    })
    return
  }
  toastStore.show(`二维码：${clipText(text.replace(/\s+/g, ' '))}`, {
    actionLabel: '复制',
    action: () => {
      navigator.clipboard.writeText(text).then(
        () => toastStore.show('已复制二维码内容'),
        () => toastStore.show('复制失败'),
      )
    },
    secondaryLabel: '识图',
    secondaryAction: lens,
    duration: 12000,
  })
}

// --- 粘贴图片直接识图 ---
const imageFromClipboard = (event: ClipboardEvent): File | null => {
  const items = Array.from(event.clipboardData?.items ?? [])
  const image = items.find((item) => item.kind === 'file' && item.type.startsWith('image/'))
  return image?.getAsFile() ?? null
}

const onWindowPaste = (event: ClipboardEvent) => {
  // 打开的对话框自己处理粘贴（识图面板、添加快捷方式的图标）
  if (isModalOpen()) return
  const types = Array.from(event.clipboardData?.types ?? [])
  // 在输入框里粘贴时，剪贴板有文字就当普通粘贴
  if (isTextField(document.activeElement) && types.includes('text/plain')) return
  const file = imageFromClipboard(event)
  if (!file) return
  event.preventDefault()
  void handleImage(file)
}

// --- 拖进图片识图、拖进链接加快捷方式 ---
const linkOver = ref(false)
// 拖着链接时底部出现稍后读架，停在架子上就放进稍后读
const linkDragging = ref(false)
const shelfOver = ref(false)
let dragDepth = 0

const resetLinkDrag = () => {
  linkOver.value = false
  linkDragging.value = false
  shelfOver.value = false
}

const dragKind = (event: DragEvent): 'image' | 'link' | null => {
  const dt = event.dataTransfer
  if (!dt) return null
  const types = Array.from(dt.types)
  if (types.includes(SHORTCUT_DRAG_TYPE)) return null
  if (types.includes('Files')) {
    const items = Array.from(dt.items ?? [])
    // 拖动中能看到文件类型时只接图片；看不到时先接，松手再判断
    if (items.length === 0 || items.some((item) => item.kind === 'file' && item.type.startsWith('image/'))) {
      return 'image'
    }
    return null
  }
  if (types.includes('text/uri-list')) return 'link'
  return null
}

const onWindowDragEnter = () => {
  dragDepth++
}

const onWindowDragLeave = () => {
  dragDepth = Math.max(dragDepth - 1, 0)
  if (dragDepth === 0) resetLinkDrag()
}

const onWindowDragOver = (event: DragEvent) => {
  if (isModalOpen()) return
  const kind = dragKind(event)
  if (!kind) return
  event.preventDefault()
  const target = event.target as HTMLElement | null
  const overShelf = kind === 'link' && !!target?.closest?.('.read-later')
  // 停在搜索框上：松手是把链接放进搜索框，不是加快捷方式
  const overSearch = kind === 'link' && !!target?.closest?.('.search-box-wrapper')
  linkDragging.value = kind === 'link'
  shelfOver.value = overShelf
  linkOver.value = kind === 'link' && !overShelf && !overSearch
}

const shortReadLaterTitle = (title: string) => (title.length > 24 ? `${title.slice(0, 24)}…` : title)

const addToReadLater = async (raw: string, title: string) => {
  const result = await readLaterStore.add(raw, title)
  if (result.status === 'invalid') {
    toastStore.show('只能把网页链接放进稍后读')
  } else if (result.status === 'failed') {
    toastStore.show('没能放进稍后读，存储出了问题')
  } else if (result.status === 'exists') {
    toastStore.show(`“${shortReadLaterTitle(readLaterTitle(result.item))}”已经在稍后读里了`)
  } else {
    const { item, dropped } = result
    toastStore.show(
      dropped
        ? `已放进稍后读，最早的“${shortReadLaterTitle(readLaterTitle(dropped))}”被挤出去了`
        : `已放进稍后读“${shortReadLaterTitle(readLaterTitle(item))}”`,
      {
        actionLabel: '撤销',
        action: async () => {
          await readLaterStore.remove(item.id)
          if (dropped) await readLaterStore.restore(dropped, 0)
        },
      },
    )
  }
}

const addLink = (raw: string) => {
  let url: URL
  try {
    url = new URL(cleanLink(raw.trim()))
  } catch {
    toastStore.show('这个链接认不出来')
    return
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    toastStore.show('只能添加网页链接')
    return
  }
  const existing = findSameUrl(shortcutsStore.shortcuts, url.href)
  if (existing) {
    toastStore.show(`“${existing.name}”已经在这里了`)
    return
  }
  const shortcut: Shortcut = { id: crypto.randomUUID(), name: defaultShortcutName(url.href), url: url.href }
  void shortcutsStore.restoreShortcut(shortcut, shortcutsStore.shortcuts.length)
  toastStore.show(`已添加“${shortcut.name}”`, {
    actionLabel: '撤销',
    action: () => shortcutsStore.deleteShortcut(shortcut.id),
  })
}

const onWindowDrop = (event: DragEvent) => {
  dragDepth = 0
  const wasLink = linkDragging.value
  const toShelf = shelfOver.value
  resetLinkDrag()
  if (isModalOpen()) return
  const dt = event.dataTransfer
  if (!dt) return
  const kind = dragKind(event)
  if (kind === 'image') {
    event.preventDefault()
    const file = Array.from(dt.files).find((f) => f.type.startsWith('image/'))
    if (file) void handleImage(file)
    else toastStore.show('只能拖入图片文件')
    return
  }
  if (kind === 'link' || wasLink) {
    // 搜索框自己接住了（放进搜索框）
    if ((event.target as HTMLElement | null)?.closest?.('.search-box-wrapper')) return
    event.preventDefault()
    const url = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((line) => line && !line.startsWith('#'))
    if (!url) return
    if (toShelf) void addToReadLater(url, titleFromDropHtml(dt.getData('text/html'), url))
    else addLink(url)
  }
}

// 在页面里拖起又放回原处（或按 Esc）时，收起落点
const onWindowDragEnd = () => {
  dragDepth = 0
  resetLinkDrag()
}

onMounted(() => {
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => void })
    .requestIdleCallback
  if (idle) idle(preloadPanels, { timeout: 2000 })
  else setTimeout(preloadPanels, 500)
  window.addEventListener('keydown', onWindowKeydown)
  window.addEventListener('paste', onWindowPaste)
  window.addEventListener('dragenter', onWindowDragEnter)
  window.addEventListener('dragleave', onWindowDragLeave)
  window.addEventListener('dragover', onWindowDragOver)
  window.addEventListener('drop', onWindowDrop)
  window.addEventListener('dragend', onWindowDragEnd)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onWindowKeydown)
  window.removeEventListener('paste', onWindowPaste)
  window.removeEventListener('dragenter', onWindowDragEnter)
  window.removeEventListener('dragleave', onWindowDragLeave)
  window.removeEventListener('dragover', onWindowDragOver)
  window.removeEventListener('drop', onWindowDrop)
  window.removeEventListener('dragend', onWindowDragEnd)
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

  // 拖动中角度每帧由脚本给，不加过渡；松手落位时才用过渡慢慢回正
  .drag-ghost-tilt {
    transform-origin: 50% 30%;
  }

  &.is-landing .drag-ghost-tilt {
    transition: transform 0.32s cubic-bezier(0.17, 0.84, 0.44, 1);
  }

  // 拖出窗口（去书签栏、别的窗口）时副本先隐去
  &.is-outside {
    opacity: 0;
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
</style>
