// 从一段文字里找出网址：粘贴“看看这个 https://… 很好笑”时，回车直接打开链接。

const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s<>"'，。！？、；：（）【】《》「」『』“”‘’]+/i
const TRAILING = /[.,;:!?'"）)\]}>]+$/

export function findLinkInText(text: string): string | null {
  const m = URL_IN_TEXT.exec(text)
  if (!m) return null
  let raw = m[0]
  // 去掉句末标点，但保留成对括号里的（像维基百科的 Foo_(bar)）
  while (TRAILING.test(raw)) {
    const last = raw[raw.length - 1]
    if (last === ')' && (raw.match(/\(/g)?.length ?? 0) >= (raw.match(/\)/g)?.length ?? 0)) break
    raw = raw.slice(0, -1)
  }
  const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    const url = new URL(href)
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null
    return url.href
  } catch {
    return null
  }
}

// 提示里显示的短写法：域名加一点路径
export function shortLink(href: string, max = 36): string {
  try {
    const url = new URL(href)
    const text = url.hostname.replace(/^www\./, '') + (url.pathname === '/' ? '' : url.pathname)
    return text.length > max ? text.slice(0, max - 1) + '…' : text
  } catch {
    return href
  }
}

// 整段剪贴板就是一个网址才算，夹在一段文字里的不算
export function clipboardLink(text: string): string | null {
  const value = text.trim()
  if (!value || value.length > 2048 || /\s/.test(value)) return null
  const candidate = /^www\./i.test(value) ? `https://${value}` : value
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null
  return url.href
}
