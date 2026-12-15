// 子页面的图标：Fluent UI System Icons 的 20px Regular（和右键菜单其他项一样）。
// 用户可以在“子页面”对话框里从图标库里挑（能搜）；没挑的按名称和网址自动配，配不上就用“打开”。
// 图标库是公开图标里去掉明显用不上的（编辑器工具、箭头、界面控件、设备状态、带角标的变体等）后剩下的，
// 官方 SVG 原样放在 assets/fluent-icons-all，打包成单独的文件，显示到哪个才加载哪个。

const files = import.meta.glob<string>('../assets/fluent-icons-all/*.svg', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
})

const URLS: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [
    path.slice(path.lastIndexOf('/ic_fluent_') + '/ic_fluent_'.length, -'_20_regular.svg'.length),
    url,
  ]),
)

export interface SubLinkIconOption {
  name: string
  label: string
}

// 常用的排在最前，带中文名：先常用的“动作”（通知、消息、收藏…），再内容类型，最后杂项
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

const COMMON = new Set(SUB_LINK_ICONS.map((icon) => icon.name))

// 选择器里的全部图标：常用的在前，其余按名字排
export const ALL_SUB_LINK_ICONS: string[] = [
  ...SUB_LINK_ICONS.map((icon) => icon.name).filter((name) => name in URLS),
  ...Object.keys(URLS)
    .filter((name) => !COMMON.has(name))
    .sort(),
]

export const isSubLinkIcon = (name: unknown): name is string => typeof name === 'string' && name in URLS

export const subLinkIconUrl = (name: string): string | undefined => URLS[name]

export const subLinkIconLabel = (name: string): string =>
  SUB_LINK_ICONS.find((icon) => icon.name === name)?.label ?? name.replace(/_/g, ' ')

// 搜中文时对应的英文图标名里的词
const ZH: [string, string[]][] = [
  ['通知', ['alert']], ['提醒', ['alert', 'reminder']], ['邮件', ['mail']], ['邮箱', ['mail']],
  ['消息', ['chat', 'comment', 'mail']], ['聊天', ['chat']], ['评论', ['comment']], ['私信', ['chat', 'mail']],
  ['人', ['person', 'people']], ['朋友', ['people']], ['关注', ['people', 'person']], ['团队', ['people_team', 'group']],
  ['书签', ['bookmark']], ['收藏', ['bookmark', 'star', 'library', 'collections']], ['星', ['star']],
  ['喜欢', ['heart', 'thumb_like']], ['心', ['heart']], ['赞', ['thumb_like']], ['历史', ['history']],
  ['时间', ['clock', 'time', 'timer']], ['时钟', ['clock']], ['稍后', ['clock', 'snooze']], ['日历', ['calendar']],
  ['日程', ['calendar']], ['热', ['fire']], ['趋势', ['trending']], ['新闻', ['news']], ['动态', ['news', 'feed']],
  ['订阅', ['rss', 'feed']], ['视频', ['video', 'filmstrip']], ['电影', ['movies', 'filmstrip']], ['电视', ['tv']],
  ['直播', ['live', 'video']], ['播放', ['play']], ['音乐', ['music']], ['歌', ['music']], ['耳机', ['headphones', 'headset']],
  ['播客', ['podcast', 'headphones', 'mic']], ['图片', ['image', 'photo']], ['照片', ['image', 'photo']], ['相机', ['camera']],
  ['书', ['book']], ['阅读', ['book', 'reading']], ['文档', ['document']], ['文件', ['document', 'folder']],
  ['文件夹', ['folder']], ['代码', ['code']], ['开发', ['code', 'developer', 'window_dev_tools']], ['仓库', ['box']],
  ['问题', ['bug', 'question']], ['购物', ['shopping', 'cart']], ['购物车', ['cart']], ['商店', ['store', 'shopping']],
  ['价格', ['tag', 'money']], ['优惠', ['tag', 'ticket']], ['钱', ['money', 'wallet', 'savings']], ['支付', ['payment', 'wallet']],
  ['礼物', ['gift']], ['游戏', ['games', 'game', 'xbox']], ['奖', ['trophy', 'ribbon', 'medal']], ['设置', ['settings']],
  ['搜索', ['search']], ['网站', ['globe']], ['地球', ['globe', 'earth']], ['翻译', ['translate']], ['语言', ['translate', 'local_language']],
  ['地图', ['map', 'location']], ['位置', ['location']], ['灵感', ['lightbulb']], ['笔记', ['note', 'notebook', 'notepad']],
  ['随机', ['shuffle']], ['首页', ['home']], ['家', ['home']], ['手机', ['phone']], ['电脑', ['laptop', 'desktop']],
  ['工作', ['briefcase', 'work']], ['学习', ['hat_graduation', 'learning', 'book']], ['学校', ['hat_graduation', 'backpack']],
  ['健康', ['heart_pulse', 'health']], ['医', ['doctor', 'stethoscope', 'pill']], ['运动', ['sport', 'dumbbell', 'run']],
  ['旅行', ['airplane', 'luggage', 'globe']], ['飞机', ['airplane']], ['车', ['vehicle']], ['天气', ['weather']],
  ['食物', ['food']], ['吃', ['food']], ['咖啡', ['drink_coffee']], ['动物', ['animal']], ['猫', ['animal_cat']],
  ['狗', ['animal_dog']], ['建筑', ['building']], ['公司', ['building', 'organization']], ['云', ['cloud']],
  ['安全', ['shield', 'lock']], ['锁', ['lock']], ['密码', ['password', 'key']], ['分享', ['share']], ['链接', ['link']],
  ['下载', ['download']], ['上传', ['upload']], ['数据', ['data', 'database']], ['图表', ['data', 'chart']],
  ['统计', ['data', 'chart']], ['机器人', ['bot']], ['智能', ['sparkle', 'bot', 'brain']], ['火箭', ['rocket']],
  ['任务', ['task']], ['列表', ['list']], ['草稿', ['drafts']], ['垃圾', ['delete', 'bin']], ['回收站', ['delete', 'bin']],
  ['帮助', ['question']], ['信息', ['info']], ['话题', ['number_symbol']], ['标签', ['tag']], ['直播间', ['live']],
]

const words = (name: string) => name.split('_')

// 按名字搜：英文按图标名里的词（前缀也算），中文按常用图标的中文名和上面的对应表；常用的仍排在前面
export function searchSubLinkIcons(query: string): string[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return ALL_SUB_LINK_ICONS
  const labels = new Map(SUB_LINK_ICONS.map((icon) => [icon.name, icon.label]))
  const match = (name: string, term: string) => {
    if (words(name).some((word) => word.startsWith(term)) || name.includes(term.replace(/\s+/g, '_'))) return true
    if (labels.get(name)?.includes(term)) return true
    return ZH.some(
      ([zh, en]) =>
        (zh.includes(term) || term.includes(zh)) &&
        en.some((key) => name === key || name.startsWith(key + '_') || words(name).includes(key)),
    )
  }
  return ALL_SUB_LINK_ICONS.filter((name) => terms.every((term) => match(name, term)))
}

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
