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
