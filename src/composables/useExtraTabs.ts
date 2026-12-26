import { useToastStore } from '../stores/toast'
import { extraTabs, isSamePage, type OpenTab } from '../utils/openTabMatch'
import { closeTab, reopenTabs } from '../utils/suggest/browser'
import { useOpenTabs } from './useOpenTabs'

// 同一页开了几个的只留一个，其余关掉，给一条能撤销的提示。groups 是菜单打开那一刻归好的几组
export function useExtraTabs() {
  const toastStore = useToastStore()
  const { openTabs } = useOpenTabs()

  // 菜单开着的这会儿可能有的关了、有的去了别的网址，按现在的来，免得关错
  const stillSame = (group: readonly OpenTab[]): OpenTab[] => {
    const now = group.flatMap(({ id }) => openTabs.value.find((tab) => tab.id === id) ?? [])
    return now.filter((tab) => isSamePage(tab.url, group[0].url))
  }

  return async (groups: readonly OpenTab[][]) => {
    const extra = groups.flatMap((group) => extraTabs(stillSame(group)))
    // 一个一个关，Chrome 才会各记各的，撤销时能分别找回来
    const closed: string[] = []
    for (const { id, url } of extra) if (await closeTab(id)) closed.push(url)
    if (!closed.length) {
      if (extra.length) toastStore.show('没能关掉，过一会儿再试')
      return
    }
    toastStore.show(`已关掉多余的 ${closed.length} 页`, { actionLabel: '撤销', action: () => void reopenTabs(closed) })
  }
}
