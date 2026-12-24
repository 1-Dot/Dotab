// 后台脚本：把接下来要显示的壁纸提前做成成品（模糊、底色都做好），打开新标签页时直接铺上。
// 做法（窗口多大、深浅色、滑块）是新标签页记下的，见 page.ts 的 rememberRecipe。
import {
  WALLPAPER_CACHE,
  cacheUrl,
  favoriteEntry,
  parseEntry,
  parseFavorites,
  parseRecent,
  type WallpaperEntry,
} from '../model/wallpaper'
import {
  BACKDROP_RECIPE_KEY,
  SETTINGS_KEY,
  WALLPAPER_FAVORITES_KEY,
  WALLPAPER_KEY,
  WALLPAPER_RECENT_KEY,
  WALLPAPER_STATE_KEY,
} from '../data/storageKeys'
import { createBlobComposer, type BackdropRecipe } from './compose'
import {
  encodeBackdrop,
  hasBackdrop,
  isWallpaperImageKey,
  parseRecipe,
  pruneBackdrops,
  saveBackdrop,
  wallpaperImageKey,
} from './backdropStore'

interface Upcoming {
  entries: WallpaperEntry[]
  recipe: BackdropRecipe | null
  // 跟着系统换深浅色
  followsSystem: boolean
  // 收藏的，和最近显示过、还能翻回去的：成品留着，翻到时直接铺上
  keptKeys: Set<string>
}

// 现在这张（下一页要用的）、排着队的，按先后
const readUpcoming = async (): Promise<Upcoming> => {
  const stored = await chrome.storage.local.get([
    SETTINGS_KEY,
    WALLPAPER_KEY,
    WALLPAPER_STATE_KEY,
    WALLPAPER_FAVORITES_KEY,
    WALLPAPER_RECENT_KEY,
    BACKDROP_RECIPE_KEY,
  ])
  const settings = (stored[SETTINGS_KEY] ?? {}) as Record<string, unknown>
  const state = (stored[WALLPAPER_STATE_KEY] ?? {}) as { queue?: unknown; favoriteBag?: unknown }
  const favorites = parseFavorites(stored[WALLPAPER_FAVORITES_KEY])
  const queue = Array.isArray(state.queue) ? state.queue : []
  // 收藏轮换时，这一轮的下一张（图还没下载的话先跳过）
  const nextFavorite =
    settings.wallpaperFavoritesOnly === true && Array.isArray(state.favoriteBag)
      ? favorites.find((f) => f.id === (state.favoriteBag as unknown[])[0])
      : undefined
  const entries = [stored[WALLPAPER_KEY], ...queue, nextFavorite && favoriteEntry(nextFavorite, true)]
    .map(parseEntry)
    .filter((e): e is WallpaperEntry => !!e?.cached)
  return {
    entries,
    // 没开柔化就不用做
    recipe: settings.backgroundOverlay === false ? null : parseRecipe(stored[BACKDROP_RECIPE_KEY]),
    followsSystem: settings.themeMode === undefined || settings.themeMode === 'system',
    keptKeys: new Set([...favorites, ...parseRecent(stored[WALLPAPER_RECENT_KEY])].map((e) => wallpaperImageKey(e.id))),
  }
}

const prepareOne = async (entry: WallpaperEntry, recipes: BackdropRecipe[]) => {
  const key = wallpaperImageKey(entry.id)
  const missing: BackdropRecipe[] = []
  for (const recipe of recipes) if (!(await hasBackdrop(key, recipe))) missing.push(recipe)
  if (!missing.length) return
  const image = await (await caches.open(WALLPAPER_CACHE)).match(cacheUrl(entry.id))
  if (!image) return
  const blob = await image.blob()
  const composer = createBlobComposer()
  try {
    for (const recipe of missing) {
      const { canvas, meta } = await composer.compose(key, blob, recipe)
      await saveBackdrop(key, recipe, await encodeBackdrop(canvas), meta)
    }
  } finally {
    composer.close()
  }
}

const prepareAll = async () => {
  const { entries, recipe, followsSystem, keptKeys } = await readUpcoming()
  if (recipe && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
    for (const entry of entries) {
      // 必应一张用一整天，跟着系统换深浅色时两种都备好；别的每页一张，只备现在这种
      const both = followsSystem && entry.source === 'bing' && !entry.favorite
      await prepareOne(entry, both ? [recipe, { ...recipe, dark: !recipe.dark }] : [recipe]).catch(() => undefined)
    }
  }
  // 没收藏、也翻不回去了的不会再出现，成品也不留
  await pruneBackdrops(
    entries.map((e) => wallpaperImageKey(e.id)),
    (key) => isWallpaperImageKey(key) && !keptKeys.has(key),
  )
}

let timer: ReturnType<typeof setTimeout> | undefined
let running: Promise<void> | null = null
let again = false

const start = () => {
  if (running) {
    again = true
    return
  }
  running = prepareAll()
    .catch(() => undefined)
    .then(() => {
      running = null
      if (!again) return
      again = false
      start()
    })
}

// 过一会儿开始准备。刚打开一页时等它的入场动画播完再做，不和它抢处理器
export const schedulePrepare = (delay = 0) => {
  clearTimeout(timer)
  timer = setTimeout(start, delay)
}
