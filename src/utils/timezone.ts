// 搜索框里的时区一瞥：输入城市名或时区缩写，右边显示那里现在几点。
// 只是提示，回车照常搜索。
//
//   tokyo、东京、东京时间、time in tokyo、tokyo time、pst

interface Place {
  zone: string
  name: string // 显示用的中文名
  aliases: string[] // 小写，比较前去掉空格
}

const PLACES: Place[] = [
  { zone: 'Asia/Shanghai', name: '北京', aliases: ['beijing', 'peking', '北京', 'china', '中国'] },
  { zone: 'Asia/Shanghai', name: '上海', aliases: ['上海', 'shanghai', 'shenzhen', '深圳', 'guangzhou', '广州', 'chengdu', '成都', 'hangzhou', '杭州'] },
  { zone: 'Asia/Hong_Kong', name: '香港', aliases: ['hongkong', 'hong kong', '香港', 'hkt'] },
  { zone: 'Asia/Taipei', name: '台北', aliases: ['taipei', '台北', '臺北', 'taiwan', '台湾'] },
  { zone: 'Asia/Macau', name: '澳门', aliases: ['macau', 'macao', '澳门'] },
  { zone: 'Asia/Tokyo', name: '东京', aliases: ['tokyo', '东京', '東京', 'japan', '日本', 'osaka', '大阪', 'kyoto', '京都', 'jst'] },
  { zone: 'Asia/Seoul', name: '首尔', aliases: ['seoul', '首尔', 'korea', '韩国', 'kst'] },
  { zone: 'Asia/Singapore', name: '新加坡', aliases: ['singapore', '新加坡', 'sgt'] },
  { zone: 'Asia/Kuala_Lumpur', name: '吉隆坡', aliases: ['kualalumpur', '吉隆坡', 'malaysia', '马来西亚'] },
  { zone: 'Asia/Bangkok', name: '曼谷', aliases: ['bangkok', '曼谷', 'thailand', '泰国'] },
  { zone: 'Asia/Ho_Chi_Minh', name: '胡志明市', aliases: ['hochiminh', 'saigon', '胡志明', '胡志明市', 'hanoi', '河内', 'vietnam', '越南'] },
  { zone: 'Asia/Jakarta', name: '雅加达', aliases: ['jakarta', '雅加达', 'indonesia', '印尼'] },
  { zone: 'Asia/Manila', name: '马尼拉', aliases: ['manila', '马尼拉', 'philippines', '菲律宾'] },
  { zone: 'Asia/Kolkata', name: '新德里', aliases: ['delhi', 'newdelhi', 'mumbai', 'bangalore', '新德里', '德里', '孟买', 'india', '印度'] },
  { zone: 'Asia/Dubai', name: '迪拜', aliases: ['dubai', '迪拜', 'abudhabi', '阿布扎比'] },
  { zone: 'Europe/Istanbul', name: '伊斯坦布尔', aliases: ['istanbul', '伊斯坦布尔', 'turkey', '土耳其'] },
  { zone: 'Europe/Moscow', name: '莫斯科', aliases: ['moscow', '莫斯科', 'russia', '俄罗斯', 'msk'] },
  { zone: 'Europe/London', name: '伦敦', aliases: ['london', '伦敦', 'uk', '英国', 'bst'] },
  { zone: 'Europe/Dublin', name: '都柏林', aliases: ['dublin', '都柏林', 'ireland', '爱尔兰'] },
  { zone: 'Europe/Lisbon', name: '里斯本', aliases: ['lisbon', '里斯本', 'portugal', '葡萄牙'] },
  { zone: 'Europe/Paris', name: '巴黎', aliases: ['paris', '巴黎', 'france', '法国', 'cet', 'cest'] },
  { zone: 'Europe/Berlin', name: '柏林', aliases: ['berlin', '柏林', 'germany', '德国', 'munich', '慕尼黑', 'frankfurt', '法兰克福'] },
  { zone: 'Europe/Amsterdam', name: '阿姆斯特丹', aliases: ['amsterdam', '阿姆斯特丹', 'netherlands', '荷兰'] },
  { zone: 'Europe/Madrid', name: '马德里', aliases: ['madrid', '马德里', 'barcelona', '巴塞罗那', 'spain', '西班牙'] },
  { zone: 'Europe/Rome', name: '罗马', aliases: ['rome', '罗马', 'milan', '米兰', 'italy', '意大利'] },
  { zone: 'Europe/Zurich', name: '苏黎世', aliases: ['zurich', '苏黎世', 'geneva', '日内瓦', 'switzerland', '瑞士'] },
  { zone: 'Europe/Stockholm', name: '斯德哥尔摩', aliases: ['stockholm', '斯德哥尔摩', 'sweden', '瑞典'] },
  { zone: 'Europe/Helsinki', name: '赫尔辛基', aliases: ['helsinki', '赫尔辛基', 'finland', '芬兰'] },
  { zone: 'Europe/Athens', name: '雅典', aliases: ['athens', '雅典', 'greece', '希腊'] },
  { zone: 'Europe/Kyiv', name: '基辅', aliases: ['kyiv', 'kiev', '基辅', 'ukraine', '乌克兰'] },
  { zone: 'Africa/Cairo', name: '开罗', aliases: ['cairo', '开罗', 'egypt', '埃及'] },
  { zone: 'Africa/Johannesburg', name: '约翰内斯堡', aliases: ['johannesburg', '约翰内斯堡', 'capetown', '开普敦', 'southafrica', '南非'] },
  { zone: 'Africa/Lagos', name: '拉各斯', aliases: ['lagos', '拉各斯', 'nigeria', '尼日利亚'] },
  { zone: 'America/New_York', name: '纽约', aliases: ['newyork', 'nyc', 'ny', '纽约', 'boston', '波士顿', 'washington', 'dc', '华盛顿', 'miami', '迈阿密', 'toronto', '多伦多', 'est', 'edt', 'et'] },
  { zone: 'America/Chicago', name: '芝加哥', aliases: ['chicago', '芝加哥', 'dallas', '达拉斯', 'houston', '休斯顿', 'austin', '奥斯汀', 'cdt', 'ct'] },
  { zone: 'America/Denver', name: '丹佛', aliases: ['denver', '丹佛', 'mst', 'mdt', 'mt'] },
  { zone: 'America/Phoenix', name: '凤凰城', aliases: ['phoenix', '凤凰城'] },
  { zone: 'America/Los_Angeles', name: '洛杉矶', aliases: ['losangeles', 'la', '洛杉矶', 'sanfrancisco', 'sf', '旧金山', '三藩市', 'seattle', '西雅图', 'vancouver', '温哥华', 'siliconvalley', '硅谷', 'pst', 'pdt', 'pt'] },
  { zone: 'America/Anchorage', name: '安克雷奇', aliases: ['anchorage', '安克雷奇', 'alaska', '阿拉斯加', 'akst'] },
  { zone: 'Pacific/Honolulu', name: '檀香山', aliases: ['honolulu', '檀香山', 'hawaii', '夏威夷', 'hst'] },
  { zone: 'America/Mexico_City', name: '墨西哥城', aliases: ['mexicocity', '墨西哥城', 'mexico', '墨西哥'] },
  { zone: 'America/Sao_Paulo', name: '圣保罗', aliases: ['saopaulo', '圣保罗', 'rio', '里约', 'brazil', '巴西', 'brt'] },
  { zone: 'America/Argentina/Buenos_Aires', name: '布宜诺斯艾利斯', aliases: ['buenosaires', '布宜诺斯艾利斯', 'argentina', '阿根廷'] },
  { zone: 'Australia/Sydney', name: '悉尼', aliases: ['sydney', '悉尼', 'melbourne', '墨尔本', 'canberra', '堪培拉', 'aest', 'aedt'] },
  { zone: 'Australia/Perth', name: '珀斯', aliases: ['perth', '珀斯', 'awst'] },
  { zone: 'Pacific/Auckland', name: '奥克兰', aliases: ['auckland', '奥克兰', 'wellington', '惠灵顿', 'newzealand', '新西兰', 'nzst', 'nzdt'] },
  { zone: 'UTC', name: 'UTC', aliases: ['utc', 'gmt', 'z', 'zulu', '格林尼治', '世界时'] },
]

const PLACE_BY_ALIAS = new Map<string, Place>()
for (const place of PLACES) {
  for (const alias of place.aliases) {
    const key = alias.replace(/\s+/g, '').toLowerCase()
    if (!PLACE_BY_ALIAS.has(key)) PLACE_BY_ALIAS.set(key, place)
  }
}

// 单独输入时太容易误会的缩写，只在写了 time / 时间 时才认
const NEEDS_CONTEXT = new Set(['la', 'sf', 'ny', 'dc', 'uk', 'z', 'et', 'ct', 'mt', 'pt', 'india', 'china', 'japan', 'korea', 'mexico', '中国', '日本', '印度'])

export function findPlace(input: string): Place | null {
  const text = input.trim().toLowerCase()
  if (!text || text.length > 40) return null
  let name = text
  let hasContext = false
  const patterns: RegExp[] = [
    /^(?:time|current time|what time is it)\s+in\s+(.+)$/,
    /^(.+?)\s+time$/,
    /^(.+?)(?:现在)?(?:时间|几点了?|的时间)$/,
    /^(?:现在)?(.+?)几点$/,
  ]
  for (const pattern of patterns) {
    const m = pattern.exec(text)
    if (m) {
      name = m[1]
      hasContext = true
      break
    }
  }
  const key = name.replace(/\s+/g, '')
  const place = PLACE_BY_ALIAS.get(key)
  if (!place) return null
  if (!hasContext && NEEDS_CONTEXT.has(key)) return null
  return place
}

export interface ZoneGlance {
  name: string
  time: string // 14:05
  day: string // 今天、明天、昨天
  weekday: string // 周六
  diff: string // 快 1 小时、慢 13 小时、同一时区
}

// 某个时区在 date 这一刻的“墙上时间”，当成 UTC 时间戳表示
function wallClock(date: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(date)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function describeDiff(minutes: number): string {
  if (minutes === 0) return '和这里相同'
  const abs = Math.abs(minutes)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  const amount = m === 0 ? `${h} 小时` : h === 0 ? `${m} 分钟` : `${h} 小时 ${m} 分`
  return `${minutes > 0 ? '快' : '慢'} ${amount}`
}

export function glance(place: Place, now = new Date(), localZone?: string): ZoneGlance {
  const there = wallClock(now, place.zone)
  const here = localZone ? wallClock(now, localZone) : Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes())
  const diffMinutes = Math.round((there - here) / 60000)
  const thereDate = new Date(there)
  const hereDay = Math.floor(here / 86400000)
  const thereDay = Math.floor(there / 86400000)
  const dayOffset = thereDay - hereDay
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    name: place.name,
    time: `${pad(thereDate.getUTCHours())}:${pad(thereDate.getUTCMinutes())}`,
    day: dayOffset === 0 ? '' : dayOffset > 0 ? '明天' : '昨天',
    weekday: WEEKDAYS[thereDate.getUTCDay()],
    diff: describeDiff(diffMinutes),
  }
}
