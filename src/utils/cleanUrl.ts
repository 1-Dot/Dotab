// 打开链接前去掉跟踪参数（utm_、fbclid 这类）。
//
// 只去掉专门用来统计“从哪来”的参数，页面要用的参数一个不动：
// - 到处都有的：utm_*、各家广告点击编号（fbclid、gclid、msclkid 等）、邮件营销编号
// - 只在特定网站去掉的：哔哩哔哩的分享参数、YouTube 和 Spotify 的 si、X 的 s 和 t、知乎和小红书的分享来源
//   （同名参数在别的网站可能有用，比如 YouTube 的 t 是播放时间，所以按网站来）

const EVERYWHERE = new Set([
  'fbclid', 'gclid', 'gclsrc', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'yclid', 'twclid', 'ttclid', 'li_fat_id',
  'igshid', 'igsh', 'mc_cid', 'mc_eid', '_hsenc', '_hsmi', 'mkt_tok', 'vero_id', 'vero_conv', 'oly_anon_id',
  'oly_enc_id', 'rb_clickid', 's_cid', 'ef_id', 'srsltid', 'wickedid', '__s', '_openstat', 'zanpid', 'epik',
])
const PREFIXES = ['utm_', 'pk_campaign', 'pk_kwd', 'pk_source', 'pk_medium', 'mtm_', 'hsa_', 'ga_']

// 网站（含子域名）→ 只在那里去掉的参数
const BY_SITE: Array<[string[], string[]]> = [
  [
    ['bilibili.com', 'b23.tv'],
    ['spm_id_from', 'vd_source', 'share_source', 'share_medium', 'share_plat', 'share_session_id', 'share_tag',
      'share_from', 'unique_k', 'bbid', 'ts', 'from_spmid', 'from_source', 'buvid', 'is_story_h5', 'plat_id',
      'up_id', 'msource'],
  ],
  [['youtube.com', 'youtu.be', 'spotify.com'], ['si', 'feature', 'pp']],
  [['x.com', 'twitter.com'], ['s', 't', 'ref_src', 'ref_url']],
  [['zhihu.com'], ['utm_psn', 'utm_id', 'share_code', 'utm_division']],
  [['xiaohongshu.com'], ['share_from_user_hidden', 'xhsshare', 'appuid', 'apptime', 'share_id']],
  [['douyin.com'], ['previous_page', 'share_token', 'u_code']],
  [['instagram.com', 'threads.net'], ['img_index']],
  [['linkedin.com'], ['trk', 'trackingId', 'lipi', 'refId']],
  [['reddit.com'], ['share_id', 'rdt', 'ref_source', 'ref_campaign']],
]

const onSite = (host: string, sites: string[]) => sites.some((s) => host === s || host.endsWith('.' + s))

export function isTrackingParam(host: string, name: string): boolean {
  const lower = name.toLowerCase()
  if (EVERYWHERE.has(lower) || PREFIXES.some((p) => lower.startsWith(p))) return true
  return BY_SITE.some(([sites, params]) => onSite(host, sites) && params.some((p) => p.toLowerCase() === lower))
}

// 返回去掉跟踪参数后的网址；没有可去的就原样返回（不重新编码）
export function stripTracking(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  if (!/^https?:$/.test(parsed.protocol) || !parsed.search) return url
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
  const kept: string[] = []
  let removed = false
  for (const part of parsed.search.slice(1).split('&')) {
    if (!part) continue
    let name = part.split('=', 1)[0]
    try {
      name = decodeURIComponent(name.replace(/\+/g, ' '))
    } catch {
      // 保持原样
    }
    if (isTrackingParam(host, name)) removed = true
    else kept.push(part)
  }
  if (!removed) return url
  parsed.search = kept.length ? '?' + kept.join('&') : ''
  // URL 会把空的 ? 也去掉；保留原来的 # 部分
  return parsed.href
}
