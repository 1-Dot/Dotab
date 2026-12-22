// 上传的大图单独存。
//
// 以前背景图直接以 data: 内容写在设置里，一份设置有好几 MB：开页面要整份读、整份复制，
// 改任何一个开关都要整份重写，再广播给每个开着的标签页。现在每张图自己一个键，设置里只留记号，
// 只有真的要用原图时才读它（柔化过的成品有缓存，平时打开页面用不到原图）。
//
// 搬的时候：先把原来的整份设置留底，再存图、读回来逐字对过，对上了才把设置里的换成记号；
// 哪一步不成都照旧用设置里原来的那份。
import { shallowReactive } from 'vue'
import { SETTINGS_KEY } from '../data/storageKeys'
import { IMAGE_PREFIX, isImageRef } from '../model/imageRef'
import { DEFAULT_AVATAR, defaultBackground, type SettingsState } from '../model/settings'
import { listStoredKeys, readJson, readStored, removeStored, writeJson, writeStored } from './storage'

// 比这短的图留在设置里：头像都在这以下，开页面时跟设置一起到，不用再读一次
const HEAVY = 128 * 1024
export const isHeavyImage = (value: string | undefined): value is string =>
  !!value && value.length > HEAVY && value.startsWith('data:image/')

// 搬之前的整份设置
export const SETTINGS_BACKUP_KEY = 'dotab-settings-before-images'
// 没有设置在用的图，从什么时候开始没人用的
const UNUSED_KEY = 'dotab-image-unused'
const DAY = 86_400_000
const UNUSED_KEEP = DAY
const BACKUP_KEEP = 30 * DAY

const refOf = async (dataUrl: string) => {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dataUrl))
  const hex = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
  return IMAGE_PREFIX + hex.slice(0, 32)
}

// 单独存好，返回记号。不大的图，或者没存成、读回来对不上，原样返回
export const saveImage = async (dataUrl: string): Promise<string> => {
  if (!isHeavyImage(dataUrl)) return dataUrl
  try {
    const ref = await refOf(dataUrl)
    if ((await readStored(ref)) === dataUrl) return ref
    if (!(await writeStored({ [ref]: dataUrl }))) return dataUrl
    return (await readStored(ref)) === dataUrl ? ref : dataUrl
  } catch {
    return dataUrl
  }
}

interface ImageFields {
  avatarUrl?: string
  backgroundLight?: SettingsState['backgroundLight']
  backgroundDark?: SettingsState['backgroundDark']
}

const imageValues = (s: ImageFields) => [s.avatarUrl, s.backgroundLight?.value, s.backgroundDark?.value]
export const hasHeavyImage = (s: ImageFields) => imageValues(s).some(isHeavyImage)

const mapImages = async <T extends ImageFields>(s: T, change: (value: string) => Promise<string>): Promise<T> => {
  const next = { ...s }
  if (s.avatarUrl !== undefined) next.avatarUrl = await change(s.avatarUrl)
  if (s.backgroundLight) next.backgroundLight = { ...s.backgroundLight, value: await change(s.backgroundLight.value) }
  if (s.backgroundDark) next.backgroundDark = { ...s.backgroundDark, value: await change(s.backgroundDark.value) }
  return next
}

// 设置（或要改的几项）里的大图换成记号
export const storeImages = <T extends ImageFields>(s: T): Promise<T> => mapImages(s, saveImage)

// 单独存的那份不见了：看看留底里有没有，有就补回去
const recoverImage = async (ref: string): Promise<string> => {
  const backup = (await readStored(SETTINGS_BACKUP_KEY)) as { settings?: ImageFields } | undefined
  for (const value of backup?.settings ? imageValues(backup.settings) : []) {
    if (isHeavyImage(value) && (await refOf(value)) === ref) {
      await writeStored({ [ref]: value })
      return value
    }
  }
  return ''
}

// 图的内容（data:）。不是记号的原样返回；哪里都找不到时返回空字符串
export const readImage = async (value: string): Promise<string> => {
  if (!isImageRef(value)) return value
  try {
    const stored = await readStored(value)
    return typeof stored === 'string' && stored ? stored : await recoverImage(value)
  } catch {
    return ''
  }
}

// --- 页面上用的地址 ---
const urls = shallowReactive(new Map<string, string>())
const loading = new Map<string, Promise<string>>()

const urlOf = async (ref: string) => {
  const data = await readImage(ref)
  if (!data) return ''
  try {
    // 几 MB 的 data: 放进样式和 img 里每次都要整串复制，换成 blob: 地址
    return URL.createObjectURL(await (await fetch(data)).blob())
  } catch {
    return data
  }
}

// 能直接用的地址。不是记号的原样返回
export const loadImageUrl = (value: string): Promise<string> => {
  if (!isImageRef(value)) return Promise.resolve(value)
  let task = loading.get(value)
  if (!task) {
    task = urlOf(value).then((url) => {
      urls.set(value, url)
      return url
    })
    loading.set(value, task)
  }
  return task
}

// 模板里用：还没读到时先是空的，读到了自动补上
export const imageUrl = (value: string): string => {
  if (!isImageRef(value)) return value
  const url = urls.get(value)
  if (url === undefined) void loadImageUrl(value)
  return url ?? ''
}

// 备份文件里要有图的内容，不能只有记号。找不到的图用默认的
export const inlineImages = async (settings: SettingsState): Promise<SettingsState> => {
  const full = await mapImages(settings, readImage)
  if (!full.avatarUrl) full.avatarUrl = DEFAULT_AVATAR
  for (const key of ['backgroundLight', 'backgroundDark'] as const) {
    if (full[key].type === 'image' && !full[key].value) full[key] = defaultBackground()
  }
  return full
}

// --- 搬旧数据和清理 ---
// 页面挂载前调用。设置里还直接写着大图时搬一次（一般只有升级后第一次打开），返回搬好的设置
export const moveImagesOut = async (settings: SettingsState): Promise<SettingsState> => {
  if (!hasHeavyImage(settings)) return settings
  try {
    if ((await readStored(SETTINGS_BACKUP_KEY)) === undefined) {
      const kept = await writeStored({ [SETTINGS_BACKUP_KEY]: { at: Date.now(), settings: readJson(SETTINGS_KEY) } })
      if (!kept) return settings
    }
    const moved = await storeImages(settings)
    return (await writeJson(SETTINGS_KEY, moved)) ? moved : settings
  } catch {
    return settings
  }
}

// 空闲时清理：没有设置在用的图，过一天再删（撤销换背景、撤销导入还要用）；
// 留底过 30 天、并且现在用着的图都读得出来，也删掉
export const cleanImages = async (now = Date.now()): Promise<void> => {
  try {
    const settings = (await readStored(SETTINGS_KEY)) as ImageFields | undefined
    if (!settings) return
    const used = new Set(imageValues(settings).filter(isImageRef))
    const keys = await listStoredKeys()
    if (!keys) return

    const since = ((await readStored(UNUSED_KEY)) ?? {}) as Record<string, number>
    const next: Record<string, number> = {}
    const gone: string[] = []
    for (const key of keys) {
      if (!isImageRef(key) || used.has(key)) continue
      const at = typeof since[key] === 'number' ? since[key] : now
      if (now - at > UNUSED_KEEP) gone.push(key)
      else next[key] = at
    }
    if (keys.includes(SETTINGS_BACKUP_KEY)) {
      const { at } = ((await readStored(SETTINGS_BACKUP_KEY)) ?? {}) as { at?: number }
      if (typeof at === 'number' && now - at > BACKUP_KEEP) {
        const stored = await Promise.all([...used].map((ref) => readStored(ref)))
        if (stored.every((value) => typeof value === 'string' && value)) gone.push(SETTINGS_BACKUP_KEY)
      }
    }
    if (gone.length) await removeStored(gone)
    if (JSON.stringify(next) !== JSON.stringify(since)) await writeStored({ [UNUSED_KEY]: next })
  } catch {
    // 下次再清
  }
}
