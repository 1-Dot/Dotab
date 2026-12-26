// 设置清单：六栏，每栏几组，每组几项，每项一条数据。页面照着这份清单画，加一项、改一句说明都只动这里。
// 顺序就是页面上的顺序；when 写着什么时候才有这一项
import { computed, h, ref } from 'vue'
import AccentPicker from '../components/settings/AccentPicker.vue'
import FavoriteGrid from '../components/settings/FavoriteGrid.vue'
import FluentIcon from '../components/FluentIcon.vue'
import GreetingField from '../components/settings/GreetingField.vue'
import OnlinePreview from '../components/settings/OnlinePreview.vue'
import ThemePicker from '../components/settings/ThemePicker.vue'
import { accentName } from '../data/accents'
import { ENGINES, engineById, type EngineId } from '../data/searchEngines'
import {
  DEFAULT_AVATAR,
  OVERLAY_BLUR_RANGE,
  OVERLAY_STRENGTH_RANGE,
  type OpenAnimation,
  type SuggestSettings,
} from '../model/settings'
import { useToastStore } from '../stores/toast'
import { hasGreetingTokens, renderGreeting } from '../utils/greeting'
import { shrinkAvatar } from '../utils/imageResize'
import { imageUrl, saveImage } from '../utils/imageStore'
import { guessDefaultEngine } from '../utils/suggest/browser'
import { setPicks, usePicks } from '../utils/suggest/picks'
import type { SettingsForm } from './form'
import type { History } from './history'
import type { Option, Setting, SettingPage } from './types'
import { useBackgroundPicker } from './useBackgroundPicker'
import { useBackupFile } from './useBackupFile'
import { useFavoriteList } from './useFavoriteList'
import { useSyncSwitch } from './useSyncSwitch'
import { useUnreadSwitches } from './useUnreadSwitches'

const OPEN_ANIMATIONS: { value: OpenAnimation; label: string }[] = [
  { value: 'off', label: '关' },
  { value: 'fade', label: '放大淡出' },
  { value: 'grow', label: '展开成页面' },
]

const IMAGE = 'image/*'

// 搜到现在用不了的设置时，说要先开什么
const NEEDS = {
  color: { text: '先把背景换成“纯色”', id: 'background' },
  image: { text: '先把背景换成“图片”', id: 'background' },
  online: { text: '先把背景换成必应每日壁纸或 Windows 聚焦', id: 'background' },
  picture: { text: '先把背景换成图片或在线壁纸', id: 'background' },
  overlay: { text: '先打开“柔化背景图”', id: 'overlay' },
  engine: { text: '先打开“搜索引擎联想”', id: 'suggest-engine' },
}

type KeysOf<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T]

// 关于页里的东西：平时不在清单里画，搜到时带过去
const aboutItem = (id: string, title: string, icon: string, keywords: string): Setting => ({
  id,
  title,
  icon,
  keywords,
  when: () => false,
  needs: { text: '在“关于”里', id },
})

export function useSettingsList(
  form: SettingsForm,
  history: History,
  pane: { save: () => Promise<void>; close: () => Promise<void> },
) {
  const toastStore = useToastStore()
  const background = useBackgroundPicker(form)
  const favorites = useFavoriteList(form, history)
  const unread = useUnreadSwitches(history)
  const sync = useSyncSwitch()
  const backup = useBackupFile(pane)
  const picks = usePicks()

  // 联想来源选“跟随”时，括号里写猜到的是哪个
  const detected = ref<EngineId | null>(null)
  void guessDefaultEngine().then((id) => (detected.value = id))
  const suggestSources = computed<Option[]>(() => [
    {
      value: 'auto',
      label: `跟随默认搜索引擎（${detected.value ? engineById(detected.value).name : '还没认出来，先用 Google'}）`,
    },
    ...ENGINES.map((engine) => ({ value: engine.id, label: engine.name + (engine.suggest ? '' : '（用 Google 的联想）') })),
  ])

  const onOff = (key: KeysOf<SettingsForm, boolean>): Pick<Setting, 'keys' | 'toggle'> => ({
    keys: [key],
    toggle: { on: () => form[key], set: (on) => (form[key] = on) },
  })
  const suggestOnOff = (key: KeysOf<SuggestSettings, boolean>): Pick<Setting, 'keys' | 'toggle'> => ({
    keys: [`suggest.${key}`],
    toggle: { on: () => form.suggest[key], set: (on) => (form.suggest[key] = on) },
  })

  const isOnline = () => form.bgType === 'online'
  const isPicture = () => form.bgType === 'image' || form.bgType === 'online'

  const colorItem = (key: 'bgLight' | 'bgDark', title: string): Setting => ({
    id: key,
    title,
    indent: true,
    when: () => form.bgType === 'color',
    needs: NEEDS.color,
    keys: [key],
    color: { value: () => form[key], set: (value) => (form[key] = value) },
  })

  const imageItem = (id: string, title: string, target: 'light' | 'dark' | 'both'): Setting => {
    const value = () => (target === 'dark' ? form.bgImageDark : form.bgImageLight)
    return {
      id,
      title,
      desc: () => (value() ? undefined : '还没选，先用默认背景'),
      when: () => form.bgType === 'image' && form.bgImageSeparate === (target !== 'both'),
      keys: [...(target === 'dark' ? [] : ['bgImageLight' as const]), ...(target === 'light' ? [] : ['bgImageDark' as const])],
      lead: () =>
        value()
          ? h('img', { src: imageUrl(value()), alt: '', class: 'row-thumb', draggable: 'false' })
          : h('span', { class: 'row-thumb is-empty' }, h(FluentIcon, { name: 'image', size: 16 })),
      actions: [{ label: '选择图片', accept: IMAGE, pick: (file) => background.upload(file, target) }],
    }
  }

  const pages: SettingPage[] = [
    {
      id: 'me',
      label: '个人',
      icon: 'person',
      groups: [
        {
          items: [
            {
              id: 'avatar',
              title: '头像',
              keywords: '照片 avatar',
              keys: ['avatarUrl'],
              lead: () => h('img', { src: imageUrl(form.avatarUrl), alt: '', class: 'row-avatar', draggable: 'false' }),
              actions: [
                {
                  label: '重置',
                  when: () => form.avatarUrl !== DEFAULT_AVATAR,
                  run: () => (form.avatarUrl = DEFAULT_AVATAR),
                },
                {
                  label: '更换头像',
                  accept: IMAGE,
                  // 存之前缩到头像用得上的大小
                  pick: (file) =>
                    void shrinkAvatar(file).then(saveImage).then((url) => (form.avatarUrl = url)).catch(() => undefined),
                },
              ],
            },
            {
              id: 'greeting',
              title: '欢迎消息',
              keywords: '问候语 名字 greeting',
              keys: ['greeting'],
              icon: 'chat',
              desc: () =>
                hasGreetingTokens(form.greeting) ? '现在显示：' + renderGreeting(form.greeting.trim()) : undefined,
              body: {
                draw: () => h(GreetingField, { modelValue: form.greeting, 'onUpdate:modelValue': (v) => (form.greeting = v) }),
              },
            },
          ],
        },
      ],
    },
    {
      id: 'look',
      label: '外观',
      icon: 'color',
      groups: [
        {
          title: '颜色',
          items: [
            {
              id: 'theme',
              title: '主题',
              keywords: '深浅色 浅色 深色 夜间 暗色 跟随系统 theme dark light',
              keys: ['themeMode'],
              icon: 'dark_theme',
              body: {
                draw: () => h(ThemePicker, { modelValue: form.themeMode, 'onUpdate:modelValue': (v) => (form.themeMode = v) }),
              },
            },
            {
              id: 'accent',
              title: '强调色',
              keywords: '主题色 颜色 冰蓝 石墨 樱 跟随背景 accent color',
              keys: ['accent'],
              icon: 'color',
              desc: () => accentName(form.accent),
              body: {
                draw: () =>
                  h(AccentPicker, {
                    modelValue: form.accent,
                    themeMode: form.themeMode,
                    'onUpdate:modelValue': (v) => (form.accent = v),
                  }),
              },
            },
          ],
        },
        {
          title: '动画',
          items: [
            { id: 'entrance', title: '入场动画', icon: 'sparkle', keywords: '动效 animation', ...onOff('entranceAnimation') },
            {
              id: 'open-animation',
              title: '打开动画',
              keywords: '动效 转场 animation',
              keys: ['openAnimation'],
              icon: 'window_arrow_up',
              experimental: true,
              desc: () =>
                form.openAnimation === 'off'
                  ? undefined
                  : '页面从点的地方展开，后退时收回到这个网站的图标。图标、子页面、推荐、稍后读都一样；直接回车搜索、在别处打开或切到已开着的标签页时不播。',
              select: {
                options: OPEN_ANIMATIONS,
                value: () => form.openAnimation,
                pick: (value) => (form.openAnimation = value as OpenAnimation),
              },
            },
            {
              id: 'placeholder',
              title: '占位文字淡出成光标',
              keywords: '动效 提示文字 placeholder',
              icon: 'text_field',
              experimental: true,
              desc: '点进搜索框时，占位文字从句末往开头一字一字淡掉，淡到开头时光标亮起。',
              ...onOff('placeholderFade'),
            },
          ],
        },
        {
          title: '快捷方式',
          items: [
            {
              id: 'switch-to-open',
              title: '已经开着时切过去',
              keywords: '标签页 切换 重复打开 alt',
              icon: 'tab_desktop_arrow_clockwise',
              desc: '快捷方式看网站，子页面和稍后读要正好是那一页。开着的网站图标下面有一道短横，开着几页就分成几段，右键能看到是哪几页。按住 Alt 点击仍在当前页打开。',
              ...onOff('switchToOpenTab'),
            },
            {
              id: 'unread',
              title: '快捷方式上显示未读数',
              keywords: '通知 消息 角标 徽标 badge bilibili',
              icon: 'alert_badge',
              desc: '用你在 Chrome 里已经登录的账号查，不用另外登录。',
              expander: { open: unread.open, summary: () => unread.summary.value },
              children: unread.switches.map((item) => ({
                id: `unread-${item.id}`,
                title: item.label,
                desc: item.note,
                toggle: { on: () => item.on.value, set: item.set },
              })),
            },
          ],
        },
      ],
    },
    {
      id: 'bg',
      label: '背景',
      icon: 'image_multiple',
      groups: [
        {
          items: [
            {
              id: 'background',
              title: '背景',
              keywords: '壁纸 图片 纯色 bing spotlight wallpaper background',
              keys: ['bgType', 'bgOnline'],
              icon: 'image',
              desc: () => background.note.value,
              select: {
                options: background.choices,
                value: () => background.choice.value,
                pick: (value) => (background.choice.value = value as typeof background.choice.value),
              },
              body: {
                when: isOnline,
                draw: () =>
                  h(OnlinePreview, {
                    source: form.bgOnline,
                    favoritesOnly: form.wallpaperFavoritesOnly,
                    onFavorite: favorites.toggleShown,
                  }),
              },
            },
            colorItem('bgLight', '浅色背景'),
            colorItem('bgDark', '深色背景'),
            {
              id: 'image-separate',
              title: '分别设置浅色和深色背景图',
              keywords: '壁纸 深色 浅色',
              indent: true,
              when: () => form.bgType === 'image',
              needs: NEEDS.image,
              ...onOff('bgImageSeparate'),
            },
            imageItem('image', '背景图', 'both'),
            imageItem('image-light', '浅色背景图', 'light'),
            imageItem('image-dark', '深色背景图', 'dark'),
          ],
        },
        {
          title: '地点与收藏',
          items: [
            {
              id: 'credit',
              title: '右下角显示地点和出处',
              keywords: '摄影师 版权 在线壁纸',
              icon: 'location',
              desc: '鼠标移上去能看到标题和摄影师，点心形收藏，还能往回翻最近的 10 张。',
              when: isOnline,
              needs: NEEDS.online,
              ...onOff('wallpaperCredit'),
            },
            {
              id: 'favorites-only',
              title: '只在收藏里轮换',
              keywords: '收藏 在线壁纸',
              icon: 'heart',
              desc: () => favorites.desc.value,
              when: isOnline,
              needs: NEEDS.online,
              ...onOff('wallpaperFavoritesOnly'),
              body: {
                when: () => favorites.favorites.value.length > 0,
                draw: () =>
                  h(FavoriteGrid, {
                    items: favorites.favorites.value,
                    thumbs: favorites.thumbs,
                    broken: favorites.broken,
                    onBroken: (id) => favorites.broken.add(id),
                    onRemove: favorites.remove,
                  }),
              },
            },
          ],
        },
        {
          title: '效果',
          items: [
            {
              id: 'overlay',
              title: '柔化背景图',
              keywords: '模糊 遮罩 蒙层 提亮 blur overlay',
              icon: 'blur',
              desc: '图上盖一层上浓下淡的底色，从上往下由糊到清，画面 72% 高以下完全清楚。在页面空白处按住可以看原图。',
              when: isPicture,
              needs: NEEDS.picture,
              ...onOff('backgroundOverlay'),
              children: [
                {
                  id: 'overlay-adaptive',
                  title: '按图片明暗自动调整浓淡',
                  keywords: '壁纸 亮度',
                  desc: () =>
                    form.overlayAdaptive
                      ? '亮的图少提一点，暗的或花的图多提一点，字不够清楚时再加浓。'
                      : '按原设计稿的浓淡，上面 85%，下面 50%。',
                  when: () => form.backgroundOverlay,
                  needs: NEEDS.overlay,
                  ...onOff('overlayAdaptive'),
                },
                {
                  id: 'overlay-strength',
                  title: '底色浓度',
                  keywords: '遮罩 不透明度 提亮',
                  keys: ['overlayStrength'],
                  when: () => form.backgroundOverlay,
                  needs: NEEDS.overlay,
                  slider: {
                    value: () => form.overlayStrength,
                    set: (value) => (form.overlayStrength = value),
                    min: OVERLAY_STRENGTH_RANGE[0],
                    max: OVERLAY_STRENGTH_RANGE[1],
                    step: 5,
                    initial: 100,
                    display: (value) => `${value}%`,
                  },
                },
                {
                  id: 'overlay-blur',
                  title: '模糊',
                  keywords: '柔化 blur',
                  keys: ['overlayBlur'],
                  desc: '最上面的模糊，和 Figma 的数值一致，原稿是 64。双击滑块恢复默认。',
                  when: () => form.backgroundOverlay,
                  needs: NEEDS.overlay,
                  slider: {
                    value: () => form.overlayBlur,
                    set: (value) => (form.overlayBlur = value),
                    min: OVERLAY_BLUR_RANGE[0],
                    max: OVERLAY_BLUR_RANGE[1],
                    step: 1,
                    initial: 64,
                    display: String,
                  },
                },
              ],
            },
            {
              id: 'wallpaper-entrance',
              title: '壁纸入场动画',
              keywords: '动效 animation wallpaper',
              icon: 'image_sparkle',
              desc: '壁纸从稍大一点缩回原位，同时由糊变清。关掉入场动画时也不播。',
              when: isPicture,
              needs: NEEDS.picture,
              ...onOff('wallpaperEntrance'),
            },
          ],
        },
      ],
    },
    {
      id: 'search',
      label: '搜索',
      icon: 'search',
      groups: [
        {
          title: '搜索框',
          items: [
            {
              id: 'focus-search',
              title: '新标签页打开时光标进搜索框',
              keywords: '焦点 地址栏 自动聚焦 focus',
              icon: 'cursor',
              experimental: true,
              desc: () =>
                form.focusSearchOnOpen ? '会换一次标签页，地址栏显示扩展地址。下次打开新标签页时生效。' : undefined,
              ...onOff('focusSearchOnOpen'),
            },
          ],
        },
        {
          title: '搜索框下面的推荐',
          items: [
            {
              id: 'suggest-engine',
              title: '搜索引擎联想',
              keywords: '建议 候选 suggest',
              icon: 'search_sparkle',
              ...suggestOnOff('engine'),
              children: [
                {
                  id: 'suggest-source',
                  title: '联想来源',
                  keywords: '建议 候选 google bing',
                  keys: ['suggest.source'],
                  when: () => form.suggest.engine,
                  needs: NEEDS.engine,
                  select: {
                    options: () => suggestSources.value,
                    value: () => form.suggest.source,
                    pick: (value) => (form.suggest.source = value as SuggestSettings['source']),
                  },
                },
              ],
            },
            { id: 'suggest-tabs', title: '已打开的标签页', icon: 'tab_desktop_multiple', keywords: '推荐 tabs', ...suggestOnOff('tabs') },
            {
              id: 'suggest-devices',
              title: '其他设备上的标签页',
              keywords: '推荐 手机 同步',
              icon: 'phone_laptop',
              desc: '要在 Chrome 里登录并开启同步',
              ...suggestOnOff('devices'),
            },
            { id: 'suggest-bookmarks', title: '收藏夹', icon: 'bookmark', keywords: '推荐 书签 bookmarks', ...suggestOnOff('bookmarks') },
            { id: 'suggest-history', title: '浏览过的网页', icon: 'history', keywords: '推荐 历史记录 history', ...suggestOnOff('history') },
            { id: 'suggest-autofill', title: '自动补全常去的网址', icon: 'textbox', keywords: '推荐 补全 域名 autofill', ...suggestOnOff('autofill') },
            {
              id: 'suggest-picks',
              title: '记住我选过的网页',
              keywords: '推荐 学习 习惯',
              icon: 'brain',
              desc: '同样的开头，下次排第一',
              ...suggestOnOff('learnPicks'),
              children: [
                {
                  id: 'picks-clear',
                  title: () => `已经记住 ${picks.value.length} 条`,
                  when: () => form.suggest.learnPicks && picks.value.length > 0,
                  actions: [
                    {
                      label: '清除',
                      run: () => {
                        const kept = picks.value
                        const clear = () => setPicks([])
                        clear()
                        history.record({ id: 'suggest-picks', label: '清除记住的选择', undo: () => setPicks(kept), redo: clear })
                        toastStore.show('已清除记住的选择')
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          title: '打开链接',
          items: [
            {
              id: 'strip-tracking',
              title: '去掉链接里的跟踪参数',
              keywords: '隐私 utm 追踪 tracking',
              icon: 'link_dismiss',
              desc: 'utm_、fbclid 这类',
              ...suggestOnOff('stripTracking'),
            },
          ],
        },
      ],
    },
    {
      id: 'data',
      label: '数据',
      icon: 'library',
      groups: [
        {
          title: '备份',
          items: [
            {
              id: 'export',
              title: '导出备份',
              keywords: '保存 backup export',
              icon: 'arrow_download',
              desc: '快捷方式和设置存成一个文件',
              actions: [{ label: '导出', run: backup.exportFile }],
            },
            {
              id: 'import',
              title: '从文件导入',
              keywords: '备份 恢复 还原 import',
              icon: 'arrow_upload',
              actions: [{ label: '选择文件', accept: 'application/json,.json', pick: backup.importFile }],
            },
          ],
        },
        {
          title: '同步',
          items: [
            {
              id: 'sync',
              title: '在电脑之间同步',
              keywords: '云端 多设备 账号 google sync',
              icon: 'arrow_sync',
              desc: '快捷方式和设置会同步到登录同一 Google 账号、开着 Chrome 同步的电脑。上传的头像、背景图和图标只留在这台电脑上。',
              status: () => sync.status.value,
              toggle: { on: () => sync.on.value, set: sync.set, disabled: () => sync.disabled.value },
            },
          ],
        },
      ],
    },
    // 关于页不是一项项的设置，整页是 AboutSection；这里写着的只给搜索用
    {
      id: 'about',
      label: '关于',
      icon: 'info',
      groups: [
        {
          items: [
            aboutItem('changelog', '更新记录', 'history', '版本 更新日志 version changelog'),
            aboutItem('source', '源代码', 'link', '仓库 github source'),
            aboutItem('controls', '控件样张', 'textbox', '组件 设计 controls'),
          ],
        },
      ],
    },
  ]

  // 打开设置时：未读数的开关和权限可能在别的标签页改过
  return { pages, refresh: unread.load, unfinished: (id: string) => id === 'background' && background.asking.value }
}
