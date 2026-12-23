// 稍后读的数据格式和整理规则。不依赖 Vue 和 Pinia，后台脚本也用它。
import { READ_LATER_DROPPED_KEY } from '../data/storageKeys'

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

export const parseReadLater = (raw: unknown, max = MAX_ITEMS): ReadLaterItem[] => {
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
  return items.slice(-max)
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

// 后台脚本（右键菜单）和工具栏弹出框直接往 chrome.storage 里放；新标签页开着的话会自己跟着更新
export type StorageAddResult = 'added' | 'exists' | 'invalid' | 'failed'
export interface PageLike {
  url?: string
  title?: string
}

// 一次放几个，按给的顺序排在最后。同一个网址只放一次；满了以后挤掉最早的，一次给的比架子还长时只放前面这些（full 是没放的）。
// 被挤掉的记在 READ_LATER_DROPPED_KEY 里，下次看到新标签页时说一声（见 useReadLaterDropped），这里没有地方说
export async function addPagesToReadLater(
  key: string,
  pages: readonly PageLike[],
): Promise<Record<StorageAddResult | 'full', number>> {
  const count = { added: 0, exists: 0, invalid: 0, failed: 0, full: 0 }
  const links = pages.filter((page): page is PageLike & { url: string } => !!page.url && isHttp(page.url))
  count.invalid = pages.length - links.length
  if (!links.length) return count
  try {
    const stored = await chrome.storage.local.get([key, READ_LATER_DROPPED_KEY])
    const list = parseReadLater(stored[key])
    const fresh: ReadLaterItem[] = []
    for (const { url, title = '' } of links) {
      const href = new URL(url).href
      if ([...list, ...fresh].some((item) => item.url === href || item.url === url)) count.exists++
      else if (fresh.length === MAX_ITEMS) count.full++
      else fresh.push({ id: crypto.randomUUID(), url: href, title: title.trim().slice(0, 200), addedAt: Date.now() })
    }
    if (!fresh.length) return count
    const next = [...list, ...fresh]
    const dropped = next.splice(0, Math.max(0, next.length - MAX_ITEMS))
    await chrome.storage.local.set({
      [key]: next,
      ...(dropped.length && {
        [READ_LATER_DROPPED_KEY]: parseReadLater([...parseReadLater(stored[READ_LATER_DROPPED_KEY], Infinity), ...dropped], Infinity),
      }),
    })
    count.added = fresh.length
  } catch {
    count.failed = links.length - count.exists - count.full
  }
  return count
}

export async function addReadLaterToStorage(key: string, url: string | undefined, title: string): Promise<StorageAddResult> {
  const count = await addPagesToReadLater(key, [{ url, title }])
  return (['added', 'exists', 'failed'] as const).find((result) => count[result]) ?? 'invalid'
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
