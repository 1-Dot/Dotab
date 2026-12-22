import { matchDomain } from './siteSearch'
import { isSubLinkIcon } from './subLinkIcons'

// 快捷方式的副链接：右键图标可以直接去它的子页面。
// 常用网站有预设；用户改过之后存在快捷方式自己的 subLinks 里，预设就不再用。
export interface SubLink {
  name: string
  url: string
  icon?: string // Fluent 图标名；没有就按名称和网址自动配（见 subLinkIcons）
}

interface Preset {
  pattern: string
  links: (url: URL) => SubLink[]
}

const PRESETS: Preset[] = [
  {
    pattern: 'github.com',
    links: (url) => {
      const links: SubLink[] = [
        { name: '通知', url: 'https://github.com/notifications' },
        { name: '拉取请求', url: 'https://github.com/pulls' },
        { name: '议题', url: 'https://github.com/issues' },
      ]
      // 快捷方式指向某个用户主页时，加上他的仓库和星标
      const user = url.pathname.split('/').filter(Boolean)
      if (user.length === 1) {
        links.push(
          { name: '仓库', url: `https://github.com/${user[0]}?tab=repositories` },
          { name: '星标', url: `https://github.com/${user[0]}?tab=stars` },
        )
      }
      return links
    },
  },
  {
    pattern: 'youtube.com',
    links: () => [
      { name: '订阅', url: 'https://www.youtube.com/feed/subscriptions' },
      { name: '稍后观看', url: 'https://www.youtube.com/playlist?list=WL' },
      { name: '历史记录', url: 'https://www.youtube.com/feed/history' },
    ],
  },
  {
    pattern: 'bilibili.com',
    links: () => [
      { name: '动态', url: 'https://t.bilibili.com/' },
      { name: '稍后再看', url: 'https://www.bilibili.com/watchlater/#/list' },
      { name: '历史记录', url: 'https://www.bilibili.com/history' },
      { name: '消息', url: 'https://message.bilibili.com/' },
    ],
  },
  {
    pattern: 'x.com',
    links: () => [
      { name: '通知', url: 'https://x.com/notifications' },
      { name: '书签', url: 'https://x.com/i/bookmarks' },
      { name: '私信', url: 'https://x.com/messages' },
    ],
  },
  {
    pattern: 'twitter.com',
    links: () => [
      { name: '通知', url: 'https://x.com/notifications' },
      { name: '书签', url: 'https://x.com/i/bookmarks' },
      { name: '私信', url: 'https://x.com/messages' },
    ],
  },
  {
    pattern: 'zhihu.com',
    links: () => [
      { name: '关注', url: 'https://www.zhihu.com/follow' },
      { name: '热榜', url: 'https://www.zhihu.com/hot' },
    ],
  },
  {
    pattern: 'douban.com',
    links: () => [
      { name: '电影', url: 'https://movie.douban.com/' },
      { name: '读书', url: 'https://book.douban.com/' },
      { name: '音乐', url: 'https://music.douban.com/' },
    ],
  },
  {
    pattern: 'reddit.com',
    links: () => [
      { name: '热门', url: 'https://www.reddit.com/r/popular/' },
      { name: '收件箱', url: 'https://www.reddit.com/message/inbox/' },
    ],
  },
  {
    pattern: 'steampowered.com',
    links: () => [
      { name: '愿望单', url: 'https://store.steampowered.com/wishlist/' },
      { name: '特惠', url: 'https://store.steampowered.com/specials' },
    ],
  },
  {
    pattern: 'wikipedia.org',
    links: () => [
      { name: '中文维基', url: 'https://zh.wikipedia.org/', icon: 'globe' },
      { name: '随机条目', url: 'https://en.wikipedia.org/wiki/Special:Random' },
    ],
  },
]

export function presetSubLinks(shortcutUrl: string): SubLink[] {
  let url: URL
  try {
    url = new URL(shortcutUrl)
  } catch {
    return []
  }
  // translate.google.com 之类不能算成 google.com 的预设：取匹配最长的那条
  let best: Preset | null = null
  let bestLength = 0
  for (const preset of PRESETS) {
    const length = matchDomain(url.hostname, preset.pattern)
    if (length > bestLength) {
      best = preset
      bestLength = length
    }
  }
  // 子域名不同的（gist.github.com、music.youtube.com）不套用
  if (best && url.hostname.replace(/^www\./, '') !== best.pattern) return []
  return best ? best.links(url) : []
}

// 用户没填名称时按网址猜：github.com/notifications -> Notifications
export function subLinkName(input: string): string {
  try {
    const url = new URL(input)
    const segments = url.pathname.split('/').filter(Boolean)
    const last = segments.length ? decodeURIComponent(segments[segments.length - 1]) : ''
    const raw = last || url.hostname.replace(/^www\./, '').split('.')[0]
    const words = raw.replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' ').trim()
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : url.hostname
  } catch {
    return input
  }
}

// 一个快捷方式实际显示的副链接：自己设过的优先，否则用预设
export function subLinksOf(shortcut: { url: string; subLinks?: SubLink[] }): SubLink[] {
  return shortcut.subLinks ?? presetSubLinks(shortcut.url)
}

// 右键菜单里最多显示几个，再多的只在“子页面”对话框里看得到
export const SUB_LINK_MENU_LIMIT = 6

export const sameLinks = (a: readonly SubLink[], b: readonly SubLink[]) =>
  a.length === b.length && a.every((link, i) => link.name === b[i].name && link.url === b[i].url && link.icon === b[i].icon)

// 存下来的样子：和预设一样就不单独存（undefined），以后预设更新了也能跟着更新
export const subLinksToStore = (shortcutUrl: string, links: readonly SubLink[]): SubLink[] | undefined =>
  sameLinks(links, presetSubLinks(shortcutUrl)) ? undefined : links.map((l) => ({ ...l }))

export const parseSubLinks = (raw: unknown): SubLink[] | undefined => {
  if (!Array.isArray(raw)) return undefined
  return raw
    .filter(
      (item): item is SubLink =>
        !!item && typeof item === 'object' && typeof item.name === 'string' && typeof item.url === 'string',
    )
    .map(({ name, url, icon }) => (isSubLinkIcon(icon) ? { name, url, icon } : { name, url }))
}
