// 以前上传的背景、头像和图标是原图存的，有的好几 MB。升级后缩一次（之后上传的已经是缩过的），
// 只在缩完确实变小时才替换。整个过程只做一次，做完在这台电脑上记一笔。
import { LOCAL_KEYS, localGet, localSet } from '../data/storageKeys'
import { useSettingsStore, type BackgroundSetting } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { shrinkAvatar, shrinkBackground, shrinkIcon } from './imageResize'
import { readImage } from './imageStore'
import { isLocalImage } from '../model/imageRef'

const isDataImage = (value: string | undefined): value is string => !!value && value.startsWith('data:image/')

const shrinkIfSmaller = async (value: string, shrink: (blob: Blob) => Promise<string>, minLength: number) => {
  try {
    // 单独存的大图先读出来
    const dataUrl = await readImage(value)
    if (!isDataImage(dataUrl) || dataUrl.length < minLength) return null
    const blob = await (await fetch(dataUrl)).blob()
    const result = await shrink(blob)
    return result.length < dataUrl.length * 0.9 ? result : null
  } catch {
    return null
  }
}

export async function shrinkStoredImages(): Promise<void> {
  if (localGet(LOCAL_KEYS.imagesShrunk)) return
  const settingsStore = useSettingsStore()
  const shortcutsStore = useShortcutsStore()

  const original = {
    avatarUrl: settingsStore.avatarUrl,
    backgroundLight: settingsStore.backgroundLight.value,
    backgroundDark: settingsStore.backgroundDark.value,
  }
  const patch: Partial<{ avatarUrl: string; backgroundLight: BackgroundSetting; backgroundDark: BackgroundSetting }> = {}
  if (isLocalImage(settingsStore.avatarUrl)) {
    const smaller = await shrinkIfSmaller(settingsStore.avatarUrl, shrinkAvatar, 100 * 1024)
    if (smaller) patch.avatarUrl = smaller
  }
  // 浅色深色用同一张图时只缩一次
  const done = new Map<string, string | null>()
  for (const key of ['backgroundLight', 'backgroundDark'] as const) {
    const bg = settingsStore[key]
    if (bg.type !== 'image' || !isLocalImage(bg.value)) continue
    if (!done.has(bg.value)) done.set(bg.value, await shrinkIfSmaller(bg.value, shrinkBackground, 1.4 * 1024 * 1024))
    const smaller = done.get(bg.value)
    if (smaller) patch[key] = { ...bg, value: smaller }
  }
  // 缩的时候设置可能又改了：只换没被改过的
  if (settingsStore.avatarUrl !== original.avatarUrl) delete patch.avatarUrl
  if (settingsStore.backgroundLight.value !== original.backgroundLight) delete patch.backgroundLight
  if (settingsStore.backgroundDark.value !== original.backgroundDark) delete patch.backgroundDark
  if (Object.keys(patch).length && !(await settingsStore.applySettings(patch))) return

  const replaced = new Map<string, { from: string; to: string }>()
  for (const shortcut of shortcutsStore.shortcuts.slice()) {
    const icon = shortcut.customFavicon
    if (!isDataImage(icon)) continue
    const smaller = await shrinkIfSmaller(icon, shrinkIcon, 80 * 1024)
    if (smaller) replaced.set(shortcut.id, { from: icon, to: smaller })
  }
  if (replaced.size) {
    // 缩的时候列表可能又变了：按现在的列表换，只换图标没被改过的
    const next = shortcutsStore.shortcuts.map((s) => {
      const r = replaced.get(s.id)
      return r && s.customFavicon === r.from ? { ...s, customFavicon: r.to } : s
    })
    if (!(await shortcutsStore.replaceAll(next))) return
  }
  localSet(LOCAL_KEYS.imagesShrunk, '1')
}
