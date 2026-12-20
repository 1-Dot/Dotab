// 设置的数据格式和整理规则。不依赖 Vue 和 Pinia，后台脚本（同步）也用它。
import { DEFAULT_ACCENT, isAccentId } from '../data/accents'
import { isEngineId, type EngineId } from '../data/searchEngines'

// bing、spotlight：在线壁纸（必应每日壁纸、Windows 聚焦），value 不用；图片由后台下载缓存在这台电脑上
export interface BackgroundSetting {
  type: 'default' | 'color' | 'image' | 'bing' | 'spotlight'
  value: string
}

export const isOnlineBackground = (bg: BackgroundSetting): bg is BackgroundSetting & { type: 'bing' | 'spotlight' } =>
  bg.type === 'bing' || bg.type === 'spotlight'

export type ThemeMode = 'system' | 'light' | 'dark'

// 实验选项：点快捷方式时的打开动画，默认关闭
export type OpenAnimation = 'off' | 'fade' | 'grow'
export const isOpenAnimation = (value: unknown): value is OpenAnimation =>
  value === 'off' || value === 'fade' || value === 'grow'

// 点进搜索框时占位文字怎么变成光标：off = 直接消失，fade = 逐字淡出
export type PlaceholderMorph = 'off' | 'fade'

// 搜索框下面的推荐，每种来源都能单独关掉
export interface SuggestSettings {
  engine: boolean // 搜索引擎的联想词
  source: 'auto' | EngineId // 联想词从哪个引擎来；auto 跟着你的默认搜索引擎
  tabs: boolean // 已打开的标签页
  devices: boolean // 其他设备上开着的标签页（Chrome 同步来的）
  bookmarks: boolean // 收藏夹
  history: boolean // 浏览过的网页（不含搜索结果页）
  autofill: boolean // 像地址栏一样把常去的网址直接补进输入框
  learnPicks: boolean // 记住你打什么字时选了哪个网页，下次排第一
  stripTracking: boolean // 打开链接前去掉 utm_、fbclid 这类跟踪参数
}

export const defaultSuggest = (): SuggestSettings => ({
  engine: true,
  source: 'auto',
  tabs: true,
  devices: true,
  bookmarks: true,
  history: true,
  autofill: true,
  learnPicks: true,
  stripTracking: true,
})

export const parseSuggest = (raw: unknown): SuggestSettings => {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const base = defaultSuggest()
  const flag = (key: Exclude<keyof SuggestSettings, 'source'>) =>
    typeof value[key] === 'boolean' ? (value[key] as boolean) : base[key]
  return {
    engine: flag('engine'),
    source: value.source === 'auto' || isEngineId(value.source) ? value.source : 'auto',
    tabs: flag('tabs'),
    devices: flag('devices'),
    bookmarks: flag('bookmarks'),
    history: flag('history'),
    autofill: flag('autofill'),
    learnPicks: flag('learnPicks'),
    stripTracking: flag('stripTracking'),
  }
}

export interface SettingsState {
  greetingMessage: string
  avatarUrl: string
  backgroundLight: BackgroundSetting
  backgroundDark: BackgroundSetting
  // 背景图上加原设计稿的叠加层（上浅下透的渐变 + 渐进模糊），默认打开
  backgroundOverlay: boolean
  // 叠加层的浓淡按图片明暗自动调整（默认打开）；关掉就用原稿的浓淡
  overlayAdaptive: boolean
  // 底色浓度，百分比，100 是默认
  overlayStrength: number
  // 渐进模糊最上面的模糊值，和 Figma 的数值一致，原稿是 64
  overlayBlur: number
  // 打开页面时壁纸入场：从稍大缩回原位并由糊变清（只在柔化背景图打开时有效），默认关
  wallpaperEntrance: boolean
  // 在线壁纸：右下角显示地点和出处（默认开）
  wallpaperCredit: boolean
  // 在线壁纸：只在收藏的几张里轮换（默认关；没有收藏时照常）
  wallpaperFavoritesOnly: boolean
  themeMode: ThemeMode
  accent: string
  entranceAnimation: boolean
  openAnimation: OpenAnimation
  // 点进搜索框时占位文字逐字淡出成光标，默认开
  placeholderFade: boolean
  // 新标签页打开时光标进搜索框（实验，默认关闭）
  focusSearchOnOpen: boolean
  // 点快捷方式时，如果这个网站已经开着，就切到那个标签页（默认打开）
  switchToOpenTab: boolean
  suggest: SuggestSettings
}

const isThemeMode = (value: unknown): value is ThemeMode =>
  value === 'system' || value === 'light' || value === 'dark'

export const DEFAULT_GREETING = 'Hello, User'
export const DEFAULT_AVATAR = '/images/avatar.png'

export const defaultBackground = (): BackgroundSetting => ({ type: 'default', value: '' })

export const parseBackground = (raw: unknown): BackgroundSetting | undefined => {
  if (
    raw &&
    typeof raw === 'object' &&
    'type' in raw &&
    'value' in raw &&
    typeof (raw as BackgroundSetting).value === 'string'
  ) {
    const t = (raw as BackgroundSetting).type
    if (t === 'default' || t === 'color' || t === 'image' || t === 'bing' || t === 'spotlight') {
      return raw as BackgroundSetting
    }
  }
  return undefined
}

export const OVERLAY_STRENGTH_RANGE = [0, 150] as const
export const OVERLAY_BLUR_RANGE = [0, 128] as const

const intInRange = (value: unknown, [min, max]: readonly [number, number], fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback

// 把存储里的内容整理成完整的设置，缺失或无效的字段用默认值
export const parseSettings = (raw: unknown): SettingsState => {
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<Record<keyof SettingsState, unknown>>) : {}
  return {
    greetingMessage:
      typeof parsed.greetingMessage === 'string' ? parsed.greetingMessage : DEFAULT_GREETING,
    avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl : DEFAULT_AVATAR,
    backgroundLight: parseBackground(parsed.backgroundLight) ?? defaultBackground(),
    backgroundDark: parseBackground(parsed.backgroundDark) ?? defaultBackground(),
    backgroundOverlay: parsed.backgroundOverlay !== false,
    overlayAdaptive: parsed.overlayAdaptive !== false,
    overlayStrength: intInRange(parsed.overlayStrength, OVERLAY_STRENGTH_RANGE, 100),
    overlayBlur: intInRange(parsed.overlayBlur, OVERLAY_BLUR_RANGE, 64),
    wallpaperEntrance: parsed.wallpaperEntrance !== false,
    wallpaperCredit: parsed.wallpaperCredit !== false,
    wallpaperFavoritesOnly: parsed.wallpaperFavoritesOnly === true,
    themeMode: isThemeMode(parsed.themeMode) ? parsed.themeMode : 'system',
    accent: isAccentId(parsed.accent) ? parsed.accent : DEFAULT_ACCENT,
    entranceAnimation: typeof parsed.entranceAnimation === 'boolean' ? parsed.entranceAnimation : true,
    openAnimation: isOpenAnimation(parsed.openAnimation) ? parsed.openAnimation : 'off',
    // 换了新键名：以前存过的 placeholderMorph（当时默认关）不再算数，大家都从默认开开始
    placeholderFade: parsed.placeholderFade !== false,
    focusSearchOnOpen: parsed.focusSearchOnOpen === true,
    switchToOpenTab: parsed.switchToOpenTab !== false,
    suggest: parseSuggest(parsed.suggest),
  }
}
