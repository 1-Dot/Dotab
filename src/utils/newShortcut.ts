// 添加快捷方式的三条路（添加对话框、拖进页面、工具栏和右键菜单的“添加到 Micatab”）共用的规则：
// 网址怎么认、什么算已经有了、默认叫什么名字。这里不引入 Vue 和 store，后台脚本也能用。
import { nameFromUrl } from './shortcutName'
import { resolveInput } from './url'

// 比较两个网址是不是同一个快捷方式：主机名不分大小写，结尾的 / 和 # 后面的部分不算
export const shortcutUrlKey = (url: string): string => {
  try {
    const u = new URL(url)
    u.hash = ''
    return u.href.replace(/\/$/, '')
  } catch {
    return url.trim().replace(/\/$/, '')
  }
}

export function findSameUrl<T extends { url: string }>(list: readonly T[], url: string, exceptId?: string): T | null {
  const key = shortcutUrlKey(url)
  return list.find((item) => (item as { id?: string }).id !== exceptId && typeof item?.url === 'string' && shortcutUrlKey(item.url) === key) ?? null
}

// 默认名字：认识的网站用更正表里的名字，否则用主机名
export const defaultShortcutName = (url: string): string => {
  const name = nameFromUrl(url)
  if (name) return name
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

// 只收网页链接（http/https）
export const isPageUrl = (url: string | undefined): url is string => !!url && /^https?:\/\//i.test(url)

// 添加对话框里打的网址：github.com 补成 https://github.com；
// 已经带协议的（mailto:、chrome:// 等）原样保留；认不出来是 null
export function shortcutUrlFromInput(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  const resolved = resolveInput(text)
  if (resolved.kind === 'url') return resolved.url
  if (/^[a-z][a-z0-9+.-]*:\S/i.test(text) && !/^javascript:/i.test(text)) {
    try {
      return new URL(text).href
    } catch {
      return null
    }
  }
  return null
}
