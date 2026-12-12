// 汇率：只在搜索框里出现货币换算时才取，取到后存在 localStorage，12 小时内不再请求。
// 请求里只有基准货币 USD，不带用户输入的任何内容。
// 主用 ExchangeRate-API 的免费接口（open.er-api.com，不需要 key，覆盖 160 多种货币），
// 取不到时退回 Frankfurter（欧洲央行数据，货币少一些）。

export interface RateTable {
  base: 'USD'
  rates: Record<string, number> // 1 USD = rates[X] X
  updatedAt: number // 数据本身的更新时间（毫秒）
  fetchedAt: number
  source: 'ExchangeRate-API' | 'Frankfurter'
}

const CACHE_KEY = 'dotab-rates'
const MAX_AGE = 12 * 60 * 60 * 1000

const readCache = (): RateTable | null => {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as RateTable
    return parsed && parsed.rates && typeof parsed.fetchedAt === 'number' ? parsed : null
  } catch {
    return null
  }
}

const writeCache = (table: RateTable) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(table))
  } catch {
    // 存不下就下次再取
  }
}

const fetchJson = async (url: string): Promise<unknown> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

async function fromExchangeRateApi(): Promise<RateTable> {
  const data = (await fetchJson('https://open.er-api.com/v6/latest/USD')) as {
    result?: string
    rates?: Record<string, number>
    time_last_update_unix?: number
  }
  if (data.result !== 'success' || !data.rates) throw new Error('bad response')
  return {
    base: 'USD',
    rates: data.rates,
    updatedAt: (data.time_last_update_unix ?? Date.now() / 1000) * 1000,
    fetchedAt: Date.now(),
    source: 'ExchangeRate-API',
  }
}

async function fromFrankfurter(): Promise<RateTable> {
  const data = (await fetchJson('https://api.frankfurter.app/latest?from=USD')) as {
    rates?: Record<string, number>
    date?: string
  }
  if (!data.rates) throw new Error('bad response')
  return {
    base: 'USD',
    rates: { ...data.rates, USD: 1 },
    updatedAt: data.date ? Date.parse(data.date) : Date.now(),
    fetchedAt: Date.now(),
    source: 'Frankfurter',
  }
}

let inflight: Promise<RateTable> | null = null

// 有新鲜缓存直接用；否则请求，失败时用旧缓存，连旧缓存也没有就抛错
export function loadRates(): Promise<RateTable> {
  const cached = readCache()
  if (cached && Date.now() - cached.fetchedAt < MAX_AGE) return Promise.resolve(cached)
  if (inflight) return inflight
  inflight = fromExchangeRateApi()
    .catch(() => fromFrankfurter())
    .then((table) => {
      writeCache(table)
      return table
    })
    .catch((error) => {
      if (cached) return cached
      throw error
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

export function cachedRates(): RateTable | null {
  return readCache()
}

// 换算；表里没有这种货币时返回 null
export function convertCurrency(table: RateTable, amount: number, from: string, to: string): number | null {
  const a = table.rates[from]
  const b = table.rates[to]
  if (!a || !b) return null
  return (amount / a) * b
}
