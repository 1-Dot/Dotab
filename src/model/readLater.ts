// 稍后读的数据格式和整理规则。不依赖 Vue 和 Pinia，后台脚本也用它。

export interface ReadLaterItem {
  id: string
  url: string
  title: string
  addedAt: number
}

// 架子只是临时放一放，太多就失去意义了；满了以后挤掉最早放进来的
export const MAX_ITEMS = 30

export const isHttp = (url: string) => {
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

// 提示条里写的标题，太长的截短
export const clipTitle = (title: string) => (title.length > 24 ? `${title.slice(0, 24)}…` : title)

// 后台脚本（右键菜单）和工具栏弹出框直接往 chrome.storage 里放一项；新标签页开着的话会自己跟着更新
export type StorageAddResult = 'added' | 'exists' | 'invalid' | 'failed'

export async function addReadLaterToStorage(key: string, url: string | undefined, title: string): Promise<StorageAddResult> {
  if (!url || !isHttp(url)) return 'invalid'
  try {
    const href = new URL(url).href
    const stored = await chrome.storage.local.get([key])
    const list = parseReadLater(stored[key])
    if (list.some((item) => item.url === href || item.url === url)) return 'exists'
    const next = [...list, { id: crypto.randomUUID(), url: href, title: title.trim().slice(0, 200), addedAt: Date.now() }]
    await chrome.storage.local.set({ [key]: next.slice(-MAX_ITEMS) })
    return 'added'
  } catch {
    return 'failed'
  }
}

// 这个网页是不是已经在稍后读里了
export async function isInReadLaterStorage(key: string, url: string): Promise<boolean> {
  try {
    const href = new URL(url).href
    const stored = await chrome.storage.local.get([key])
    return parseReadLater(stored[key]).some((item) => item.url === href || item.url === url)
  } catch {
    return false
  }
}
