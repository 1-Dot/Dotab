// Micatab 存数据用到的所有键，集中在这里，免得两处各写一份、改了一处忘了另一处。
// 这个文件只有常量，后台脚本也引用它。
// 扩展以前叫 Dotab，0.6.80 改名 Micatab。存着数据的名字都还是 dotab 开头，不要跟着改：
// 改了就读不到以前的快捷方式、设置、壁纸和同步（data/__tests__/storedNames.spec.ts 盯着）。

// chrome.storage.local：跟着扩展走的正式数据（开发模式和测试里退回 localStorage）
export const SHORTCUTS_KEY = 'dotab-shortcuts'
export const SETTINGS_KEY = 'dotab-settings'
export const READ_LATER_KEY = 'dotab-read-later'
// 在网页或标签栏上右键放进稍后读时被挤掉的，等新标签页说一声；说过就清空，不同步
export const READ_LATER_DROPPED_KEY = 'dotab-read-later-dropped'
export const PICKS_KEY = 'dotab-picks'
// 后台记下的默认搜索引擎（只记引擎名字）
export const SEARCH_ENGINE_KEY = 'dotab-search-engine'

// B站未读消息：开关只在这台电脑上（权限也是一台一台给的），数字由后台写
export const BILI_NOTIFY_KEY = 'dotab-bili-notify'
export const BILI_UNREAD_KEY = 'dotab-bili-unread'
// B站稍后再看总数：开关和数字
export const BILI_TOVIEW_KEY = 'dotab-bili-toview'
export const BILI_TOVIEW_COUNT_KEY = 'dotab-bili-toview-count'
// YouTube、GitHub 未读数：和 B站 一样只在这台电脑上
export const YOUTUBE_NOTIFY_KEY = 'dotab-youtube-notify'
export const YOUTUBE_UNREAD_KEY = 'dotab-youtube-unread'
export const GITHUB_NOTIFY_KEY = 'dotab-github-notify'
export const GITHUB_UNREAD_KEY = 'dotab-github-unread'

// 在线壁纸（必应、Windows 聚焦）：只在这台电脑上，后台下载。
// WALLPAPER_KEY 很小，是“现在显示哪张”，新标签页启动时读；图片本身在 Cache Storage 里
export const WALLPAPER_KEY = 'dotab-wallpaper'
// 后台自己用的：必应今天那张、聚焦排着队的下几张、看过哪些
export const WALLPAPER_STATE_KEY = 'dotab-wallpaper-state'
// 最近显示过的十来张（只有地址和出处），右下角往回翻用；后台写，新标签页读
export const WALLPAPER_RECENT_KEY = 'dotab-wallpaper-recent'
// 收藏的壁纸（地址和出处）。没存过时是预置的两张
export const WALLPAPER_FAVORITES_KEY = 'dotab-wallpaper-favorites'
// 新标签页记下的屏幕像素，后台按它缩图
export const SCREEN_KEY = 'dotab-screen'
// 新标签页记下的窗口大小、深浅色和柔化的滑块，后台照着提前把壁纸成品做好
export const BACKDROP_RECIPE_KEY = 'dotab-backdrop-recipe'

// 同步的开关和状态（后台脚本管同步，新标签页读这里显示状态）
export const SYNC_STATE_KEY = 'dotab-sync-state'

// chrome.storage.sync：多设备同步
export const SYNC_META_KEY = 'dotab-sync-meta'
export const SYNC_CHUNK_PREFIX = 'dotab-sync-'

// localStorage：只在这台电脑上、丢了也没关系的小东西（同步读写，页面一打开就能用）
export const LOCAL_KEYS = {
  themeHint: 'dotab-theme-mode',
  autoAccent: 'dotab-auto-accent',
  clipboardSeen: 'dotab-clipboard-seen',
  rates: 'dotab-rates',
  // 以前同步开关存在这里，现在搬到 SYNC_STATE_KEY；只在升级时读一次
  syncEnabled: 'dotab-sync-enabled',
  syncDevice: 'dotab-sync-device',
  syncPending: 'dotab-sync-pending',
  imagesShrunk: 'dotab-images-shrunk',
  // 站内搜索标签：说过“不用”网站自己联想的网站（B站 这类要权限的），只在这台电脑上
  siteSuggestDeclined: 'dotab-site-suggest-declined',
} as const

// sessionStorage：只对这一个标签页
export const SESSION_KEYS = {
  focusTaken: 'dotab-focus-taken',
  // 243 从快捷方式打开网站时记下是哪个图标，后退回来时页面收回到它
  openReturn: 'dotab-open-return',
} as const

type LocalKey = (typeof LOCAL_KEYS)[keyof typeof LOCAL_KEYS]

// 读写 localStorage。隐私模式、存储满了之类读写失败时当作没有
export const localGet = (key: LocalKey): string | null => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export const localSet = (key: LocalKey, value: string | null): void => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // 存不下就算了
  }
}

export const localGetJson = <T = unknown>(key: LocalKey): T | null => {
  const raw = localGet(key)
  if (raw === null) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}
