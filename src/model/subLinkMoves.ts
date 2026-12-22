// 254 子页面和快捷方式互相变：拖出去、收进来、挪到另一个图标里，还有撤销。
// 261 开着的标签页变成快捷方式或子页面。
// 都是“旧列表 → 新列表”的纯函数，一次改动只存一次，不会停在一半（图标没了、子页面也没加上）。
import { subLinksOf, subLinksToStore, type SubLink } from '../data/subLinks'
import { shortcutUrlKey } from '../utils/newShortcut'
import { siteHost } from './siteMatch'
import type { Shortcut } from './shortcuts'

const withLinks = (shortcut: Shortcut, links: SubLink[]): Shortcut => {
  const { subLinks: _old, ...rest } = shortcut
  const stored = subLinksToStore(shortcut.url, links)
  return stored ? { ...rest, subLinks: stored } : rest
}

const without = (links: readonly SubLink[], link: SubLink): SubLink[] => {
  const index = links.findIndex((l) => l.url === link.url && l.name === link.name)
  return links.filter((_, i) => i !== index)
}

// 加到最后，已经有的（同一个网址）和快捷方式自己的网址不重复加
const append = (shortcut: Shortcut, extra: readonly SubLink[]): SubLink[] => {
  const links = subLinksOf(shortcut).slice()
  const seen = new Set([shortcut.url, ...links.map((l) => l.url)].map(shortcutUrlKey))
  for (const link of extra) {
    const key = shortcutUrlKey(link.url)
    if (seen.has(key)) continue
    seen.add(key)
    links.push(link)
  }
  return links
}

const hostOf = (url: string) => {
  try {
    return siteHost(new URL(url).hostname)
  } catch {
    return null
  }
}

// 从 source 的子页面变出来的快捷方式。同一个主机的沿用 source 自己设的图标；
// 别的子域名（docs.google.com 之于 google.com）多半有自己的图标，照常去取
export function shortcutFromSubLink(source: Shortcut, link: SubLink, id: string): Shortcut {
  const host = hostOf(link.url)
  const icon = host && host === hostOf(source.url) ? source.customFavicon : undefined
  return { id, name: link.name, url: link.url, ...(icon ? { customFavicon: icon } : {}) }
}

// 子页面变成快捷方式：从 source 里拿掉，按 order（含新的那个 id）排好
export function takeOutSubLink(
  list: readonly Shortcut[],
  sourceId: string,
  link: SubLink,
  shortcut: Shortcut,
  order: readonly string[],
): Shortcut[] {
  const next = list.map((s) => (s.id === sourceId ? withLinks(s, without(subLinksOf(s), link)) : s))
  return insertByOrder(next, shortcut, order)
}

// 新的一个按 order（含它自己的 id）放进列表：排在它后面的那一个的前面；拖动途中别处增减过快捷方式也不会丢
export function insertByOrder(list: readonly Shortcut[], shortcut: Shortcut, order: readonly string[]): Shortcut[] {
  const next = list.slice()
  const after = order.slice(order.indexOf(shortcut.id) + 1).find((id) => next.some((s) => s.id === id))
  const index = after === undefined ? next.length : next.findIndex((s) => s.id === after)
  next.splice(index, 0, shortcut)
  return next
}

// 快捷方式收成 target 的子页面。它自己设过的子页面跟着一起过去（预设的不带）
export function takeInShortcut(list: readonly Shortcut[], targetId: string, id: string): Shortcut[] {
  const moved = list.find((s) => s.id === id)
  if (!moved || targetId === id || !list.some((s) => s.id === targetId)) return list.slice()
  const extra = [{ name: moved.name, url: moved.url }, ...(moved.subLinks ?? [])]
  return list.filter((s) => s.id !== id).map((s) => (s.id === targetId ? withLinks(s, append(s, extra)) : s))
}

// 给 target 加一个子页面，已经有的不重复加
export function addSubLink(list: readonly Shortcut[], targetId: string, link: SubLink): Shortcut[] {
  return list.map((s) => (s.id === targetId ? withLinks(s, append(s, [link])) : s))
}

// 子页面从 source 挪到 target
export function moveSubLink(list: readonly Shortcut[], sourceId: string, targetId: string, link: SubLink): Shortcut[] {
  if (sourceId === targetId) return list.slice()
  return list.map((s) => {
    if (s.id === sourceId) return withLinks(s, without(subLinksOf(s), link))
    if (s.id === targetId) return withLinks(s, append(s, [link]))
    return s
  })
}

// 撤销：只把 ids 这几项恢复成 before 里的样子（子页面、在不在、排第几），这期间对别的快捷方式的改动留着
export function revertMove(now: readonly Shortcut[], before: readonly Shortcut[], ids: readonly string[]): Shortcut[] {
  const old = new Map(before.map((s) => [s.id, s]))
  const next = now
    .filter((s) => !ids.includes(s.id) || old.has(s.id))
    .map((s) => {
      const was = ids.includes(s.id) ? old.get(s.id) : undefined
      if (!was) return s
      const { subLinks: _links, ...rest } = s
      return was.subLinks ? { ...rest, subLinks: was.subLinks } : rest
    })
  before.forEach((s, index) => {
    if (ids.includes(s.id) && !next.some((n) => n.id === s.id)) next.splice(Math.min(index, next.length), 0, s)
  })
  return next
}
