// 子页面的图标：Fluent UI System Icons 的 20px Color（保留原色）。
// 用户可以在“子页面”对话框里从图标库里挑（能搜）；没挑的按名称和网址自动配，配不上就用“链接”。
// 图标库是官方全部 20px Color 图标，官方 SVG 原样放在 assets/fluent-icons-color，
// 打包成单独的文件，显示到哪个才加载哪个。

const files = import.meta.glob<string>('../assets/fluent-icons-color/*.svg', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
})

const URLS: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [
    path.slice(path.lastIndexOf('/ic_fluent_') + '/ic_fluent_'.length, -'_20_color.svg'.length),
    url,
  ]),
)

export interface SubLinkIconOption {
  name: string
  label: string
}

// 常用的排在最前，带中文名：先常用的“动作”（通知、消息、收藏…），再内容类型，最后杂项。
// Color 没有同名图标的用意思最近的：仓库用书本加数据库（GitHub 的仓库图标就是书），议题用两个对话气泡
export const SUB_LINK_ICONS: SubLinkIconOption[] = [
  { name: 'link', label: '打开' },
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
  { name: 'calendar', label: '日历' },
  { name: 'arrow_trending_lines', label: '热门' },
  { name: 'news', label: '动态' },
  { name: 'video', label: '视频' },
  { name: 'headphones', label: '音乐' },
  { name: 'mic', label: '播客' },
  { name: 'image', label: '图片' },
  { name: 'book_open', label: '阅读' },
  { name: 'book', label: '书' },
  { name: 'library', label: '收藏夹' },
  { name: 'document', label: '文档' },
  { name: 'document_folder', label: '文件夹' },
  { name: 'code', label: '代码' },
  { name: 'book_database', label: '仓库' },
  { name: 'code_block', label: '拉取请求' },
  { name: 'comment_multiple', label: '议题' },
  { name: 'building_store', label: '购物' },
  { name: 'gift_card', label: '特惠' },
  { name: 'gift', label: '礼物' },
  { name: 'savings', label: '钱包' },
  { name: 'game_chat', label: '游戏' },
  { name: 'trophy', label: '成就' },
  { name: 'settings', label: '设置' },
  { name: 'search_sparkle', label: '搜索' },
  { name: 'globe', label: '网站' },
  { name: 'location_ripple', label: '地图' },
  { name: 'lightbulb', label: '灵感' },
  { name: 'notebook', label: '笔记' },
  { name: 'arrow_sync', label: '随机' },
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
  ['消息', ['chat', 'comment', 'mail']], ['聊天', ['chat']], ['评论', ['comment']], ['讨论', ['comment', 'chat']], ['私信', ['chat', 'mail']],
  ['人', ['person', 'people']], ['朋友', ['people']], ['关注', ['people', 'person']], ['团队', ['people_team', 'group']],
  ['书签', ['bookmark']], ['收藏', ['bookmark', 'star', 'library', 'collections']], ['星', ['star']],
  ['喜欢', ['heart', 'thumb_like']], ['心', ['heart']], ['赞', ['thumb_like']], ['历史', ['history']],
  ['时间', ['clock', 'time', 'timer']], ['时钟', ['clock']], ['稍后', ['clock', 'snooze']], ['日历', ['calendar']],
  ['日程', ['calendar']], ['热', ['fire', 'trending']], ['趋势', ['trending']], ['新闻', ['news']], ['动态', ['news', 'feed']],
  ['订阅', ['rss', 'feed', 'news']], ['视频', ['video', 'filmstrip']], ['电影', ['movies', 'filmstrip']], ['电视', ['tv']],
  ['直播', ['live', 'video']], ['播放', ['play']], ['音乐', ['music']], ['歌', ['music']], ['耳机', ['headphones', 'headset']],
  ['播客', ['podcast', 'headphones', 'mic']], ['图片', ['image', 'photo']], ['照片', ['image', 'photo']], ['相机', ['camera']],
  ['书', ['book']], ['阅读', ['book', 'reading']], ['文档', ['document']], ['文件', ['document', 'folder']],
  ['文件夹', ['folder']], ['代码', ['code']], ['开发', ['code', 'developer', 'window_dev_tools']], ['仓库', ['book_database', 'database']],
  ['问题', ['bug', 'question', 'error']], ['购物', ['shopping', 'building_store']], ['购物车', ['cart', 'building_store']], ['商店', ['store', 'building_store']],
  ['价格', ['tag', 'money']], ['优惠', ['tag', 'ticket']], ['钱', ['money', 'wallet', 'savings', 'coin']], ['支付', ['payment', 'wallet']],
  ['礼物', ['gift']], ['游戏', ['games', 'game', 'xbox']], ['奖', ['trophy', 'ribbon', 'medal']], ['设置', ['settings']],
  ['搜索', ['search']], ['网站', ['globe']], ['地球', ['globe', 'earth']], ['翻译', ['translate']], ['语言', ['translate', 'local_language']],
  ['地图', ['map', 'location']], ['位置', ['location']], ['灵感', ['lightbulb']], ['笔记', ['note', 'notebook', 'notepad']],
  ['随机', ['shuffle', 'arrow_sync']], ['首页', ['home']], ['家', ['home']], ['手机', ['phone']], ['电脑', ['laptop', 'desktop']],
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
  [/拉取请求|合并请求|\bpulls?\b|pull.?request|merge.?request/i, 'code_block'],
  [/议题|讨论|\bissues?\b|discussion/i, 'comment_multiple'],
  [/仓库|\brepos?\b|repositor/i, 'book_database'],
  [/热榜|热门|趋势|排行|\bhot\b|popular|trending|\branking/i, 'arrow_trending_lines'],
  [/订阅|动态|新闻|资讯|subscri|\bfeed\b|\bnews\b|timeline/i, 'news'],
  [/关注|好友|粉丝|follow|friends/i, 'people'],
  [/个人|主页|我的|profile|\bme\b|account/i, 'person'],
  [/影视|电影|剧集|视频|直播|播放|movie|\btv\b|anime|番剧|video|\bwatch\b|\blive\b|\bplay\b/i, 'video'],
  [/音乐|歌|music|song/i, 'headphones'],
  [/播客|音频|podcast|audio/i, 'mic'],
  [/图片|相册|照片|photo|image|gallery/i, 'image'],
  [/读书|阅读|\bread/i, 'book_open'],
  [/书|\bbooks?\b/i, 'book'],
  [/文档|\bdocs?\b|document/i, 'document'],
  [/文件|网盘|\bdrive\b|files?\b|folder/i, 'document_folder'],
  [/代码|\bcode\b|gist/i, 'code'],
  [/随机|random|shuffle/i, 'arrow_sync'],
  [/购物车|购物|商店|\bcart\b|\bbasket|\bshop|\bstore\b/i, 'building_store'],
  [/特惠|优惠|折扣|促销|special|deal|\bsales?\b|coupon/i, 'gift_card'],
  [/订单|钱包|余额|order|wallet|billing|payment/i, 'savings'],
  [/游戏|\bgames?\b/i, 'game_chat'],
  [/成就|achievement/i, 'trophy'],
  [/设置|settings|preferences/i, 'settings'],
  [/搜索|search/i, 'search_sparkle'],
  [/翻译|translat/i, 'globe'],
  [/地图|\bmaps?\b/i, 'location_ripple'],
  [/日历|日程|calendar|schedule/i, 'calendar'],
  [/笔记|备忘|\bnotes?\b|memo/i, 'notebook'],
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
  return GUESSES.find(([pattern]) => pattern.test(text))?.[1] ?? 'link'
}

// 菜单里实际显示的图标：自己选过的优先，否则自动配
export const subLinkIcon = (link: { name: string; url: string; icon?: string }): string =>
  isSubLinkIcon(link.icon) ? link.icon : guessSubLinkIcon(link)
