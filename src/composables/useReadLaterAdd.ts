import { clipTitle, displayTitle } from '../model/readLater'
import { useReadLaterStore } from '../stores/readLater'
import { useToastStore } from '../stores/toast'

// 放进稍后读，给一条能撤销的提示。拖进来的链接、从右键菜单里拖出来的标签页共用
export function useReadLaterAdd() {
  const readLaterStore = useReadLaterStore()
  const toastStore = useToastStore()

  return async (url: string, title: string) => {
    const result = await readLaterStore.add(url, title)
    if (result.status === 'invalid') {
      toastStore.show('只能把网页链接放进稍后读')
    } else if (result.status === 'failed') {
      toastStore.show('没能放进稍后读，存储出了问题')
    } else if (result.status === 'exists') {
      toastStore.show(`“${clipTitle(displayTitle(result.item))}”已经在稍后读里了`)
    } else {
      const { item, dropped } = result
      toastStore.show(
        dropped
          ? `已放进稍后读，最早的“${clipTitle(displayTitle(dropped))}”被挤出去了`
          : `已放进稍后读“${clipTitle(displayTitle(item))}”`,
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
}
