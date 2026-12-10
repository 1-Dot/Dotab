import { defineStore } from 'pinia'
import { readJson, trySetItem } from '../utils/storage'
import { useToastStore } from './toast'

export interface Shortcut {
  id: string
  name: string
  url: string
  customFavicon?: string // 在线URL或本地上传的DataURL
  faviconFile?: File // 暂存本地上传的文件
}

interface ShortcutsState {
  shortcuts: Shortcut[]
}

export const STORAGE_KEY = 'dotab-shortcuts'

// 只保留结构完整的快捷方式，损坏的数据当作空列表
export const parseShortcuts = (raw: unknown): Shortcut[] => {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (item): item is Shortcut =>
      !!item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.url === 'string',
  )
}

export const loadShortcuts = (): Shortcut[] => parseShortcuts(readJson(STORAGE_KEY))

// 把 from 位置的元素移到 to 位置，返回新数组
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const result = list.slice()
  if (from < 0 || from >= result.length || to < 0 || to >= result.length || from === to) return result
  const [item] = result.splice(from, 1)
  result.splice(to, 0, item)
  return result
}

export const useShortcutsStore = defineStore('shortcuts', {
  state: (): ShortcutsState => ({
    shortcuts: loadShortcuts(),
  }),
  actions: {
    // 写入列表。存不下时恢复到修改前，提示用户，并返回 false
    commit(next: Shortcut[]): boolean {
      const previous = this.shortcuts
      this.shortcuts = next
      if (trySetItem(STORAGE_KEY, JSON.stringify(next))) return true
      this.shortcuts = previous
      useToastStore().show('存储空间不够，快捷方式没能保存。图标图片可能太大了，换一张小一点的再试。', {
        duration: 8000,
      })
      return false
    },
    addShortcut(shortcutData: Omit<Shortcut, 'id' | 'faviconFile'> & { faviconFile?: File }) {
      return this.commit([...this.shortcuts, { ...shortcutData, id: crypto.randomUUID() }])
    },
    updateShortcut(updatedShortcut: Shortcut) {
      const index = this.shortcuts.findIndex((s) => s.id === updatedShortcut.id)
      if (index === -1) return false
      const next = this.shortcuts.slice()
      next[index] = { ...updatedShortcut }
      return this.commit(next)
    },
    // 删除并返回被删的项和它原来的位置，用于撤销
    deleteShortcut(id: string): { shortcut: Shortcut; index: number } | null {
      const index = this.shortcuts.findIndex((s) => s.id === id)
      if (index === -1) return null
      const shortcut = this.shortcuts[index]
      if (!this.commit(this.shortcuts.filter((s) => s.id !== id))) return null
      return { shortcut, index }
    },
    restoreShortcut(shortcut: Shortcut, index: number) {
      if (this.shortcuts.some((s) => s.id === shortcut.id)) return false
      const next = this.shortcuts.slice()
      next.splice(Math.min(Math.max(index, 0), next.length), 0, shortcut)
      return this.commit(next)
    },
    // 按 id 顺序重排，用于拖拽排序
    reorderShortcuts(orderedIds: string[]) {
      const byId = new Map(this.shortcuts.map((s) => [s.id, s]))
      const next = orderedIds.map((id) => byId.get(id)).filter((s): s is Shortcut => !!s)
      // 防止 id 列表和现有数据对不上时丢项
      for (const s of this.shortcuts) if (!orderedIds.includes(s.id)) next.push(s)
      const unchanged = next.every((s, i) => s === this.shortcuts[i])
      if (unchanged) return true
      return this.commit(next)
    },
  },
})
