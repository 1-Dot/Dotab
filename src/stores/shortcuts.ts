import { defineStore } from 'pinia'
import { toRaw } from 'vue'
import { readJson, writeJson } from '../utils/storage'
import { useToastStore } from './toast'
import { parseSubLinks, type SubLink } from '../data/subLinks'
import { SHORTCUTS_KEY } from '../data/storageKeys'

export interface Shortcut {
  id: string
  name: string
  url: string
  customFavicon?: string // 在线URL或本地上传的DataURL
  faviconFile?: File // 暂存本地上传的文件
  subLinks?: SubLink[] // 右键菜单里的子页面；没有这个字段时用预设，空数组表示不要
}

interface ShortcutsState {
  shortcuts: Shortcut[]
}

export const STORAGE_KEY = SHORTCUTS_KEY

// 只保留结构完整的快捷方式，损坏的数据当作空列表
export const parseShortcuts = (raw: unknown): Shortcut[] => {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (item): item is Shortcut =>
        !!item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.url === 'string',
    )
    .map((item) => {
      const subLinks = parseSubLinks(item.subLinks)
      const { subLinks: _raw, ...rest } = item
      return subLinks ? { ...rest, subLinks } : rest
    })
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
    // 写入列表。界面立刻更新；存不下时恢复到修改前，提示用户，并返回 false
    async commit(next: Shortcut[]): Promise<boolean> {
      const previous = this.shortcuts
      this.shortcuts = next
      const stored = next.map(({ faviconFile: _file, ...rest }) => rest)
      if (await writeJson(STORAGE_KEY, stored)) return true
      // 等待期间没有新的修改才回滚，避免把后来的修改也撤掉
      if (toRaw(this.shortcuts) === next) this.shortcuts = previous
      useToastStore().show('存储空间不够，快捷方式没能保存。图标图片可能太大了，换一张小一点的再试。', {
        duration: 8000,
      })
      return false
    },
    addShortcut(shortcutData: Omit<Shortcut, 'id' | 'faviconFile'> & { faviconFile?: File }) {
      return this.commit([...this.shortcuts, { ...shortcutData, id: crypto.randomUUID() }])
    },
    // 一次加多个，只写一次
    addShortcuts(list: Omit<Shortcut, 'id'>[]) {
      return this.commit([...this.shortcuts, ...list.map((s) => ({ ...s, id: crypto.randomUUID() }))])
    },
    // 整体替换，用于导入备份和其他标签页同步过来的数据
    replaceAll(list: Shortcut[], persist = true) {
      if (!persist) {
        this.shortcuts = list
        return Promise.resolve(true)
      }
      return this.commit(list)
    },
    updateShortcut(updatedShortcut: Shortcut) {
      const index = this.shortcuts.findIndex((s) => s.id === updatedShortcut.id)
      if (index === -1) return Promise.resolve(false)
      const next = this.shortcuts.slice()
      next[index] = { ...updatedShortcut }
      return this.commit(next)
    },
    setSubLinks(id: string, subLinks: SubLink[] | undefined) {
      const index = this.shortcuts.findIndex((s) => s.id === id)
      if (index === -1) return Promise.resolve(false)
      const next = this.shortcuts.slice()
      const { subLinks: _old, ...rest } = next[index]
      next[index] = subLinks ? { ...rest, subLinks: subLinks.map((l) => ({ ...l })) } : rest
      return this.commit(next)
    },
    // 删除并返回被删的项和它原来的位置，用于撤销
    deleteShortcut(id: string): { shortcut: Shortcut; index: number } | null {
      const index = this.shortcuts.findIndex((s) => s.id === id)
      if (index === -1) return null
      const shortcut = this.shortcuts[index]
      // 界面立刻删掉；万一存不下，commit 会自己恢复并提示
      void this.commit(this.shortcuts.filter((s) => s.id !== id))
      return { shortcut, index }
    },
    restoreShortcut(shortcut: Shortcut, index: number) {
      if (this.shortcuts.some((s) => s.id === shortcut.id)) return Promise.resolve(false)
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
      if (unchanged) return Promise.resolve(true)
      return this.commit(next)
    },
  },
})
