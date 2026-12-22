import { SUB_LINK_MENU_LIMIT, subLinksOf, subLinksToStore, type SubLink } from '../data/subLinks'
import { addSubLink, insertByOrder, moveSubLink, revertMove, takeInShortcut, takeOutSubLink } from '../model/subLinkMoves'
import { pageRelation } from '../model/siteMatch'
import type { Shortcut } from '../model/shortcuts'
import { moveItem, useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { findSameUrl } from '../utils/newShortcut'

// 254 子页面和快捷方式互相变、261 开着的标签页变成快捷方式或子页面：改列表、存一次、给一条能撤销的提示
export function useSubLinkMoves() {
  const shortcutsStore = useShortcutsStore()
  const toastStore = useToastStore()

  const byId = (id: string): Shortcut | null => shortcutsStore.shortcuts.find((s) => s.id === id) ?? null

  // 界面当场就变；存好了才出提示（存不下时 store 自己恢复并说明原因）
  const apply = (next: Shortcut[], ids: string[], message: string, duration?: number) => {
    const before = shortcutsStore.shortcuts
    void shortcutsStore.commit(next).then((saved) => {
      if (!saved) return
      toastStore.show(message, {
        actionLabel: '撤销',
        action: () => void shortcutsStore.commit(revertMove(shortcutsStore.shortcuts, before, ids)),
        duration,
      })
    })
  }

  // 菜单只列前几个，新收的排在最后。看不到时说一声，免得以为丢了
  const whereItWent = (target: Shortcut, next: Shortcut[]) => {
    const count = subLinksOf(next.find((s) => s.id === target.id) ?? target).length
    return count > SUB_LINK_MENU_LIMIT ? `。菜单只列前 ${SUB_LINK_MENU_LIMIT} 个，它排在后面` : ''
  }

  // 快捷方式收成 target 的子页面
  const takeIn = (targetId: string, id: string) => {
    const target = byId(targetId)
    const moved = byId(id)
    if (!target || !moved) return
    const next = takeInShortcut(shortcutsStore.shortcuts, targetId, id)
    if (pageRelation(target, moved.url) === 'subLink') {
      apply(next, [targetId, id], `“${target.name}”里已经有这个子页面，只收走了“${moved.name}”`)
      return
    }
    const note = whereItWent(target, next)
    apply(next, [targetId, id], `已把“${moved.name}”收成“${target.name}”的子页面${note}`, note ? 8000 : undefined)
  }

  // 网格里已经有这个网址时说一声，不重复加
  const isHere = (url: string): boolean => {
    const existing = findSameUrl(shortcutsStore.shortcuts, url)
    if (existing) toastStore.show(`“${existing.name}”已经在这里了`)
    return !!existing
  }

  // 子页面变成快捷方式。网格里已经有这个网址时返回 false
  const takeOut = (sourceId: string, link: SubLink, shortcut: Shortcut, order: string[]): boolean => {
    if (isHere(link.url)) return false
    const next = takeOutSubLink(shortcutsStore.shortcuts, sourceId, link, shortcut, order)
    apply(next, [sourceId, shortcut.id], `已把“${link.name}”变成快捷方式`)
    return true
  }

  // 子页面挪到同一个网站的另一个图标里；放回原来的图标就什么都不变
  const moveInto = (sourceId: string, targetId: string, link: SubLink) => {
    const target = byId(targetId)
    if (!target || sourceId === targetId) return
    const next = moveSubLink(shortcutsStore.shortcuts, sourceId, targetId, link)
    const note = whereItWent(target, next)
    apply(next, [sourceId, targetId], `已把“${link.name}”挪到“${target.name}”的子页面里${note}`, note ? 8000 : undefined)
  }

  // 子页面在菜单里换了位置，排到第 to 个。和拖着图标排序一样直接存，不出提示
  const sortLink = (id: string, link: SubLink, to: number): Promise<boolean> => {
    const shortcut = byId(id)
    if (!shortcut) return Promise.resolve(false)
    const links = subLinksOf(shortcut)
    const from = links.findIndex((l) => l.url === link.url && l.name === link.name)
    return shortcutsStore.setSubLinks(id, subLinksToStore(shortcut.url, moveItem(links, from, to)))
  }

  // 开着的标签页变成快捷方式。网格里已经有这个网址时返回 false
  const addPage = (shortcut: Shortcut, order: string[]): boolean => {
    if (isHere(shortcut.url)) return false
    apply(insertByOrder(shortcutsStore.shortcuts, shortcut, order), [shortcut.id], `已添加“${shortcut.name}”`)
    return true
  }

  // 开着的标签页加成 target 的子页面
  const addPageInto = (targetId: string, link: SubLink) => {
    const target = byId(targetId)
    if (!target) return
    const next = addSubLink(shortcutsStore.shortcuts, targetId, link)
    const note = whereItWent(target, next)
    apply(next, [targetId], `已把“${link.name}”加成“${target.name}”的子页面${note}`, note ? 8000 : undefined)
  }

  return { takeIn, takeOut, moveInto, sortLink, addPage, addPageInto }
}
