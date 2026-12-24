// 238 工具栏图标认得这页、239 子页面从历史推荐 共用的规则：
// 一个网页算不算某个快捷方式的网站、它是不是已经是子页面了、加成子页面时叫什么名字。
// 不依赖 Vue 和 Pinia，后台脚本、工具栏弹出框、子页面对话框都用它。
import { subLinkName, subLinksOf, type SubLink } from '../data/subLinks'
import { shortcutUrlKey } from '../utils/newShortcut'
import { nameFromUrl } from '../utils/shortcutName'

interface ShortcutLike {
  id: string
  name: string
  url: string
  subLinks?: SubLink[]
}

const parse = (url: string): URL | null => {
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null
  } catch {
    return null
  }
}

// 主机名，不分大小写、不计 www.
export const siteHost = (hostname: string): string => hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '')

// 两段式的二级后缀（example.com.cn、example.co.jp）
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'ac', 'or', 'ne', 'gov', 'edu'])
// 每个人一个子域名的托管平台：alice.github.io 和 bob.github.io 不是同一个网站
const SHARED_HOSTS = new Set([
  'github.io',
  'gitlab.io',
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'workers.dev',
  'web.app',
  'firebaseapp.com',
  'blogspot.com',
  'herokuapp.com',
  'glitch.me',
  'neocities.org',
])

// 网站的主域名：space.bilibili.com → bilibili.com，news.bbc.co.uk → bbc.co.uk。
// 托管平台上的子域名本身就是一个网站；IP 地址和 localhost 原样返回
export function siteDomain(hostname: string): string {
  const host = siteHost(hostname)
  if (/^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.')) return host
  const labels = host.split('.')
  let take = 2
  if (labels.length >= 3 && labels[labels.length - 1].length === 2 && SECOND_LEVEL.has(labels[labels.length - 2])) take = 3
  const base = labels.slice(-take).join('.')
  if (SHARED_HOSTS.has(base) && labels.length > take) return labels.slice(-take - 1).join('.')
  return base
}

const cleanPath = (u: URL) => u.pathname.replace(/\/+$/, '')

// 一个网页和快捷方式的关系有多近，0 是不相干：
// 3 在快捷方式的路径下面（快捷方式是首页时，这个网站的任何页面都算）
// 2 同一个主机，只是不在它的路径下面（快捷方式是 github.com/1-Dot/Dotab，网页是 github.com/notifications）
// 1 同一个网站的别的子域名（快捷方式是 www.bilibili.com，网页是 space.bilibili.com）
export function siteMatchLevel(shortcutUrl: string, pageUrl: string): number {
  const s = parse(shortcutUrl)
  const p = parse(pageUrl)
  if (!s || !p) return 0
  if (siteHost(s.hostname) === siteHost(p.hostname)) {
    const path = cleanPath(s)
    const pagePath = cleanPath(p)
    return !path || pagePath === path || pagePath.startsWith(path + '/') ? 3 : 2
  }
  // 子域名：只在快捷方式指向网站主域名（或 www）时才算，docs.google.com 的快捷方式不收 mail.google.com
  const domain = siteDomain(s.hostname)
  if (siteHost(s.hostname) !== domain) return 0
  return siteDomain(p.hostname) === domain ? 1 : 0
}

// 这个网页属于 Micatab 里的哪个快捷方式：只要最贴近的那一档，同一档里路径长的（更具体的）在前，最多 3 个
export function findSiteShortcuts<T extends ShortcutLike>(shortcuts: readonly T[], pageUrl: string, max = 3): T[] {
  let best = 0
  const scored: { shortcut: T; level: number; length: number; index: number }[] = []
  shortcuts.forEach((shortcut, index) => {
    const level = siteMatchLevel(shortcut.url, pageUrl)
    if (!level) return
    best = Math.max(best, level)
    const u = parse(shortcut.url)
    scored.push({ shortcut, level, length: u ? cleanPath(u).length : 0, index })
  })
  return scored
    .filter((item) => item.level === best)
    .sort((a, b) => b.length - a.length || a.index - b.index)
    .slice(0, max)
    .map((item) => item.shortcut)
}

// 这页和快捷方式本身、它已有的子页面是不是同一页（结尾的 / 和 # 后面不算）
export type PageRelation = 'self' | 'subLink' | 'none'

export function pageRelation(shortcut: ShortcutLike, pageUrl: string): PageRelation {
  const key = shortcutUrlKey(pageUrl)
  if (shortcutUrlKey(shortcut.url) === key) return 'self'
  return subLinksOf(shortcut).some((link) => shortcutUrlKey(link.url) === key) ? 'subLink' : 'none'
}

// 254 拖到图标上能不能收成它的子页面：得是同一个网站的页面（子域名也算），而且不是同一个网址。
// 反过来装不进去：GitHub 首页拖到某个仓库上不算，仓库拖到 GitHub 上才算
export function canTakeIn(target: ShortcutLike, page: { id?: string; url: string }): boolean {
  if (target.id === page.id || shortcutUrlKey(target.url) === shortcutUrlKey(page.url)) return false
  const level = siteMatchLevel(target.url, page.url)
  return level === 3 || (level > 0 && siteMatchLevel(page.url, target.url) !== 3)
}

// 加一个子页面后的完整列表（没改过的快捷方式从预设开始加，预设的几项不会丢）
export const withSubLink = (shortcut: ShortcutLike, link: SubLink): SubLink[] => [
  ...subLinksOf(shortcut).map((l) => ({ ...l })),
  link,
]

// 标题里常见的分隔：「标题 - 网站名」「标题 | 网站名」「标题_哔哩哔哩_bilibili」
const SEPARATORS = /\s+[-|·–—•»/]\s+|\s*[|｜]\s*|_/
const MAX_NAME = 16

// 子页面的名字：按网页标题来，去掉标题里网站自己的名字（快捷方式名、域名）；
// 标题太长或没有标题时，按网址猜（github.com/notifications → Notifications）
export function pageLinkName(url: string, title: string, siteNames: readonly string[] = []): string {
  const u = parse(url)
  const brands = [...siteNames, ...(u ? [siteHost(u.hostname), siteDomain(u.hostname).split('.')[0]] : [])]
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean)
  const isBrand = (part: string) => {
    const text = part.trim().toLowerCase()
    if (!text) return true
    // 很短的品牌名（x.com 的 x）只认完全相同，免得把带 x 的标题都当成网站名
    return brands.some(
      (brand) => text === brand || (brand.length >= 3 && text.includes(brand)) || (text.length >= 3 && brand.includes(text)),
    )
  }
  // 前面的「(3) 」这种未读数不要
  const clean = title.replace(/^\s*[([]\d+\+?[)\]]\s*/, '').replace(/\s+/g, ' ').trim()
  const parts = clean.split(SEPARATORS).map((part) => part.trim()).filter(Boolean)
  let name = parts.find((part) => !isBrand(part)) ?? ''
  // 「动态首页-哔哩哔哩」：连字符两边没空格，后面一截是网站名或纯中文的站名时去掉（1-Dot/Dotab 这种不动）
  const tail = /^(.+?)\s*[-–—]\s*([^-–—]+)$/.exec(name)
  if (tail && (isBrand(tail[2]) || /^[\p{Script=Han}]+$/u.test(tail[2]))) name = tail[1].trim()
  // 「1-Dot/Dotab: A minimalist new tab page」取冒号前面
  if ([...name].length > MAX_NAME) {
    const head = name.split(/\s*[:：]\s+|：/)[0].trim()
    if (head && head !== name && !isBrand(head)) name = head
  }
  if (name && [...name].length <= MAX_NAME) return name
  // 标题太长：网址最后一段看得懂（英文单词）就用它，否则把标题截短
  const fromUrl = subLinkName(url)
  if (/^[\p{L} ]{1,20}$/u.test(fromUrl) && !/\d/.test(fromUrl)) return fromUrl
  return name ? [...name].slice(0, MAX_NAME - 1).join('') + '…' : fromUrl
}

// 250 右键菜单里一个标签页显示的名字：网页标题，去掉前面的未读数和首尾的网站名
// （「(3) 视频标题 - YouTube」→「视频标题」）。只认完全相同的网站名，标题里提到网站的不动。
// 还没有标题（正在打开）时显示网址
const LOCAL_NAMES: Record<string, string> = { 'bilibili.com': '哔哩哔哩' }

export function tabLabel(url: string, title: string, siteNames: readonly string[] = []): string {
  const u = parse(url)
  const domain = u ? siteDomain(u.hostname) : ''
  const names = new Set(
    [...siteNames, ...(u ? [siteHost(u.hostname), domain, domain.split('.')[0], nameFromUrl(url), nameFromUrl(`https://${domain}`), LOCAL_NAMES[domain]] : [])]
      .map((name) => (name ?? '').trim().toLowerCase())
      .filter(Boolean),
  )
  const isSite = (part: string) => names.has(part.trim().toLowerCase())
  let text = title.replace(/^\s*[([]\d+\+?[)\]]\s*/, '').replace(/\s+/g, ' ').trim()
  for (;;) {
    // 连字符和斜杠两边要有空格才算分隔（1-Dot/Dotab 不拆），中文站名直接接在连字符后面的也算
    const tail = /^(.*\S)(?:\s+[-/–—•»]\s+|\s*[|｜_·]\s*|-(?=\p{Script=Han}+$))(.+?)$/u.exec(text)
    if (tail && isSite(tail[2])) {
      text = tail[1]
      continue
    }
    const head = /^(.+?)(?:\s+[-/–—•»·]\s+|\s*[|｜_]\s*)(\S.*)$/u.exec(text)
    if (head && isSite(head[1])) {
      text = head[2]
      continue
    }
    break
  }
  if (text) return text
  if (!u) return url
  return siteHost(u.hostname) + (u.pathname === '/' ? '' : u.pathname) + u.search
}
