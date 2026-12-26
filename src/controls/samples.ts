// 样张页用的示例内容。都是写死的，和你自己的快捷方式、设置没有关系，每次打开都一样，前后两张截图才好比。
// 这个文件最先加载（隔离用户数据之前），只引用常量和类型。
import type { Shortcut } from '../model/shortcuts'
import type { SettingsState } from '../model/settings'
import type { ReadLaterItem } from '../model/readLater'
import type { WallpaperEntry } from '../model/wallpaper'
import {
  BILI_NOTIFY_KEY,
  BILI_TOVIEW_COUNT_KEY,
  BILI_TOVIEW_KEY,
  BILI_UNREAD_KEY,
  GITHUB_NOTIFY_KEY,
  GITHUB_UNREAD_KEY,
  READ_LATER_KEY,
  SETTINGS_KEY,
  SHORTCUTS_KEY,
  WALLPAPER_KEY,
  WALLPAPER_RECENT_KEY,
} from '../data/storageKeys'

const svgUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`

const icon = (color: string) =>
  svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/><circle cx="32" cy="32" r="14" fill="#fff"/></svg>`,
  )

const BLUE = icon('#5b8def')
const GREEN = icon('#3fae7c')
const ORANGE = icon('#e58a3c')
const VIOLET = icon('#8b6fd6')
const PINK = icon('#e0709b')

// 识图对话框里放的那张图
export const SAMPLE_PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#9ecbe8"/><circle cx="240" cy="52" r="22" fill="#fff"/><path d="M0 180V130l80-56 64 48 48-30 128 88z" fill="#4f86a8"/></svg>'

type Id = 'plain' | 'docs' | 'one' | 'bili' | 'github' | 'letter'

export const SHORTCUTS: (Shortcut & { id: Id })[] = [
  // 没有搜索和子页面：右键菜单只有三项
  { id: 'plain', name: '示例', url: 'https://plain.example/', customFavicon: BLUE, subLinks: [] },
  // 有搜索、子页面，还开着几页，其中一页开了两个：右键菜单最全的样子
  {
    id: 'docs',
    name: '文档',
    url: 'https://docs.example/',
    customFavicon: GREEN,
    search: 'https://docs.example/search?q={query}',
    subLinks: [
      { name: '通知', url: 'https://docs.example/inbox', icon: 'alert' },
      { name: '收藏', url: 'https://docs.example/stars', icon: 'star' },
    ],
  },
  { id: 'one', name: '网站', url: 'https://one.example/', customFavicon: ORANGE, subLinks: [] },
  { id: 'bili', name: 'Bilibili', url: 'https://www.bilibili.com/', customFavicon: PINK },
  { id: 'github', name: 'GitHub', url: 'https://github.com/', customFavicon: VIOLET },
  { id: 'letter', name: 'Letter', url: 'https://letter.example/', subLinks: [] },
]

const READ_LATER: ReadLaterItem[] = [
  { id: 'a', url: 'https://plain.example/a', title: '一篇放着没看的文章', addedAt: 1 },
  { id: 'b', url: 'https://docs.example/b', title: 'Getting started', addedAt: 2 },
  { id: 'c', url: 'https://letter.example/c', title: '没有图标的网页', addedAt: 3 },
]

const wallpaper = (id: string, over: Partial<WallpaperEntry>): WallpaperEntry => ({
  source: 'spotlight',
  id,
  cached: true,
  // 样张里只有出处，不显示图
  remote: `https://plain.example/${id}.jpg`,
  title: '',
  copyright: '© 示例摄影师 / 示例图库',
  location: '示例海湾',
  link: 'https://plain.example/wallpaper',
  day: '',
  fallback: false,
  favorite: false,
  ...over,
})

const WALLPAPERS = [
  wallpaper('now', { title: '清晨的海岸' }),
  wallpaper('older', { title: '午后的沙丘', location: '示例沙漠' }),
]

// 样张用的设置：深浅色和强调色由外面给，其他都是默认的
export const sampleSettings = (theme: 'light' | 'dark', accent: string): Partial<SettingsState> => ({
  themeMode: theme,
  accent,
  // 入场动画和占位文字动画都是一次性的，复制样张时用不上；正好也给开关留一个“关”的样子
  entranceAnimation: false,
  placeholderFade: false,
})

export const sampleStorage = (theme: 'light' | 'dark', accent: string): Record<string, unknown> => ({
  [SETTINGS_KEY]: sampleSettings(theme, accent),
  [SHORTCUTS_KEY]: SHORTCUTS,
  [READ_LATER_KEY]: READ_LATER,
  [BILI_NOTIFY_KEY]: true,
  [BILI_UNREAD_KEY]: { counts: { reply: 9, at: 0, like: 0, system: 0, up: 0, dm: 3 }, checkedAt: 1 },
  [BILI_TOVIEW_KEY]: true,
  [BILI_TOVIEW_COUNT_KEY]: { count: 36, checkedAt: 1 },
  [GITHUB_NOTIFY_KEY]: true,
  [GITHUB_UNREAD_KEY]: { count: 0, dot: true, checkedAt: 1 },
  [WALLPAPER_KEY]: WALLPAPERS[0],
  [WALLPAPER_RECENT_KEY]: WALLPAPERS,
})

// 开着的标签页
export const TABS = [
  { id: 11, windowId: 1, url: 'https://docs.example/guide', title: '使用指南', lastAccessed: 3 },
  { id: 12, windowId: 1, url: 'https://docs.example/api', title: 'API 参考', lastAccessed: 2 },
  { id: 14, windowId: 1, url: 'https://docs.example/guide#start', title: '使用指南', lastAccessed: 0 },
  { id: 13, windowId: 1, url: 'https://one.example/', title: '开着的一页', lastAccessed: 1 },
]

// 子页面对话框里“常去的页面”从浏览记录里来
export const HISTORY = [
  { url: 'https://docs.example/changelog', title: '更新日志', visitCount: 9, typedCount: 0, lastVisitTime: 1 },
  { url: 'https://docs.example/examples', title: '示例', visitCount: 6, typedCount: 0, lastVisitTime: 1 },
]

// 剪贴板里的链接
export const CLIPBOARD = 'https://plain.example/copied'

// 点工具栏图标时正在看的网页：一页还能加，一页已经是子页面、也在稍后读里
export const POPUP_PAGES = {
  fresh: { url: 'https://docs.example/changelog', title: '更新日志' },
  done: { url: 'https://docs.example/inbox', title: '通知' },
}

// 小图标：真的扩展里是 Chrome 缓存的网站图标。letter.example 这个网站没有图标，显示首字母或默认图标
const FAVICONS: Record<string, string> = {
  'plain.example': BLUE,
  'docs.example': GREEN,
  'one.example': ORANGE,
  'www.bilibili.com': PINK,
  'github.com': VIOLET,
}
export const sampleFavicon = (pageUrl: string): string => {
  try {
    return FAVICONS[new URL(pageUrl).hostname] ?? 'data:,'
  } catch {
    return 'data:,'
  }
}
