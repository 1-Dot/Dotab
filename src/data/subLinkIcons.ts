// 子页面的图标：Fluent UI System Icons 的 20px Regular（和右键菜单其他项一样）。
// 用户可以在“子页面”对话框里从这组图标里挑；没挑的按名称和网址自动配，配不上就用“打开”。

export interface SubLinkIconOption {
  name: string
  label: string
}

// 选择器里的顺序：先常用的“动作”（通知、消息、收藏…），再内容类型，最后杂项
export const SUB_LINK_ICONS: SubLinkIconOption[] = [
  { name: 'open', label: '打开' },
  { name: 'home', label: '首页' },
  { name: 'alert', label: '通知' },
  { name: 'mail', label: '邮件' },
  { name: 'chat', label: '消息' },
  { name: 'people', label: '关注' },
  { name: 'person', label: '个人' },
  { name: 'bookmark', label: '书签' },
  { name: 'star', label: '星标' },
  { name: 'heart', label: '喜欢' },
  { name: 'history', label: '历史' },
  { name: 'clock', label: '稍后' },
  { name: 'calendar_ltr', label: '日历' },
  { name: 'fire', label: '热门' },
  { name: 'arrow_trending', label: '趋势' },
  { name: 'news', label: '动态' },
  { name: 'rss', label: '订阅' },
  { name: 'video', label: '视频' },
  { name: 'play', label: '播放' },
  { name: 'movies_and_tv', label: '影视' },
  { name: 'music_note_2', label: '音乐' },
  { name: 'headphones', label: '音频' },
  { name: 'image', label: '图片' },
  { name: 'book_open', label: '阅读' },
  { name: 'book', label: '书' },
  { name: 'library', label: '收藏夹' },
  { name: 'document', label: '文档' },
  { name: 'folder', label: '文件夹' },
  { name: 'code', label: '代码' },
  { name: 'box', label: '仓库' },
  { name: 'branch_request', label: '拉取请求' },
  { name: 'record', label: '议题' },
  { name: 'bug', label: '问题' },
  { name: 'cart', label: '购物车' },
  { name: 'tag', label: '特惠' },
  { name: 'gift', label: '礼物' },
  { name: 'wallet', label: '钱包' },
  { name: 'games', label: '游戏' },
  { name: 'trophy', label: '成就' },
  { name: 'settings', label: '设置' },
  { name: 'search', label: '搜索' },
  { name: 'globe', label: '网站' },
  { name: 'translate', label: '翻译' },
  { name: 'map', label: '地图' },
  { name: 'lightbulb', label: '灵感' },
  { name: 'note', label: '笔记' },
  { name: 'arrow_shuffle', label: '随机' },
]

const NAMES = new Set(SUB_LINK_ICONS.map((icon) => icon.name))

export const isSubLinkIcon = (name: unknown): name is string => typeof name === 'string' && NAMES.has(name)

export const subLinkIconLabel = (name: string): string =>
  SUB_LINK_ICONS.find((icon) => icon.name === name)?.label ?? name

// 按名称和网址里的词猜图标，先列的先匹配（watchlater 要先于 watch 被认成“稍后”）
const GUESSES: [RegExp, string][] = [
  [/通知|提醒|notification|alert/i, 'alert'],
  [/稍后|later|\blist wl\b/i, 'clock'],
  [/历史|history/i, 'history'],
  [/书签|bookmark/i, 'bookmark'],
  [/星标|\bstars?\b|starred/i, 'star'],
  [/愿望|喜欢|点赞|wishlist|\blikes?\b|favou?rite/i, 'heart'],
  [/收藏/i, 'library'],
  [/邮件|收件|inbox|\bmail/i, 'mail'],
  [/私信|消息|聊天|message|\bdms?\b|\bchat/i, 'chat'],
  [/拉取请求|合并请求|\bpulls?\b|pull.?request|merge.?request/i, 'branch_request'],
  [/议题|\bissues?\b/i, 'record'],
  [/仓库|\brepos?\b|repositor/i, 'box'],
  [/热榜|热门|\bhot\b|popular/i, 'fire'],
  [/趋势|排行|trending|\branking/i, 'arrow_trending'],
  [/订阅|subscri/i, 'rss'],
  [/动态|新闻|资讯|\bfeed\b|\bnews\b|timeline/i, 'news'],
  [/关注|好友|粉丝|follow|friends/i, 'people'],
  [/个人|主页|我的|profile|\bme\b|account/i, 'person'],
  [/影视|电影|剧集|movie|\btv\b|anime|番剧/i, 'movies_and_tv'],
  [/视频|video|\bwatch\b/i, 'video'],
  [/直播|播放|\blive\b|\bplay\b/i, 'play'],
  [/音乐|歌|music|song/i, 'music_note_2'],
  [/播客|音频|podcast|audio/i, 'headphones'],
  [/图片|相册|照片|photo|image|gallery/i, 'image'],
  [/读书|阅读|\bread/i, 'book_open'],
  [/书|\bbooks?\b/i, 'book'],
  [/文档|\bdocs?\b|document/i, 'document'],
  [/文件|网盘|\bdrive\b|files?\b|folder/i, 'folder'],
  [/代码|\bcode\b|gist/i, 'code'],
  [/随机|random|shuffle/i, 'arrow_shuffle'],
  [/购物车|\bcart\b|\bbasket/i, 'cart'],
  [/特惠|优惠|折扣|促销|special|deal|\bsales?\b|coupon/i, 'tag'],
  [/订单|钱包|余额|order|wallet|billing|payment/i, 'wallet'],
  [/游戏|\bgames?\b/i, 'games'],
  [/成就|achievement/i, 'trophy'],
  [/设置|settings|preferences/i, 'settings'],
  [/搜索|search/i, 'search'],
  [/翻译|translat/i, 'translate'],
  [/地图|\bmaps?\b/i, 'map'],
  [/日历|日程|calendar|schedule/i, 'calendar_ltr'],
  [/笔记|备忘|\bnotes?\b|memo/i, 'note'],
  [/首页|\bhome\b/i, 'home'],
]

export function guessSubLinkIcon(link: { name: string; url: string }): string {
  let path = ''
  try {
    const url = new URL(link.url)
    // 只看路径和参数：域名（github.com、music.youtube.com）说的是网站，不是这个子页面
    path = decodeURIComponent(url.pathname + url.search + url.hash)
  } catch {
    path = link.url
  }
  const text = `${link.name} ${path.replace(/[/_\-.?=&#]+/g, ' ')}`
  return GUESSES.find(([pattern]) => pattern.test(text))?.[1] ?? 'open'
}

// 菜单里实际显示的图标：自己选过的优先，否则自动配
export const subLinkIcon = (link: { name: string; url: string; icon?: string }): string =>
  isSubLinkIcon(link.icon) ? link.icon : guessSubLinkIcon(link)
