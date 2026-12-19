import { defineStore } from 'pinia'
import type { Shortcut } from './shortcuts'
import { useToastStore } from './toast'

export interface SiteSearchContext {
  name: string
  urlTemplate: string
  origin?: string // 从关键词或补全进来时打的字，退格退出时还给输入框
}

// 最多同时几个站内搜索标签，再多输入框就没地方打字了
export const MAX_SITE_SEARCH = 4

interface UiState {
  isAddShortcutModalOpen: boolean
  isSettingsModalOpen: boolean
  isLensModalOpen: boolean
  subLinksShortcutId: string | null // 正在编辑子页面的快捷方式
  editingShortcut: Shortcut | null // 用于编辑模式
  activeShortcutId: string | null // 新增：用于追踪活动的快捷方式
  siteSearches: SiteSearchContext[] // 站内搜索标签，可以叠几个，回车时每个各开一个标签页
  morphingSite: string | null // 快捷方式正在形变成的那个标签（按 urlTemplate），形变完之前真标签藏着
  siteSearchPing: number // 每次要进站内搜索都加一，搜索框据此拿焦点（加的是已有的站也算）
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
    siteSearches: [],
    siteSearchPing: 0,
    morphingSite: null,
    shortcutDragOverSearch: false,
    matchedShortcutId: null,
    pendingLensImage: null,
  }),
  getters: {
    // 第一个标签；只是判断有没有标签时也用它
    siteSearchContext: (state): SiteSearchContext | null => state.siteSearches[0] ?? null,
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
    // 加一个标签：已经有同一个站就不重复加；满了返回 false
    activateSiteSearch(context: SiteSearchContext): boolean {
      this.siteSearchPing++
      if (this.siteSearches.some((s) => s.urlTemplate === context.urlTemplate)) return true
      if (this.siteSearches.length >= MAX_SITE_SEARCH) {
        useToastStore().show(`最多同时在 ${MAX_SITE_SEARCH} 个站里搜`, { duration: 2500 })
        return false
      }
      this.siteSearches = [...this.siteSearches, context]
      return true
    },
    setMorphingSite(urlTemplate: string | null) {
      this.morphingSite = urlTemplate
    },
    removeSiteSearch(index: number) {
      this.siteSearches = this.siteSearches.filter((_, i) => i !== index)
    },
    // 去掉最后一个，返回它
    popSiteSearch(): SiteSearchContext | null {
      const last = this.siteSearches[this.siteSearches.length - 1] ?? null
      if (last) this.siteSearches = this.siteSearches.slice(0, -1)
      return last
    },
    clearSiteSearch() {
      this.siteSearches = []
    },
    setShortcutDragOverSearch(value: boolean) {
      this.shortcutDragOverSearch = value
    },
  },
})
