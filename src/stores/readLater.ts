import { defineStore } from 'pinia'
import { readJson, writeJson } from '../utils/storage'
import { READ_LATER_KEY } from '../data/storageKeys'

// 稍后读架：拖进来的链接先放在页面底部，打开过就从架子上拿掉

export interface ReadLaterItem {
  id: string
  url: string
  title: string
  addedAt: number
}

export const STORAGE_KEY = READ_LATER_KEY
// 架子只是临时放一放，太多就失去意义了；满了以后挤掉最早放进来的
export const MAX_ITEMS = 30

const isHttp = (url: string) => {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export const parseReadLater = (raw: unknown): ReadLaterItem[] => {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const items: ReadLaterItem[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const { id, url, title, addedAt } = entry as Partial<ReadLaterItem>
    if (typeof url !== 'string' || !isHttp(url) || seen.has(url)) continue
    seen.add(url)
    items.push({
      id: typeof id === 'string' && id ? id : `rl-${items.length}-${url.length}`,
      url,
      title: typeof title === 'string' ? title.trim().slice(0, 200) : '',
      addedAt: typeof addedAt === 'number' && Number.isFinite(addedAt) ? addedAt : 0,
    })
  }
  return items.slice(-MAX_ITEMS)
}

// 没有标题时用网址拼一个能看懂的名字：域名加路径最后一段
export const fallbackTitle = (url: string): string => {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.replace(/^www\./, '')
    const last = parsed.pathname.split('/').filter(Boolean).pop()
    if (!last) return host
    let segment = last
    try {
      segment = decodeURIComponent(last)
    } catch {
      // 保留原样
    }
    return `${host} · ${segment.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[-_]+/g, ' ')}`
  } catch {
    return url
  }
}

export const displayTitle = (item: ReadLaterItem) => item.title || fallbackTitle(item.url)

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
