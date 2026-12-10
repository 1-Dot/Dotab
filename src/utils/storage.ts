// 写入 localStorage。空间不够（QuotaExceededError）或被浏览器禁止时返回 false，不抛错。
export function trySetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value)
    return true
  } catch (error) {
    console.error(`Failed to save "${key}" to localStorage`, error)
    return false
  }
}

// 读取并解析 localStorage 里的 JSON，不存在或损坏时返回 undefined
export function readJson(key: string): unknown {
  const raw = localStorage.getItem(key)
  if (raw === null) return undefined
  try {
    return JSON.parse(raw)
  } catch (error) {
    console.error(`Failed to parse "${key}" from localStorage`, error)
    return undefined
  }
}
