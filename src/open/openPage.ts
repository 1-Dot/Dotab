// 打开网页只有这一个入口。图标、Alt+数字、未读角标、右键菜单里的子页面和标签页、推荐、稍后读、
// 刚复制的链接、二维码、搜索，都从这里走，规矩只写一遍：
//
// 1. 已经开着就切过去。快捷方式：这个网站开着就算；子页面、稍后读、未读消息：得正好是那一页。
//    设置里能关（已经开着时切过去）。推荐里写着“切换到此标签页”的、右键菜单里列出来的，点了一定切。
//    那个标签页刚好关了，就照第 2 条在这里打开。
// 2. 在这个标签页打开：从点的（或键盘选中的）那一块展开，见 spot.ts。没有这么一块（直接回车搜索、
//    输网址、识图）、动画关着、系统要求减少动态效果时，直接跳。
// 3. 后退回来时收回到这个网站的图标：指明了就是那个快捷方式，没指明就找同一个网站的，路径最贴近的优先。
//    图标不在窗口里就不收，新标签页照平时的样子出来。
//
// 在新标签页、新窗口打开的不归这里管：链接让浏览器自己处理，不是链接的用 openApart 或 openInNewTab。
import { useOpenTabs } from '../composables/useOpenTabs'
import { findSiteShortcuts } from '../model/siteMatch'
import { useSettingsStore } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { useToastStore } from '../stores/toast'
import { cancelOpening, isOpening, playOpenAnimation } from '../utils/openAnimation'
import { forgetReturn, rememberForReturn } from '../utils/openReturn'
import { openTabOfPage, openTabsOf } from '../utils/openTabMatch'
import { openInThisTab, switchToTab } from '../utils/suggest/browser'
import { isBrowserUrl } from '../utils/url'
import { setLocation } from './location'
import { gridSpot, type Spot } from './spot'

export interface OpenRequest {
  url: string
  // 从哪里展开；没有就直接跳
  from?: Spot | null
  // 已经开着时切过去。不写就不切，总在这里打开
  switchTo?: 'site' | 'page' | { id: number; windowId: number }
  // 后退时收回到哪个快捷方式（id）；不写就找同一个网站的
  home?: string
  // 离开前要等它做完（比如把改动存好）；不耽误动画开始
  after?: Promise<unknown>
  // 切过去了，这一页可能还留着
  onSwitched?: () => void
  // 不是换个网址就行的（交给 Chrome 的搜索接口、一次开几个站），自己来
  leave?: () => void
}

const tabToSwitch = ({ url, switchTo }: OpenRequest) => {
  if (!switchTo || typeof switchTo === 'object') return switchTo
  if (!useSettingsStore().switchToOpenTab) return undefined
  const { openTabs, ownWindowId } = useOpenTabs()
  return switchTo === 'site'
    ? openTabsOf(url, openTabs.value, ownWindowId.value)[0]
    : openTabOfPage(url, openTabs.value, ownWindowId.value)
}

// 打开别的程序的网址（mailto:、obsidian:// 这类）：这一页不会走，展开了反而挡着
const staysHere = (url: string) =>
  /^[a-z][a-z0-9+.-]*:/i.test(url) && !/^https?:/i.test(url) && !isBrowserUrl(url)

const goTo = (url: string) => {
  if (!isBrowserUrl(url)) return setLocation(url)
  void openInThisTab(url).then((ok) => {
    if (ok) return
    cancelOpening()
    useToastStore().show('这个地址只能在地址栏里打开')
  })
}

const openHere = (request: OpenRequest) => {
  const { url, from, after, leave = () => goTo(url) } = request
  const go = after ? () => void after.then(leave, leave) : leave
  const mode = useSettingsStore().openAnimation
  if (!from || staysHere(url) || !playOpenAnimation(mode, from, go)) {
    forgetReturn()
    return go()
  }
  const home = request.home ?? findSiteShortcuts(useShortcutsStore().shortcuts, url, 1)[0]?.id
  const icon = home && gridSpot(home)?.icon
  if (icon) rememberForReturn(mode, home, icon)
  else forgetReturn()
}

export function openPage(request: OpenRequest): void {
  // 窗口正在长大时又来一次，只会是键还按着：点别处、按别的键都会先把它收掉
  if (isOpening()) return
  cancelOpening()
  const tab = tabToSwitch(request)
  if (!tab) return openHere(request)
  const { url, after, onSwitched } = request
  void (async () => {
    // 切过去时这个空的新标签页会顺手关掉，所以也要等存好
    await after?.catch(() => undefined)
    if (await switchToTab({ url, title: '', tabId: tab.id, windowId: tab.windowId })) onSwitched?.()
    else openHere(request)
  })()
}

/**
 * 在别处打开，这一页不动。开成后台标签页还是新窗口，由这一下按着的键决定，和点普通链接一样，
 * 所以要在点击事件里直接调用。
 */
export const openApart = (url: string) => {
  window.open(url, '_blank', 'noopener')
}
