import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { canDisplay, shrinkIcon } from '../utils/imageResize'

// 262 把图片换成某个快捷方式的图标：和编辑对话框里上传的一样，先缩到图标用得上的大小再存，能撤销
export function useIconFromImage() {
  const shortcutsStore = useShortcutsStore()
  const toastStore = useToastStore()

  return async (id: string, file: File) => {
    const icon = await shrinkIcon(file).catch(() => '')
    if (!icon || !(await canDisplay(icon))) {
      toastStore.show('这张图打不开，图标没换')
      return
    }
    const target = shortcutsStore.shortcuts.find((s) => s.id === id)
    // 存不下时 store 自己恢复并说明原因
    if (!target || !(await shortcutsStore.setIcon(id, icon))) return
    toastStore.show(`已给“${target.name}”换了图标`, {
      actionLabel: '撤销',
      action: () => void shortcutsStore.setIcon(id, target.customFavicon),
    })
  }
}
