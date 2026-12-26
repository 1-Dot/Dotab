// 设置清单里一项的写法（清单在 list.ts）。页面照着清单画，见 components/settings/SettingCard.vue
import type { Ref, VNode } from 'vue'
import type { FormKey } from './form'

// 会变的写成函数，不变的直接写
export type Live<T> = T | (() => T)
export const read = <T extends string | object | undefined>(value: Live<T>): T =>
  typeof value === 'function' ? (value as () => T)() : value

export interface Option {
  value: string
  label: string
}

export interface Slider {
  value: () => number
  set: (value: number) => void
  min: number
  max: number
  step: number
  // 双击回到它
  initial: number
  // 滑块左边的数字
  display: (value: number) => string
}

// 右边的按钮：点了做一件事，或者选一个文件
export type Action = { label: string; when?: () => boolean } & (
  | { run: () => void }
  | { accept: string; pick: (file: File) => void }
)

export interface Setting {
  id: string
  title: Live<string>
  icon?: string
  desc?: Live<string | undefined>
  // 说明后面另起一行的状态
  status?: () => { text: string; error?: boolean } | null
  experimental?: boolean
  // 什么时候有这一项，不写就是一直有
  when?: () => boolean
  // 搜到了但现在没有这一项时：说要先开什么，id 是那一项
  needs?: { text: string; id: string }
  // 搜索时也认的别的叫法，空格隔开
  keywords?: string
  // 改的是表单里哪些字段，撤销时照着认是哪一项
  keys?: FormKey[]

  // 图标的位置换成别的（头像、缩略图），或者空着、和上面一项的标题对齐
  lead?: () => VNode
  indent?: boolean

  // 右边的控件
  toggle?: { on: () => boolean; set: (on: boolean) => void; disabled?: () => boolean }
  select?: { options: Live<Option[]>; value: () => string; pick: (value: string) => void }
  slider?: Slider
  color?: { value: () => string; set: (value: string) => void }
  actions?: Action[]

  // 标题下面整行宽的内容
  body?: { when?: () => boolean; draw: () => VNode }
  // 挂在下面的细项
  children?: Setting[]
  // 细项平时收着，点这一行展开；summary 是收着时右边的字
  expander?: { open: Ref<boolean>; summary: () => string }
}

export interface SettingGroup {
  title?: string
  items: Setting[]
}

export interface SettingPage {
  id: 'me' | 'look' | 'bg' | 'search' | 'data' | 'about'
  label: string
  icon: string
  groups: SettingGroup[]
}

// 所有的项，细项也在里面
export const allSettings = (pages: SettingPage[]): Setting[] =>
  pages.flatMap((page) => page.groups.flatMap((g) => g.items.flatMap((item) => [item, ...(item.children ?? [])])))

// 清单里的一项在哪一栏，细项连着它上面那一项
export const locate = (pages: SettingPage[], id: string): { page: SettingPage; item: Setting; parent?: Setting } | null => {
  for (const page of pages) {
    for (const parent of page.groups.flatMap((group) => group.items)) {
      if (parent.id === id) return { page, item: parent }
      const item = parent.children?.find((child) => child.id === id)
      if (item) return { page, item, parent }
    }
  }
  return null
}

export const isShown = (item: Setting) => item.when?.() ?? true
