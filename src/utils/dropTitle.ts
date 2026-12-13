// 从拖进来的 text/html 里找链接文字当标题。
// 从别的网页拖链接、从地址栏拖网址时，浏览器会附上一段 <a href="...">文字</a>

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })

const clean = (html: string) =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()

export function titleFromDropHtml(html: string, url: string): string {
  if (!html) return ''
  const anchors = html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)
  let fallback = ''
  for (const [, attrs, inner] of anchors) {
    const text = clean(inner)
    if (!text) continue
    const href = /href\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1]
    if (href && decode(href) === url) return /^https?:\/\//i.test(text) ? '' : text.slice(0, 200)
    if (!fallback) fallback = text
  }
  // 文字就是网址本身时不算标题
  if (fallback && fallback !== url && !/^https?:\/\//i.test(fallback)) return fallback.slice(0, 200)
  return ''
}
