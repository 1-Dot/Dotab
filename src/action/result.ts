// 往 Micatab 里放东西以后，工具栏图标上那个短暂的角标和提示文字写什么
import type { AddCount } from './tabMenu'

export type Result = 'added' | 'exists' | 'invalid' | 'failed'
export type Target = 'shortcut' | 'readLater'
export interface Badge {
  text: string
  color: string
  title: string
}

const GREEN = '#0f7b0f'
const GRAY = '#6b6b6b'
const AMBER = '#9d5d00'
const RED = '#c42b1c'

export const resultBadge = (result: Result, target: Target): Badge =>
  ({
    added: { text: '✓', color: GREEN, title: target === 'readLater' ? '已放进 Micatab 稍后读' : '已添加到 Micatab' },
    exists: { text: '✓', color: GRAY, title: target === 'readLater' ? '稍后读里已经有这个网页了' : 'Micatab 里已经有这个网页了' },
    invalid: { text: '!', color: AMBER, title: '这个页面不能添加到 Micatab' },
    failed: { text: '!', color: RED, title: '没能添加，存储空间可能不够' },
  })[result]

// 一次放了几个：角标写放进去几个，提示文字里说清楚没放的是为什么
export const countBadge = (count: AddCount, target: Target): Badge => {
  const { added, exists, invalid, failed, full = 0 } = count
  if (added + exists + invalid + failed + full <= 1) {
    return resultBadge(added ? 'added' : exists ? 'exists' : failed ? 'failed' : 'invalid', target)
  }
  if (failed) return resultBadge('failed', target)
  if (!added && !exists) return { ...resultBadge('invalid', target), title: '这些页面都不能添加到 Micatab' }
  const rest = [
    exists && `${exists} 个本来就有`,
    full && `${full} 个放不下`,
    invalid && `${invalid} 个不是网页`,
  ].filter(Boolean)
  if (!added) return { ...resultBadge('exists', target), title: `没有新的：${rest.join('，')}` }
  const done = target === 'readLater' ? `已放进 Micatab 稍后读 ${added} 个` : `已添加到 Micatab ${added} 个`
  return { text: String(added), color: GREEN, title: [done, ...rest].join('，') }
}
