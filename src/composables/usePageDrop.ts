import { onMounted, onUnmounted, ref } from 'vue'
import type { Shortcut } from '../model/shortcuts'
import { openPage } from '../open/openPage'
import { boxSpot } from '../open/spot'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { useUiStore } from '../stores/ui'
import { titleFromDropHtml } from '../utils/dropTitle'
import { qrWebLink } from '../utils/linkText'
import { defaultShortcutName, findSameUrl } from '../utils/newShortcut'
import { scanQrCode } from '../utils/qrScan'
import { useIconFromImage } from './useIconFromImage'
import { useReadLaterAdd } from './useReadLaterAdd'
import { SHORTCUT_DRAG_TYPE } from './useShortcutReorder'

interface PageDropOptions {
  isModalOpen: () => boolean
  isTextField: (el: Element | null) => boolean
  cleanLink: (url: string) => string
}

// 图标方块外面再宽一点点也算停在图标上
const ICON_SLACK = 4

// 整个页面上的粘贴和拖放：图片（停在图标上就换成它的图标；别处有二维码先给二维码，没有就识图）、链接（加快捷方式或放进稍后读）
export function usePageDrop({ isModalOpen, isTextField, cleanLink }: PageDropOptions) {
  const uiStore = useUiStore()
  const toastStore = useToastStore()
  const shortcutsStore = useShortcutsStore()
  const addToReadLater = useReadLaterAdd()
  const changeIcon = useIconFromImage()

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
        action: (button) => openPage({ url: cleanLink(link.href), from: boxSpot(button) }),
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

  // --- 拖进图片识图或换图标、拖进链接加快捷方式 ---
  const linkOver = ref(false)
  // 拖着链接时底部出现稍后读架，停在架子上就放进稍后读
  const linkDragging = ref(false)
  const shelfOver = ref(false)
  // 262 拖着图片时正停在哪个快捷方式的图标上，松手就换成它的图标
  const imageOverId = ref<string | null>(null)
  let dragDepth = 0

  const resetDrag = () => {
    linkOver.value = false
    linkDragging.value = false
    shelfOver.value = false
    imageOverId.value = null
  }

  // 只认看得见的那个图标方块；停在名字上、两个图标之间都不算，照旧识图
  const iconAt = (event: DragEvent): string | null => {
    const cell = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.shortcuts-grid [data-shortcut-id]')
    const r = cell?.querySelector('.shortcut-icon-container')?.getBoundingClientRect()
    if (!cell || !r) return null
    const { clientX: x, clientY: y } = event
    const inside =
      x >= r.left - ICON_SLACK && x <= r.right + ICON_SLACK && y >= r.top - ICON_SLACK && y <= r.bottom + ICON_SLACK
    return inside ? (cell.dataset.shortcutId ?? null) : null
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
    if (dragDepth === 0) resetDrag()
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
    imageOverId.value = kind === 'image' ? iconAt(event) : null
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
    resetDrag()
    if (isModalOpen()) return
    const dt = event.dataTransfer
    if (!dt) return
    const kind = dragKind(event)
    if (kind === 'image') {
      event.preventDefault()
      const file = Array.from(dt.files).find((f) => f.type.startsWith('image/'))
      const iconId = iconAt(event)
      if (!file) toastStore.show('只能拖入图片文件')
      else if (iconId) void changeIcon(iconId, file)
      else void handleImage(file)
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
    resetDrag()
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

  return { linkOver, linkDragging, shelfOver, imageOverId }
}
