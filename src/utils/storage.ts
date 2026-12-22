// 数据存在 chrome.storage.local。
//
// - 扩展里：启动时一次读进内存（initStorage），之后同步读、异步写。
//   chrome.storage.local 配合 unlimitedStorage 权限没有 localStorage 的 5MB 上限，
//   大图标和背景图不会再存不下。上传的背景图另外单独存，不跟设置放在一起（见 imageStore.ts）。
// - 第一次启动时把以前存在 localStorage 里的数据搬过去，搬完删掉旧的。
// - 开发模式（vite dev、单元测试）里没有 chrome.storage，直接用 localStorage。

// 开发模式和测试里 chrome 不存在
const chromeStorage = (): typeof chrome.storage | null => {
  const api = globalThis.chrome?.storage
  return api?.local ? api : null
}

const cache = new Map<string, unknown>()
let backend: 'chrome' | 'localStorage' = 'localStorage'
const listeners = new Set<(key: string, value: unknown) => void>()

const clone = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)))

const readLocalStorageJson = (key: string): unknown => {
  let raw: string | null
  try {
    raw = localStorage.getItem(key)
  } catch {
    return undefined
  }
  if (raw === null) return undefined
  try {
    return JSON.parse(raw)
  } catch (error) {
    console.error(`Failed to parse "${key}" from localStorage`, error)
    return undefined
  }
}

// 启动时调用一次，等它完成再挂载页面
export async function initStorage(keys: string[]): Promise<void> {
  const api = chromeStorage()
  if (!api) return
  backend = 'chrome'
  try {
    const stored = await api.local.get(keys)
    const legacy: Record<string, unknown> = {}
    for (const key of keys) {
      if (key in stored) {
        cache.set(key, stored[key])
        continue
      }
      const old = readLocalStorageJson(key)
      if (old !== undefined) {
        cache.set(key, old)
        legacy[key] = old
      }
    }
    if (Object.keys(legacy).length > 0) {
      await api.local.set(legacy)
      for (const key of Object.keys(legacy)) localStorage.removeItem(key)
    }
  } catch (error) {
    console.error('Failed to load data from chrome.storage', error)
  }

  // 别的新标签页改了数据时同步过来
  api.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return
    for (const [key, change] of Object.entries(changes)) {
      if (!keys.includes(key)) continue
      if (JSON.stringify(change.newValue) === JSON.stringify(cache.get(key))) continue
      cache.set(key, change.newValue)
      for (const listener of listeners) listener(key, clone(change.newValue))
    }
  })
}

// 读取保存的数据，不存在或损坏时返回 undefined
export function readJson(key: string): unknown {
  if (backend === 'chrome') return clone(cache.get(key))
  return readLocalStorageJson(key)
}

// 写入。空间不够或被浏览器拒绝时返回 false，不抛错
export async function writeJson(key: string, value: unknown): Promise<boolean> {
  const plain = clone(value)
  if (backend === 'chrome') {
    // 先更新缓存，这样自己写入触发的 onChanged 不会被当成别的标签页的修改
    const previous = cache.get(key)
    cache.set(key, plain)
    try {
      await chromeStorage()!.local.set({ [key]: plain })
      return true
    } catch (error) {
      if (cache.get(key) === plain) cache.set(key, previous)
      console.error(`Failed to save "${key}" to chrome.storage`, error)
      return false
    }
  }
  try {
    localStorage.setItem(key, JSON.stringify(plain))
    return true
  } catch (error) {
    console.error(`Failed to save "${key}" to localStorage`, error)
    return false
  }
}

// --- 不进内存的读写：单独存的大图这类，平时用不到、用时才读 ---
export async function readStored(key: string): Promise<unknown> {
  const api = chromeStorage()
  return api ? (await api.local.get([key]))[key] : readLocalStorageJson(key)
}

// 存不下时返回 false，不抛错
export async function writeStored(items: Record<string, unknown>): Promise<boolean> {
  try {
    const api = chromeStorage()
    if (api) await api.local.set(items)
    else for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (error) {
    console.error('Failed to write to storage', error)
    return false
  }
}

export async function removeStored(keys: string[]): Promise<void> {
  const api = chromeStorage()
  if (api) await api.local.remove(keys)
  else for (const key of keys) localStorage.removeItem(key)
}

// 存着哪些键。只列键、不读内容；浏览器不支持（Chrome 130 以前）时返回 null
export async function listStoredKeys(): Promise<string[] | null> {
  const api = chromeStorage()
  if (!api) return Object.keys(localStorage)
  const local = api.local as typeof api.local & { getKeys?: () => Promise<string[]> }
  return typeof local.getKeys === 'function' ? local.getKeys() : null
}

// 订阅其他标签页写入的变化
export function onExternalChange(listener: (key: string, value: unknown) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// 只给单元测试用：回到初始状态
export function resetStorageForTests() {
  cache.clear()
  listeners.clear()
  backend = 'localStorage'
}
