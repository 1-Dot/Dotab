import { defineStore } from 'pinia'
import { readJson, writeJson } from '../utils/storage'
import { READ_LATER_KEY } from '../data/storageKeys'
import { MAX_ITEMS, isHttp, parseReadLater, type ReadLaterItem } from '../model/readLater'

// 稍后读架：拖进来的链接先放在页面底部，打开过就从架子上拿掉

export * from '../model/readLater'
export const STORAGE_KEY = READ_LATER_KEY

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `rl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export type AddResult = { status: 'added'; item: ReadLaterItem; dropped?: ReadLaterItem } | { status: 'exists'; item: ReadLaterItem } | { status: 'invalid' } | { status: 'failed' }

export const useReadLaterStore = defineStore('readLater', {
  state: () => ({
    items: parseReadLater(readJson(STORAGE_KEY)),
  }),
  actions: {
    async commit(next: ReadLaterItem[]): Promise<boolean> {
      const previous = this.items
      this.items = next
      if (await writeJson(STORAGE_KEY, next)) return true
      if (this.items === next) this.items = previous
      return false
    },
    async add(url: string, title = ''): Promise<AddResult> {
      if (!isHttp(url)) return { status: 'invalid' }
      const href = new URL(url).href
      const existing = this.items.find((item) => item.url === href || item.url === url)
      if (existing) return { status: 'exists', item: existing }
      const item: ReadLaterItem = { id: newId(), url: href, title: title.trim().slice(0, 200), addedAt: Date.now() }
      const next = [...this.items, item]
      const dropped = next.length > MAX_ITEMS ? next.shift() : undefined
      if (!(await this.commit(next))) return { status: 'failed' }
      return dropped ? { status: 'added', item, dropped } : { status: 'added', item }
    },
    // 拿掉一项，返回它和原来的位置，方便撤销
    async remove(id: string): Promise<{ item: ReadLaterItem; index: number } | null> {
      const index = this.items.findIndex((item) => item.id === id)
      if (index === -1) return null
      const item = this.items[index]
      const next = this.items.slice()
      next.splice(index, 1)
      await this.commit(next)
      return { item, index }
    },
    async restore(item: ReadLaterItem, index: number) {
      if (this.items.some((existing) => existing.url === item.url)) return
      const next = this.items.slice()
      next.splice(Math.min(Math.max(index, 0), next.length), 0, item)
      await this.commit(next.slice(-MAX_ITEMS))
    },
    replaceAll(list: ReadLaterItem[], persist = true) {
      if (!persist) {
        this.items = list
        return Promise.resolve(true)
      }
      return this.commit(list)
    },
  },
})
