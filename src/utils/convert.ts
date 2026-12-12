// 搜索框里的单位和货币换算。
//
//   5 ft in cm、5ft to cm、5 英尺换成厘米   → 明确写了目标单位
//   5 ft、100 usd、100 美元                → 只写了来源，换成常用的对应单位（英制↔公制、外币→本地货币）
//
// 这里只负责认出要换什么；货币的汇率在 rates.ts 里取。

type Category = 'length' | 'mass' | 'temperature' | 'volume' | 'area' | 'speed' | 'data' | 'time'

interface UnitDef {
  id: string
  category: Category
  label: string // 结果里显示的写法
  factor: number // 换成这一类的基准单位（温度另算）
}

const UNITS: UnitDef[] = [
  // 长度，基准 m
  { id: 'mm', category: 'length', label: 'mm', factor: 0.001 },
  { id: 'cm', category: 'length', label: 'cm', factor: 0.01 },
  { id: 'm', category: 'length', label: 'm', factor: 1 },
  { id: 'km', category: 'length', label: 'km', factor: 1000 },
  { id: 'in', category: 'length', label: 'in', factor: 0.0254 },
  { id: 'ft', category: 'length', label: 'ft', factor: 0.3048 },
  { id: 'yd', category: 'length', label: 'yd', factor: 0.9144 },
  { id: 'mi', category: 'length', label: 'mi', factor: 1609.344 },
  { id: 'nmi', category: 'length', label: 'nmi', factor: 1852 },
  // 质量，基准 kg
  { id: 'mg', category: 'mass', label: 'mg', factor: 1e-6 },
  { id: 'g', category: 'mass', label: 'g', factor: 0.001 },
  { id: 'kg', category: 'mass', label: 'kg', factor: 1 },
  { id: 't', category: 'mass', label: 't', factor: 1000 },
  { id: 'lb', category: 'mass', label: 'lb', factor: 0.45359237 },
  { id: 'oz', category: 'mass', label: 'oz', factor: 0.028349523125 },
  { id: 'st', category: 'mass', label: 'st', factor: 6.35029318 },
  { id: 'jin', category: 'mass', label: '斤', factor: 0.5 },
  { id: 'liang', category: 'mass', label: '两', factor: 0.05 },
  // 温度
  { id: 'c', category: 'temperature', label: '°C', factor: 1 },
  { id: 'f', category: 'temperature', label: '°F', factor: 1 },
  { id: 'k', category: 'temperature', label: 'K', factor: 1 },
  // 体积，基准 L
  { id: 'ml', category: 'volume', label: 'mL', factor: 0.001 },
  { id: 'l', category: 'volume', label: 'L', factor: 1 },
  { id: 'gal', category: 'volume', label: 'gal', factor: 3.785411784 },
  { id: 'qt', category: 'volume', label: 'qt', factor: 0.946352946 },
  { id: 'pt', category: 'volume', label: 'pt', factor: 0.473176473 },
  { id: 'cup', category: 'volume', label: 'cup', factor: 0.2365882365 },
  { id: 'floz', category: 'volume', label: 'fl oz', factor: 0.0295735295625 },
  { id: 'tbsp', category: 'volume', label: 'tbsp', factor: 0.01478676478125 },
  { id: 'tsp', category: 'volume', label: 'tsp', factor: 0.00492892159375 },
  // 面积，基准 m²
  { id: 'm2', category: 'area', label: 'm²', factor: 1 },
  { id: 'km2', category: 'area', label: 'km²', factor: 1e6 },
  { id: 'ft2', category: 'area', label: 'ft²', factor: 0.09290304 },
  { id: 'mi2', category: 'area', label: 'mi²', factor: 2589988.110336 },
  { id: 'acre', category: 'area', label: 'acre', factor: 4046.8564224 },
  { id: 'ha', category: 'area', label: 'ha', factor: 10000 },
  { id: 'mu', category: 'area', label: '亩', factor: 10000 / 15 },
  // 速度，基准 m/s
  { id: 'ms', category: 'speed', label: 'm/s', factor: 1 },
  { id: 'kmh', category: 'speed', label: 'km/h', factor: 1 / 3.6 },
  { id: 'mph', category: 'speed', label: 'mph', factor: 0.44704 },
  { id: 'kn', category: 'speed', label: 'kn', factor: 1852 / 3600 },
  // 数据，基准字节；KB/MB 按 1000，KiB/MiB 按 1024
  { id: 'bit', category: 'data', label: 'bit', factor: 1 / 8 },
  { id: 'byte', category: 'data', label: 'B', factor: 1 },
  { id: 'kb', category: 'data', label: 'KB', factor: 1e3 },
  { id: 'mb', category: 'data', label: 'MB', factor: 1e6 },
  { id: 'gb', category: 'data', label: 'GB', factor: 1e9 },
  { id: 'tb', category: 'data', label: 'TB', factor: 1e12 },
  { id: 'kib', category: 'data', label: 'KiB', factor: 1024 },
  { id: 'mib', category: 'data', label: 'MiB', factor: 1024 ** 2 },
  { id: 'gib', category: 'data', label: 'GiB', factor: 1024 ** 3 },
  { id: 'tib', category: 'data', label: 'TiB', factor: 1024 ** 4 },
  // 时间，基准秒
  { id: 'msec', category: 'time', label: 'ms', factor: 0.001 },
  { id: 'sec', category: 'time', label: 's', factor: 1 },
  { id: 'min', category: 'time', label: 'min', factor: 60 },
  { id: 'hr', category: 'time', label: 'h', factor: 3600 },
  { id: 'day', category: 'time', label: '天', factor: 86400 },
  { id: 'week', category: 'time', label: '周', factor: 604800 },
]

const UNIT_BY_ID = new Map(UNITS.map((u) => [u.id, u]))

// 各种写法 → 单位 id。比较前统一小写、去掉空格
const UNIT_ALIASES: Record<string, string> = {
  mm: 'mm', millimeter: 'mm', millimeters: 'mm', 毫米: 'mm',
  cm: 'cm', centimeter: 'cm', centimeters: 'cm', 厘米: 'cm', 公分: 'cm',
  m: 'm', meter: 'm', meters: 'm', metre: 'm', metres: 'm', 米: 'm',
  km: 'km', kilometer: 'km', kilometers: 'km', 公里: 'km', 千米: 'km',
  in: 'in', inch: 'in', inches: 'in', '"': 'in', 英寸: 'in', 寸: 'in',
  ft: 'ft', foot: 'ft', feet: 'ft', "'": 'ft', 英尺: 'ft',
  yd: 'yd', yard: 'yd', yards: 'yd', 码: 'yd',
  mi: 'mi', mile: 'mi', miles: 'mi', 英里: 'mi',
  nmi: 'nmi', 海里: 'nmi',
  mg: 'mg', 毫克: 'mg',
  g: 'g', gram: 'g', grams: 'g', 克: 'g',
  kg: 'kg', kilogram: 'kg', kilograms: 'kg', kilo: 'kg', kilos: 'kg', 公斤: 'kg', 千克: 'kg',
  t: 't', tonne: 't', tonnes: 't', 吨: 't',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb', 磅: 'lb',
  oz: 'oz', ounce: 'oz', ounces: 'oz', 盎司: 'oz',
  st: 'st', stone: 'st',
  斤: 'jin', 两: 'liang',
  c: 'c', '°c': 'c', '℃': 'c', celsius: 'c', 摄氏度: 'c', 度: 'c',
  f: 'f', '°f': 'f', '℉': 'f', fahrenheit: 'f', 华氏度: 'f',
  k: 'k', kelvin: 'k', 开尔文: 'k',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', 毫升: 'ml',
  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l', 升: 'l',
  gal: 'gal', gallon: 'gal', gallons: 'gal', 加仑: 'gal',
  qt: 'qt', quart: 'qt', quarts: 'qt',
  pt: 'pt', pint: 'pt', pints: 'pt',
  cup: 'cup', cups: 'cup', 杯: 'cup',
  floz: 'floz', 液量盎司: 'floz',
  tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', 汤匙: 'tbsp',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', 茶匙: 'tsp',
  m2: 'm2', 'm²': 'm2', sqm: 'm2', 平方米: 'm2', 平米: 'm2',
  km2: 'km2', 'km²': 'km2', 平方公里: 'km2', 平方千米: 'km2',
  ft2: 'ft2', 'ft²': 'ft2', sqft: 'ft2', 平方英尺: 'ft2',
  mi2: 'mi2', 'mi²': 'mi2', 平方英里: 'mi2',
  acre: 'acre', acres: 'acre', 英亩: 'acre',
  ha: 'ha', hectare: 'ha', hectares: 'ha', 公顷: 'ha',
  亩: 'mu',
  'm/s': 'ms', mps: 'ms', 米每秒: 'ms',
  'km/h': 'kmh', kmh: 'kmh', kph: 'kmh', 'kmph': 'kmh', 公里每小时: 'kmh', 千米每小时: 'kmh',
  mph: 'mph', 英里每小时: 'mph',
  kn: 'kn', kt: 'kn', knot: 'kn', knots: 'kn', 节: 'kn',
  bit: 'bit', bits: 'bit', 比特: 'bit',
  byte: 'byte', bytes: 'byte', 字节: 'byte',
  kb: 'kb', mb: 'mb', gb: 'gb', tb: 'tb',
  kib: 'kib', mib: 'mib', gib: 'gib', tib: 'tib',
  ms: 'msec', millisecond: 'msec', milliseconds: 'msec', 毫秒: 'msec',
  s: 'sec', sec: 'sec', secs: 'sec', second: 'sec', seconds: 'sec', 秒: 'sec',
  min: 'min', mins: 'min', minute: 'min', minutes: 'min', 分钟: 'min', 分: 'min',
  h: 'hr', hr: 'hr', hrs: 'hr', hour: 'hr', hours: 'hr', 小时: 'hr',
  d: 'day', day: 'day', days: 'day', 天: 'day',
  wk: 'week', week: 'week', weeks: 'week', 星期: 'week',
}

// 只写来源单位时换成什么。公制单位默认换成英制，反之亦然；没列出的不自动换
const DEFAULT_TARGET: Record<string, string> = {
  in: 'cm', ft: 'm', yd: 'm', mi: 'km', nmi: 'km',
  cm: 'in', m: 'ft', km: 'mi',
  lb: 'kg', oz: 'g', st: 'kg', kg: 'lb', jin: 'kg', liang: 'g',
  c: 'f', f: 'c',
  gal: 'l', qt: 'l', pt: 'ml', cup: 'ml', floz: 'ml', tbsp: 'ml', tsp: 'ml', l: 'gal',
  ft2: 'm2', acre: 'm2', mi2: 'km2', m2: 'ft2', ha: 'mu', mu: 'm2',
  mph: 'kmh', kmh: 'mph', kn: 'kmh',
  gib: 'gb', tib: 'tb',
}

// --- 货币 ---

export const CURRENCIES: Record<string, string> = {
  USD: '美元', CNY: '人民币', JPY: '日元', EUR: '欧元', GBP: '英镑', HKD: '港币', TWD: '新台币',
  KRW: '韩元', SGD: '新加坡元', AUD: '澳元', CAD: '加元', CHF: '瑞士法郎', NZD: '新西兰元',
  RUB: '卢布', THB: '泰铢', MYR: '林吉特', INR: '卢比', VND: '越南盾', PHP: '菲律宾比索',
  IDR: '印尼盾', MOP: '澳门元', SEK: '瑞典克朗', NOK: '挪威克朗', DKK: '丹麦克朗',
  PLN: '兹罗提', TRY: '土耳其里拉', BRL: '雷亚尔', MXN: '墨西哥比索', ZAR: '兰特', AED: '迪拉姆',
  SAR: '里亚尔', ILS: '谢克尔', CZK: '捷克克朗', HUF: '福林', UAH: '格里夫纳',
}

const CURRENCY_ALIASES: Record<string, string> = {
  美元: 'USD', 美金: 'USD', 刀: 'USD', 人民币: 'CNY', rmb: 'CNY', 元: 'CNY', 块: 'CNY', 块钱: 'CNY',
  日元: 'JPY', 日币: 'JPY', 日圆: 'JPY', 欧元: 'EUR', 英镑: 'GBP', 港币: 'HKD', 港元: 'HKD',
  台币: 'TWD', 新台币: 'TWD', 韩元: 'KRW', 韩币: 'KRW', 新加坡元: 'SGD', 新币: 'SGD', 澳元: 'AUD',
  澳币: 'AUD', 加元: 'CAD', 加币: 'CAD', 瑞士法郎: 'CHF', 法郎: 'CHF', 纽币: 'NZD', 新西兰元: 'NZD',
  卢布: 'RUB', 泰铢: 'THB', 林吉特: 'MYR', 卢比: 'INR', 越南盾: 'VND', 澳门元: 'MOP', 澳门币: 'MOP',
  dollar: 'USD', dollars: 'USD', euro: 'EUR', euros: 'EUR', yen: 'JPY', yuan: 'CNY', won: 'KRW',
}

const CURRENCY_SYMBOLS: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', '￥': 'CNY', '₩': 'KRW', '₽': 'RUB' }

// 按浏览器语言猜本地货币
const browserLanguage = (): string =>
  (globalThis as { navigator?: { language?: string } }).navigator?.language ?? 'zh-CN'

export function localCurrency(language = browserLanguage()): string {
  const lang = language.toLowerCase()
  if (lang === 'zh-tw' || lang.startsWith('zh-hant-tw')) return 'TWD'
  if (lang === 'zh-hk' || lang.startsWith('zh-hant-hk')) return 'HKD'
  if (lang === 'zh-mo') return 'MOP'
  if (lang === 'zh-sg') return 'SGD'
  if (lang.startsWith('zh')) return 'CNY'
  if (lang.startsWith('ja')) return 'JPY'
  if (lang.startsWith('ko')) return 'KRW'
  if (lang === 'en-gb') return 'GBP'
  if (lang === 'en-au') return 'AUD'
  if (lang === 'en-ca' || lang === 'fr-ca') return 'CAD'
  if (lang === 'en-in') return 'INR'
  if (/^(de|fr|it|es|nl|pt-pt|fi|el|sk|sl|et|lv|lt)/.test(lang)) return 'EUR'
  return 'USD'
}

// --- 解析 ---

export type Conversion =
  | {
      kind: 'unit'
      amount: number
      from: string // 单位显示写法
      to: string
      result: number
      explicit: boolean // 写了目标单位
    }
  | {
      kind: 'currency'
      amount: number
      from: string // 货币代码
      to: string
      explicit: boolean
    }

const SEPARATORS = ['in', 'to', 'into', 'as', '=', '->', '→', '换成', '换算成', '转换成', '转成', '转', '换', '等于', '是多少', '等于多少', '合']

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, '')

const lookupUnit = (text: string): UnitDef | null => {
  const raw = text.trim()
  // 数据单位的大小写有意义吗？这里不区分 Mb 和 MB，都当字节
  const id = UNIT_ALIASES[normalize(raw)] ?? UNIT_ALIASES[normalize(raw.replace(/^fl\s*oz$/i, 'floz'))]
  return id ? (UNIT_BY_ID.get(id) ?? null) : null
}

const lookupCurrency = (text: string): string | null => {
  const raw = text.trim()
  const upper = raw.toUpperCase()
  if (upper in CURRENCIES) return upper
  return CURRENCY_ALIASES[normalize(raw)] ?? CURRENCY_SYMBOLS[raw] ?? null
}

const AMOUNT = /^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?)/

// 把“单位 [分隔词] 单位”拆开：先试有分隔词的，再试紧挨着的（“美元人民币”这种不认）
function splitTarget(rest: string): { from: string; to: string | null }[] {
  const options: { from: string; to: string | null }[] = [{ from: rest, to: null }]
  const lower = rest.toLowerCase()
  for (const sep of SEPARATORS) {
    const isWord = /^[a-z]+$/.test(sep)
    const pattern = isWord ? new RegExp(`\\s+${sep}\\s+`, 'g') : new RegExp(`\\s*${sep.replace(/[-]/g, '\\-')}\\s*`, 'g')
    for (const m of lower.matchAll(pattern)) {
      const from = rest.slice(0, m.index)
      const to = rest.slice((m.index ?? 0) + m[0].length)
      if (from.trim() && to.trim()) options.push({ from, to })
    }
  }
  return options
}

function convertTemperature(value: number, from: string, to: string): number {
  const celsius = from === 'c' ? value : from === 'f' ? ((value - 32) * 5) / 9 : value - 273.15
  if (to === 'c') return celsius
  if (to === 'f') return (celsius * 9) / 5 + 32
  return celsius + 273.15
}

// 认出换算就返回，否则 null
export function parseConversion(input: string, homeCurrency = localCurrency()): Conversion | null {
  let text = input.trim()
  if (!text || text.length > 60) return null

  // 前置的货币符号：$100、€ 50
  let symbolCurrency: string | null = null
  const symbol = text[0]
  if (symbol in CURRENCY_SYMBOLS) {
    symbolCurrency = CURRENCY_SYMBOLS[symbol]
    text = text.slice(1).trim()
  }

  const m = AMOUNT.exec(text)
  if (!m || !m[1] || !/\d/.test(m[1])) return null
  const amount = Number(m[1].replace(/,/g, ''))
  if (!Number.isFinite(amount)) return null
  let rest = text.slice(m[1].length).trim()

  if (symbolCurrency) {
    // $100 或 $100 in cny
    if (!rest) return { kind: 'currency', amount, from: symbolCurrency, to: defaultCurrencyTarget(symbolCurrency, homeCurrency), explicit: false }
    rest = `${symbolCurrency} ${rest}`
  }
  if (!rest) return null

  for (const { from, to } of splitTarget(rest)) {
    const fromCurrency = lookupCurrency(from)
    if (fromCurrency) {
      if (to === null) {
        return { kind: 'currency', amount, from: fromCurrency, to: defaultCurrencyTarget(fromCurrency, homeCurrency), explicit: false }
      }
      const toCurrency = lookupCurrency(to)
      if (toCurrency) return { kind: 'currency', amount, from: fromCurrency, to: toCurrency, explicit: true }
      continue
    }
    const fromUnit = lookupUnit(from)
    if (!fromUnit) continue
    let toUnit: UnitDef | null
    if (to === null) {
      const target = DEFAULT_TARGET[fromUnit.id]
      if (!target) return null
      toUnit = UNIT_BY_ID.get(target) ?? null
    } else {
      toUnit = lookupUnit(to)
    }
    if (!toUnit || toUnit.category !== fromUnit.category) continue
    const result =
      fromUnit.category === 'temperature'
        ? convertTemperature(amount, fromUnit.id, toUnit.id)
        : (amount * fromUnit.factor) / toUnit.factor
    return { kind: 'unit', amount, from: fromUnit.label, to: toUnit.label, result, explicit: to !== null }
  }
  return null
}

function defaultCurrencyTarget(from: string, home: string): string {
  if (from !== home) return home
  return home === 'USD' ? 'EUR' : 'USD'
}

// 换算结果的数字：大数取整加千分位，小数保留够用的有效数字
export function formatAmount(value: number, currency = false): string {
  if (!Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  if (currency) {
    const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6
    return value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: abs >= 1 ? 2 : 0 })
  }
  if (abs !== 0 && (abs < 1e-6 || abs >= 1e15)) return value.toExponential(4)
  return Number(value.toPrecision(abs >= 1 ? 10 : 6)).toLocaleString('en-US', { maximumFractionDigits: 6 })
}

// 复制用的纯数字（不带千分位）
export function plainAmount(value: number, currency = false): string {
  return formatAmount(value, currency).replace(/,/g, '')
}
