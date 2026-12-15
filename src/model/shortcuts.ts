// 快捷方式的数据格式和整理规则。不依赖 Vue 和 Pinia，后台脚本（同步）也用它。
import { parseSubLinks, type SubLink } from '../data/subLinks'

export interface Shortcut {
  id: string
  name: string
  url: string
  customFavicon?: string // 在线URL或本地上传的DataURL
  faviconFile?: File // 暂存本地上传的文件
  subLinks?: SubLink[] // 右键菜单里的子页面；没有这个字段时用预设，空数组表示不要
}

// 只保留结构完整的快捷方式，损坏的数据当作空列表
export const parseShortcuts = (raw: unknown): Shortcut[] => {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (item): item is Shortcut =>
        !!item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.url === 'string',
    )
    .map((item) => {
      const subLinks = parseSubLinks(item.subLinks)
      const { subLinks: _raw, ...rest } = item
      return subLinks ? { ...rest, subLinks } : rest
    })
}
