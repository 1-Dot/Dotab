import { defineStore } from 'pinia'
import type { Shortcut } from './shortcuts'

export interface SiteSearchContext {
  name: string
  urlTemplate: string
}

interface UiState {
  isAddShortcutModalOpen: boolean
  isSettingsModalOpen: boolean
  isLensModalOpen: boolean
  subLinksShortcutId: string | null // 正在编辑子页面的快捷方式
  editingShortcut: Shortcut | null // 用于编辑模式
  activeShortcutId: string | null // 新增：用于追踪活动的快捷方式
  siteSearchContext: SiteSearchContext | null // 临时站内搜索上下文
  shortcutDragOverSearch: boolean // 正在把快捷方式拖到搜索框上
  matchedShortcutId: string | null // 搜索框补全命中的快捷方式，图标下亮一个小点
  pendingLensImage: File | null // 在页面上粘贴或拖进来的图片，打开识图面板后交给它
}

export const useUiStore = defineStore('ui', {
  state: (): UiState => ({
    isAddShortcutModalOpen: false,
    isSettingsModalOpen: false,
    isLensModalOpen: false,
    subLinksShortcutId: null,
    editingShortcut: null,
    activeShortcutId: null, // 初始化
    siteSearchContext: null,
    shortcutDragOverSearch: false,
    matchedShortcutId: null,
    pendingLensImage: null,
  }),
  getters: {
    // 有对话框或设置面板开着时，页面上的快捷键、粘贴和拖放都交给它
    isAnyModalOpen: (state): boolean =>
      state.isAddShortcutModalOpen || state.isSettingsModalOpen || state.isLensModalOpen || !!state.subLinksShortcutId,
  },
  actions: {
    openAddShortcutModal() {
      this.isAddShortcutModalOpen = true
      this.editingShortcut = null // 确保不是编辑模式
    },
    closeAddShortcutModal() {
      this.isAddShortcutModalOpen = false
      this.editingShortcut = null
    },
    openEditShortcutModal(shortcut: Shortcut) {
      this.editingShortcut = shortcut
      this.isAddShortcutModalOpen = true // 复用同一个模态框
    },
    openSettingsModal() {
      this.isSettingsModalOpen = true
    },
    closeSettingsModal() {
      this.isSettingsModalOpen = false
    },
    openSubLinksModal(shortcutId: string) {
      this.subLinksShortcutId = shortcutId
    },
    closeSubLinksModal() {
      this.subLinksShortcutId = null
    },
    openLensModal() {
      this.isLensModalOpen = true
    },
    closeLensModal() {
      this.isLensModalOpen = false
      this.pendingLensImage = null
    },
    // 用一张图片直接打开识图面板
    openLensWithImage(file: File) {
      this.pendingLensImage = file
      this.isLensModalOpen = true
    },
    takePendingLensImage(): File | null {
      const file = this.pendingLensImage
      this.pendingLensImage = null
      return file
    },
    setMatchedShortcut(id: string | null) {
      this.matchedShortcutId = id
    },
    setActiveShortcut(shortcutId: string | null) { // 新增 action
      this.activeShortcutId = shortcutId
    },
    activateSiteSearch(context: SiteSearchContext) {
      this.siteSearchContext = context
    },
    clearSiteSearch() {
      this.siteSearchContext = null
    },
    setShortcutDragOverSearch(value: boolean) {
      this.shortcutDragOverSearch = value
    },
  },
})
