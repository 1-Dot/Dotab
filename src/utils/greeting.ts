// 问候语模板。设置里的问候语可以写占位符，按当前时间替换：
//   {time}      早上 / 上午 / 中午 / 下午 / 晚上 / 深夜
//   {greeting}  早上好 / 上午好 / 中午好 / 下午好 / 晚上好 / 夜深了
//   {hello}  Good morning / Good afternoon / Good evening / Good night
// 例：“{time}好，1Dot” → “晚上好，1Dot”。没有占位符的问候语原样显示。

export interface DayPeriod {
  zh: string
  greeting: string
  en: string
}

// 时段的分界（小时，左闭右开）
const PERIODS: ({ from: number } & DayPeriod)[] = [
  { from: 0, zh: '深夜', greeting: '夜深了', en: 'Good night' },
  { from: 5, zh: '早上', greeting: '早上好', en: 'Good morning' },
  { from: 9, zh: '上午', greeting: '上午好', en: 'Good morning' },
  { from: 11, zh: '中午', greeting: '中午好', en: 'Good afternoon' },
  { from: 13, zh: '下午', greeting: '下午好', en: 'Good afternoon' },
  { from: 18, zh: '晚上', greeting: '晚上好', en: 'Good evening' },
  { from: 23, zh: '深夜', greeting: '夜深了', en: 'Good night' },
]

export function dayPeriod(date = new Date()): DayPeriod {
  const hour = date.getHours()
  let found = PERIODS[0]
  for (const p of PERIODS) if (hour >= p.from) found = p
  return { zh: found.zh, greeting: found.greeting, en: found.en }
}

export const GREETING_TOKENS = [
  { token: '{greeting}', label: '问候' },
  { token: '{time}', label: '时段' },
  { token: '{hello}', label: '英文问候' },
] as const

export const hasGreetingTokens = (template: string) => /\{(time|greeting|hello)\}/i.test(template)

export function renderGreeting(template: string, date = new Date()): string {
  const period = dayPeriod(date)
  return template
    .replace(/\{greeting\}/gi, period.greeting)
    .replace(/\{time\}/gi, period.zh).replace(/\{hello\}/gi, period.en)
}

// 下一次时段变化的时间，用来安排刷新
export function nextPeriodChange(date = new Date()): Date {
  const hour = date.getHours()
  const next = PERIODS.find((p) => p.from > hour)
  const result = new Date(date)
  result.setMinutes(0, 0, 0)
  if (next) result.setHours(next.from)
  else {
    result.setDate(result.getDate() + 1)
    result.setHours(0)
  }
  return result
}
