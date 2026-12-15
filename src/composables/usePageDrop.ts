import { onMounted, onUnmounted, ref } from 'vue'
import type { Shortcut } from '../model/shortcuts'
import { displayTitle as readLaterTitle } from '../model/readLater'
import { useReadLaterStore } from '../stores/readLater'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { useUiStore } from '../stores/ui'
import { titleFromDropHtml } from '../utils/dropTitle'
import { qrWebLink } from '../utils/linkText'
import { defaultShortcutName, findSameUrl } from '../utils/newShortcut'
import { scanQrCode } from '../utils/qrScan'
import { SHORTCUT_DRAG_TYPE } from './useShortcutReorder'

interface PageDropOptions {
  isModalOpen: () => boolean
  isTextField: (el: Element | null) => boolean
  cleanLink: (url: string) => string
}

// 整个页面上的粘贴和拖放：图片（有二维码先给二维码，没有就识图）、链接（加快捷方式或放进稍后读）
export function usePageDrop({ isModalOpen, isTextField, cleanLink }: PageDropOptions) {
  const uiStore = useUiStore()
  const toastStore = useToastStore()
  const shortcutsStore = useShortcutsStore()
  const readLaterStore = useReadLaterStore()

  // --- 粘贴或拖进图片：有二维码先给二维码，没有就识图 ---
  const clipText = (text: string, max = 48) => (text.length > max ? text.slice(0, max - 1) + '…' : text)

  const handleImage = async (file: File) => {
    const text = await scanQrCode(file)
    if (!text) {
      uiStore.openLensWithImage(file)
      return
    }
    const lens = () => uiStore.openLensWithImage(file)
    const link = qrWebLink(text)
    if (link) {
      // 显示完整的域名，打开前看得清是哪个网站
      const shown = link.host + (link.pathname === '/' ? '' : link.pathname) + link.search
      toastStore.show(`二维码：${link.protocol === 'http:' ? 'http://' : ''}${clipText(shown, 56)}`, {
        actionLabel: '打开链接',
        action: () => {
          window.location.href = cleanLink(link.href)
        },
        secondaryLabel: '识图',
        secondaryAction: lens,
        duration: 12000,
      })
      return
    }
    toastStore.show(`二维码：${clipText(text.replace(/\s+/g, ' '))}`, {
      actionLabel: '复制',
      action: () => {
        navigator.clipboard.writeText(text).then(
          () => toastStore.show('已复制二维码内容'),
          () => toastStore.show('复制失败'),
        )
      },
      secondaryLabel: '识图',
      secondaryAction: lens,
      duration: 12000,
    })
  }

  // --- 粘贴图片直接识图 ---
  const imageFromClipboard = (event: ClipboardEvent): File | null => {
    const items = Array.from(event.clipboardData?.items ?? [])
    const image = items.find((item) => item.kind === 'file' && item.type.startsWith('image/'))
    return image?.getAsFile() ?? null
  }

  const onWindowPaste = (event: ClipboardEvent) => {
    // 打开的对话框自己处理粘贴（识图面板、添加快捷方式的图标）
    if (isModalOpen()) return
    const types = Array.from(event.clipboardData?.types ?? [])
    // 在输入框里粘贴时，剪贴板有文字就当普通粘贴
    if (isTextField(document.activeElement) && types.includes('text/plain')) return
    const file = imageFromClipboard(event)
    if (!file) return
    event.preventDefault()
    void handleImage(file)
  }

  // --- 拖进图片识图、拖进链接加快捷方式 ---
  const linkOver = ref(false)
  // 拖着链接时底部出现稍后读架，停在架子上就放进稍后读
  const linkDragging = ref(false)
  const shelfOver = ref(false)
  let dragDepth = 0

  const resetLinkDrag = () => {
    linkOver.value = false
    linkDragging.value = false
    shelfOver.value = false
  }

  const dragKind = (event: DragEvent): 'image' | 'link' | null => {
    const dt = event.dataTransfer
    if (!dt) return null
    const types = Array.from(dt.types)
    if (types.includes(SHORTCUT_DRAG_TYPE)) return null
    if (types.includes('Files')) {
      const items = Array.from(dt.items ?? [])
      // 拖动中能看到文件类型时只接图片；看不到时先接，松手再判断
      if (items.length === 0 || items.some((item) => item.kind === 'file' && item.type.startsWith('image/'))) {
        return 'image'
      }
      return null
    }
    if (types.includes('text/uri-list')) return 'link'
    return null
  }

  const onWindowDragEnter = () => {
    dragDepth++
  }

  const onWindowDragLeave = () => {
    dragDepth = Math.max(dragDepth - 1, 0)
    if (dragDepth === 0) resetLinkDrag()
  }

  const onWindowDragOver = (event: DragEvent) => {
    if (isModalOpen()) return
    const kind = dragKind(event)
    if (!kind) return
    event.preventDefault()
    const target = event.target as HTMLElement | null
    const overShelf = kind === 'link' && !!target?.closest?.('.read-later')
    // 停在搜索框上：松手是把链接放进搜索框，不是加快捷方式
    const overSearch = kind === 'link' && !!target?.closest?.('.search-box-wrapper')
    linkDragging.value = kind === 'link'
    shelfOver.value = overShelf
    linkOver.value = kind === 'link' && !overShelf && !overSearch
  }

  const shortReadLaterTitle = (title: string) => (title.length > 24 ? `${title.slice(0, 24)}…` : title)

  const addToReadLater = async (raw: string, title: string) => {
    const result = await readLaterStore.add(raw, title)
    if (result.status === 'invalid') {
      toastStore.show('只能把网页链接放进稍后读')
    } else if (result.status === 'failed') {
      toastStore.show('没能放进稍后读，存储出了问题')
    } else if (result.status === 'exists') {
      toastStore.show(`“${shortReadLaterTitle(readLaterTitle(result.item))}”已经在稍后读里了`)
    } else {
      const { item, dropped } = result
      toastStore.show(
        dropped
          ? `已放进稍后读，最早的“${shortReadLaterTitle(readLaterTitle(dropped))}”被挤出去了`
          : `已放进稍后读“${shortReadLaterTitle(readLaterTitle(item))}”`,
        {
          actionLabel: '撤销',
          action: async () => {
            await readLaterStore.remove(item.id)
            if (dropped) await readLaterStore.restore(dropped, 0)
          },
        },
      )
    }
  }

  const addLink = (raw: string) => {
    let url: URL
    try {
      url = new URL(cleanLink(raw.trim()))
    } catch {
      toastStore.show('这个链接认不出来')
      return
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      toastStore.show('只能添加网页链接')
      return
    }
    const existing = findSameUrl(shortcutsStore.shortcuts, url.href)
    if (existing) {
      toastStore.show(`“${existing.name}”已经在这里了`)
      return
    }
    const shortcut: Shortcut = { id: crypto.randomUUID(), name: defaultShortcutName(url.href), url: url.href }
    void shortcutsStore.restoreShortcut(shortcut, shortcutsStore.shortcuts.length)
    toastStore.show(`已添加“${shortcut.name}”`, {
      actionLabel: '撤销',
      action: () => shortcutsStore.deleteShortcut(shortcut.id),
    })
  }

  const onWindowDrop = (event: DragEvent) => {
    dragDepth = 0
    const wasLink = linkDragging.value
    const toShelf = shelfOver.value
    resetLinkDrag()
    if (isModalOpen()) return
    const dt = event.dataTransfer
    if (!dt) return
    const kind = dragKind(event)
    if (kind === 'image') {
      event.preventDefault()
      const file = Array.from(dt.files).find((f) => f.type.startsWith('image/'))
      if (file) void handleImage(file)
      else toastStore.show('只能拖入图片文件')
      return
    }
    if (kind === 'link' || wasLink) {
      // 搜索框自己接住了（放进搜索框）
      if ((event.target as HTMLElement | null)?.closest?.('.search-box-wrapper')) return
      event.preventDefault()
      const url = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((line) => line && !line.startsWith('#'))
      if (!url) return
      if (toShelf) void addToReadLater(url, titleFromDropHtml(dt.getData('text/html'), url))
      else addLink(url)
    }
  }

  // 在页面里拖起又放回原处（或按 Esc）时，收起落点
  const onWindowDragEnd = () => {
    dragDepth = 0
    resetLinkDrag()
  }

  onMounted(() => {
    window.addEventListener('paste', onWindowPaste)
    window.addEventListener('dragenter', onWindowDragEnter)
    window.addEventListener('dragleave', onWindowDragLeave)
    window.addEventListener('dragover', onWindowDragOver)
    window.addEventListener('drop', onWindowDrop)
    window.addEventListener('dragend', onWindowDragEnd)
  })

  onUnmounted(() => {
    window.removeEventListener('paste', onWindowPaste)
    window.removeEventListener('dragenter', onWindowDragEnter)
    window.removeEventListener('dragleave', onWindowDragLeave)
    window.removeEventListener('dragover', onWindowDragOver)
    window.removeEventListener('drop', onWindowDrop)
    window.removeEventListener('dragend', onWindowDragEnd)
  })

  return { linkOver, linkDragging, shelfOver }
}
