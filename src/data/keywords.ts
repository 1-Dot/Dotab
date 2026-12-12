import { SITE_SEARCH_PATTERNS, type SiteSearchPattern } from './siteSearch'

// 搜索框前缀：输入关键词再按空格（或 Tab），直接进入那个网站的站内搜索。
// 单个字母的关键词只留 b（bilibili），其余单字母太容易和正常句子撞上（a dog、x factor）。
const KEYWORDS: Record<string, string> = {
  b: 'bilibili.com',
  bili: 'bilibili.com',
  yt: 'youtube.com',
  ytm: 'music.youtube.com',
  gg: 'google.com',
  bd: 'baidu.com',
  bing: 'bing.com',
  ddg: 'duckduckgo.com',
  gh: 'github.com',
  wiki: 'wikipedia.org',
  zh: 'zhihu.com',
  db: 'douban.com',
  wb: 'weibo.com',
  xhs: 'xiaohongshu.com',
  tw: 'x.com',
  rd: 'reddit.com',
  tb: 'taobao.com',
  jd: 'jd.com',
  amz: 'amazon.com',
  so: 'stackoverflow.com',
  npm: 'npmjs.com',
  pypi: 'pypi.org',
  mdn: 'developer.mozilla.org',
  sp: 'spotify.com',
  nico: 'nicovideo.jp',
  steam: 'steampowered.com',
  gm: 'maps.google.*',
  tr: 'translate.google.*',
  dl: 'deepl.com',
  hf: 'huggingface.co',
  wa: 'wolframalpha.com',
  bgm: 'bangumi.tv',
  mal: 'myanimelist.net',
  imdb: 'imdb.com',
  pin: 'pinterest.com',
  163: 'music.163.com',
}

const byPattern = new Map(SITE_SEARCH_PATTERNS.map((p) => [p.pattern, p]))

export function findKeyword(text: string): SiteSearchPattern | null {
  const pattern = KEYWORDS[text.toLowerCase()]
  return pattern ? (byPattern.get(pattern) ?? null) : null
}

// 设置的关于页和测试用：关键词对应的网站名
export function keywordList(): { keyword: string; name: string }[] {
  return Object.entries(KEYWORDS)
    .map(([keyword, pattern]) => ({ keyword, name: byPattern.get(pattern)?.name ?? pattern }))
}
