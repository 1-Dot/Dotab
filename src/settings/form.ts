// 设置面板里的表单：每个控件绑一个字段。这里只管表单和存着的设置怎么互相换算，不依赖 Vue。
// 和存着的设置不一样的只有背景：表单里纯色、图片各记各的，换走再换回来不用重选
import {
  DEFAULT_AVATAR,
  defaultSuggest,
  type OpenAnimation,
  type SettingsState,
  type SuggestSettings,
  type ThemeMode,
} from '../model/settings'

export type OnlineSource = 'bing' | 'spotlight'

export interface SettingsForm {
  greeting: string
  avatarUrl: string
  themeMode: ThemeMode
  accent: string
  entranceAnimation: boolean
  openAnimation: OpenAnimation
  placeholderFade: boolean
  focusSearchOnOpen: boolean
  switchToOpenTab: boolean
  backgroundOverlay: boolean
  overlayAdaptive: boolean
  overlayStrength: number
  overlayBlur: number
  wallpaperEntrance: boolean
  wallpaperCredit: boolean
  wallpaperFavoritesOnly: boolean
  suggest: SuggestSettings
  bgType: 'default' | 'color' | 'image' | 'online'
  bgOnline: OnlineSource
  bgLight: string
  bgDark: string
  bgImageLight: string
  bgImageDark: string
  bgImageSeparate: boolean
}

// 名字和含义都跟存着的一样，直接抄过来抄过去的字段
const SAME = [
  'avatarUrl',
  'themeMode',
  'accent',
  'entranceAnimation',
  'openAnimation',
  'placeholderFade',
  'focusSearchOnOpen',
  'switchToOpenTab',
  'backgroundOverlay',
  'overlayAdaptive',
  'overlayStrength',
  'overlayBlur',
  'wallpaperEntrance',
  'wallpaperCredit',
  'wallpaperFavoritesOnly',
] as const satisfies readonly (keyof SettingsForm & keyof SettingsState)[]

type Same = Pick<SettingsState, (typeof SAME)[number]>
const same = (from: Same): Same => Object.fromEntries(SAME.map((key) => [key, from[key]])) as unknown as Same

const DEFAULT_LIGHT_COLOR = '#f9fafb'
const DEFAULT_DARK_COLOR = '#202124'
const isColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value)

export const emptyForm = (): SettingsForm => ({
  greeting: '',
  avatarUrl: DEFAULT_AVATAR,
  themeMode: 'system',
  accent: 'default',
  entranceAnimation: true,
  openAnimation: 'off',
  placeholderFade: true,
  focusSearchOnOpen: false,
  switchToOpenTab: true,
  backgroundOverlay: true,
  overlayAdaptive: true,
  overlayStrength: 100,
  overlayBlur: 64,
  wallpaperEntrance: true,
  wallpaperCredit: true,
  wallpaperFavoritesOnly: false,
  suggest: defaultSuggest(),
  bgType: 'default',
  bgOnline: 'bing',
  bgLight: DEFAULT_LIGHT_COLOR,
  bgDark: DEFAULT_DARK_COLOR,
  bgImageLight: '',
  bgImageDark: '',
  bgImageSeparate: false,
})

export const formOf = (state: SettingsState): SettingsForm => {
  const { backgroundLight: light, backgroundDark: dark } = state
  const stored = light.type !== 'default' ? light.type : dark.type
  const bgType = stored === 'bing' || stored === 'spotlight' ? 'online' : stored
  const color = (value: string, fallback: string) => (bgType === 'color' && isColor(value) ? value : fallback)
  return {
    ...same(state),
    greeting: state.greetingMessage,
    suggest: { ...state.suggest },
    bgType,
    bgOnline: stored === 'spotlight' ? 'spotlight' : 'bing',
    bgLight: color(light.value, DEFAULT_LIGHT_COLOR),
    bgDark: color(dark.value, DEFAULT_DARK_COLOR),
    bgImageLight: bgType === 'image' ? light.value : '',
    bgImageDark: bgType === 'image' ? dark.value : '',
    bgImageSeparate: bgType === 'image' && light.value !== dark.value,
  }
}

const backgroundsOf = (form: SettingsForm): Pick<SettingsState, 'backgroundLight' | 'backgroundDark'> => {
  switch (form.bgType) {
    case 'color':
      return {
        backgroundLight: { type: 'color', value: form.bgLight },
        backgroundDark: { type: 'color', value: form.bgDark },
      }
    case 'image': {
      // 还没选图片的一边保持默认
      const image = (value: string) => (value ? { type: 'image' as const, value } : { type: 'default' as const, value: '' })
      return {
        backgroundLight: image(form.bgImageLight),
        backgroundDark: image(form.bgImageSeparate ? form.bgImageDark : form.bgImageLight),
      }
    }
    case 'online':
      return {
        backgroundLight: { type: form.bgOnline, value: '' },
        backgroundDark: { type: form.bgOnline, value: '' },
      }
    default:
      return { backgroundLight: { type: 'default', value: '' }, backgroundDark: { type: 'default', value: '' } }
  }
}

export const patchOf = (form: SettingsForm): Partial<SettingsState> => {
  const greeting = form.greeting.trim()
  return {
    // 输入框清空的时候先不动问候语，关掉时再换成默认的
    ...(greeting ? { greetingMessage: greeting } : {}),
    ...same(form),
    suggest: { ...form.suggest },
    ...backgroundsOf(form),
  }
}

// 摊平成一层，一个个字段比哪里改了
export type FlatForm = Omit<SettingsForm, 'suggest'> & { [K in keyof SuggestSettings as `suggest.${K}`]: SuggestSettings[K] }
export type FormKey = keyof FlatForm

const SUGGEST = 'suggest.'

export const flatten = ({ suggest, ...rest }: SettingsForm): FlatForm => ({
  ...rest,
  ...(Object.fromEntries(Object.entries(suggest).map(([key, value]) => [SUGGEST + key, value])) as Omit<
    FlatForm,
    keyof typeof rest
  >),
})

export const setField = (form: SettingsForm, key: FormKey, value: unknown) => {
  if (key.startsWith(SUGGEST)) Object.assign(form.suggest, { [key.slice(SUGGEST.length)]: value })
  else Object.assign(form, { [key]: value })
}
