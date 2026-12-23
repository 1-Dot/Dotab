// 判断搜索框里的输入应该直接打开还是交给搜索引擎。
//
// 规则（和浏览器地址栏的习惯一致）：
// - 写明 http:// 或 https:// 的，直接打开
// - localhost、IPv4、[IPv6] 当作网址，默认 http://
// - 域名的最后一段是已知顶级域名（或局域网常用后缀）才当作网址，默认 https://
// - 其余（vue.js、1.5、含空格的句子等）一律搜索
// - 以 ? 开头的一定搜索；单个词后面带 / 或端口（nas/、nas:5000）当作局域网网址
// - 搜索框里还认 chrome://、about:、file:// 这类浏览器自己的地址（browserSchemes）

// 国家和地区顶级域名
const COUNTRY_TLDS =
  'ac ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo bq br bs bt bw by bz ' +
  'ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz de dj dk dm do dz ec ee eg er es et eu fi fj fk fm fo fr ' +
  'ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo ' +
  'jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mo mp mq mr ' +
  'ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ' +
  'ro rs ru rw sa sb sc sd se sg sh si sk sl sm sn so sr ss st su sv sx sy sz tc td tf tg th tj tk tl tm tn to tr ' +
  'tt tv tw tz ua ug uk us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw'

// 常见通用顶级域名
const GENERIC_TLDS =
  'com net org info biz edu gov mil int name pro aero coop museum mobi asia tel travel jobs cat post arpa ' +
  'app dev page new blog cloud site online store shop tech xyz top club fun icu vip work live life world today ' +
  'news art design studio media digital network systems software solutions agency email link click games game ' +
  'wiki moe ink fan fans social chat zone tools tips guide academy education school college university xin ltd ' +
  'group team company business center city plus pub run love cool one red blue black pink green kim win bid ' +
  'trade review science party date download stream video music audio film movie photo photos pictures gallery ' +
  'gift gifts shopping sale market money finance bank pay cash capital credit loan ventures fund law legal ' +
  'health care clinic dental doctor hospital fitness yoga golf football soccer bike auto car cars taxi holiday ' +
  'flights hotel host hosting domains website web codes computer engineering institute foundation charity ' +
  'community church family dating kids baby pet pets dog cafe coffee pizza restaurant bar beer wine food ' +
  'recipes farm garden house home homes land estate properties rentals apartments realty build construction ' +
  'energy solar eco earth global international ninja rocks lol sbs cfd bond mom day men boo foo dad esq nexus ' +
  'zip mov gle goog google youtube amazon apple microsoft android chrome play'

// 局域网和本地开发常用后缀，默认用 http://
const LOCAL_SUFFIXES = new Set(['localhost', 'local', 'lan', 'internal'])

// 中文等非拉丁字符的顶级域名，运行时转成 punycode 再比较
const UNICODE_TLDS = [
  '中国', '中國', '香港', '台湾', '台灣', '公司', '网络', '网址', '在线', '中文网', '商城', '网店', '集团',
  '我爱你', '手机', '游戏', '新闻', '信息',
]

const toAsciiLabel = (label: string): string => {
  try {
    return new URL(`http://a.${label}`).hostname.split('.').pop() ?? label
  } catch {
    return label
  }
}

const KNOWN_TLDS = new Set<string>([
  ...COUNTRY_TLDS.split(' '),
  ...GENERIC_TLDS.split(' '),
  ...UNICODE_TLDS.map(toAsciiLabel),
])

export const isKnownTld = (label: string): boolean => KNOWN_TLDS.has(label.toLowerCase())

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/
const HAS_SCHEME = /^https?:\/\//i

export type ResolvedInput = { kind: 'url'; url: string } | { kind: 'search'; query: string }

export interface ResolveOptions {
  // 认 chrome://、about:、file:// 等浏览器地址（只能用标签页接口打开，不能直接跳）
  browserSchemes?: boolean
}

// 浏览器自己的页面和本地文件；javascript: 永远不当网址
const BROWSER_SCHEME = /^(chrome|chrome-extension|edge|brave|about|view-source|file|chrome-untrusted|devtools):/i
const OTHER_SCHEME = /^(mailto|tel|sms|magnet|ftp):/i
// 单个词的主机名：字母数字和连字符，不能全是数字
const SINGLE_LABEL = /^(?!\d+$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i

// 浏览器自己的地址（chrome://、about:、file:// 这类），网页里跳不过去，要用标签页接口
export const isBrowserUrl = (url: string): boolean => BROWSER_SCHEME.test(url)

// http/https 以外的地址只能用标签页接口打开
export const isWebUrl = (url: string): boolean => /^(https?|mailto|tel|sms|magnet):/i.test(url)

export function resolveInput(input: string, options: ResolveOptions = {}): ResolvedInput {
  const text = input.trim()
  // 和地址栏一样：? 开头的一定是搜索
  if (text.startsWith('?') || text.startsWith('？')) {
    return { kind: 'search', query: text.slice(1).trim() }
  }
  const search: ResolvedInput = { kind: 'search', query: text }
  if (!text) return search

  if (!/\s/.test(text)) {
    if (options.browserSchemes && BROWSER_SCHEME.test(text)) {
      // about:blank、chrome://settings、file:///C:/ 等
      if (/^about:/i.test(text) || /^[a-z-]+:\/\/./i.test(text) || /^view-source:./i.test(text)) {
        return { kind: 'url', url: text }
      }
      return search
    }
    if (OTHER_SCHEME.test(text) && /^[a-z]+:./i.test(text)) {
      try {
        new URL(text)
        return { kind: 'url', url: text }
      } catch {
        return search
      }
    }
  }
  if (/^javascript:/i.test(text)) return search

  if (HAS_SCHEME.test(text)) {
    try {
      new URL(text)
      return { kind: 'url', url: text }
    } catch {
      return search
    }
  }

  // 含空白的输入是句子，不是网址
  if (/\s/.test(text)) return search

  // 取出主机部分（第一个 / ? # 之前），带 @ 的（像邮箱）当搜索
  const authority = text.split(/[/?#]/, 1)[0]
  if (!authority || authority.includes('@')) return search

  let host = authority
  let port = ''
  if (host.startsWith('[')) {
    // [IPv6]:port
    const end = host.indexOf(']')
    if (end === -1) return search
    port = host.slice(end + 1)
    host = host.slice(0, end + 1)
    if (port && !/^:\d{1,5}$/.test(port)) return search
  } else {
    const colon = host.lastIndexOf(':')
    if (colon !== -1) {
      port = host.slice(colon)
      host = host.slice(0, colon)
      if (!/^:\d{1,5}$/.test(port)) return search
    }
  }
  if (!host) return search

  let parsed: URL
  try {
    parsed = new URL(`http://${text}`)
  } catch {
    return search
  }

  const lowerHost = host.toLowerCase().replace(/\.$/, '')
  // nas/、nas:5000、nas:5000/admin：单个词带端口或以 / 结尾，当作局域网里的机器
  const rest = text.slice(authority.length)
  if (SINGLE_LABEL.test(lowerHost) && (port || rest === '/')) return { kind: 'url', url: `http://${text}` }
  const isLocal =
    lowerHost === 'localhost' ||
    (lowerHost.includes('.') && LOCAL_SUFFIXES.has(lowerHost.split('.').pop() ?? ''))
  const isIp = IPV4.test(lowerHost) || (lowerHost.startsWith('[') && parsed.hostname.startsWith('['))
  if (isLocal || isIp) return { kind: 'url', url: `http://${text}` }

  // 纯数字和点（比如 1.5）不是网址
  if (/^[\d.]+$/.test(lowerHost)) return search

  const labels = parsed.hostname.replace(/\.$/, '').split('.')
  if (labels.length < 2 || labels.some((l) => l === '')) return search
  if (!isKnownTld(labels[labels.length - 1])) return search

  return { kind: 'url', url: `https://${text}` }
}

// Ctrl+回车：和地址栏一样补上 www. 和 .com（已经有顶级域名的不补 .com）
export function urlWithTld(input: string): string | null {
  const text = input.trim().replace(/^https?:\/\//i, '')
  if (!text || /\s/.test(text)) return null
  const m = /^([^/?#:@]+)(:\d{1,5})?([/?#].*)?$/.exec(text)
  if (!m) return null
  let host = m[1].replace(/\.$/, '')
  if (!host || /^[\d.]+$/.test(host) || host.split('.').some((label) => label === '')) return null
  const labels = host.split('.')
  if (labels.length < 2 || !isKnownTld(labels[labels.length - 1])) host += '.com'
  if (labels.length === 1) host = 'www.' + host
  return `https://${host}${m[2] ?? ''}${m[3] ?? ''}`
}
