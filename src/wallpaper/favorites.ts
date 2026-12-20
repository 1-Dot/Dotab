// 新标签页这边的壁纸收藏：读写收藏列表，收藏时把正在显示的图放进缓存，以后轮到它不用再下载。
// 列表存在 chrome.storage.local，后台按它轮换；别的标签页改了这里跟着变。
import { computed, ref } from 'vue'
import {
  FAVORITES_MAX,
  WALLPAPER_CACHE,
  cacheUrl,
  parseFavorites,
  toFavorite,
  type FavoriteWallpaper,
  type WallpaperEntry,
} from '../model/wallpaper'
import { WALLPAPER_FAVORITES_KEY } from '../data/storageKeys'
import { onExternalChange, readJson, writeJson } from '../utils/storage'

export const favorites = ref<FavoriteWallpaper[]>([])
export const favoriteIds = computed(() => new Set(favorites.value.map((f) => f.id)))

let loaded = false
// 第一次用到时读一次，之后跟着别的标签页的修改走
export const loadFavorites = () => {
  if (loaded) return
  loaded = true
  favorites.value = parseFavorites(readJson(WALLPAPER_FAVORITES_KEY))
  onExternalChange((key, value) => {
    if (key === WALLPAPER_FAVORITES_KEY) favorites.value = parseFavorites(value)
  })
}

export const isFavorite = (id: string) => favoriteIds.value.has(id)

const save = (list: FavoriteWallpaper[]) => {
  favorites.value = list
  return writeJson(WALLPAPER_FAVORITES_KEY, list)
}

// 把这一页正在显示的图存进缓存（后台清缓存时不删收藏的）。拿不到就算了，轮到时后台再下载
const keepImage = async (id: string, src: string) => {
  if (typeof caches === 'undefined' || !src.startsWith('blob:')) return
  try {
    const cache = await caches.open(WALLPAPER_CACHE)
    if (await cache.match(cacheUrl(id))) return
    const blob = await (await fetch(src)).blob()
    await cache.put(cacheUrl(id), new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }))
  } catch {
    // 后台以后再下载
  }
}

// 收藏或取消收藏；src 是页面上这张图的地址（缓存里的 blob: 地址）
export const toggleFavorite = async (entry: WallpaperEntry, src = ''): Promise<boolean> => {
  loadFavorites()
  if (isFavorite(entry.id)) {
    await save(favorites.value.filter((f) => f.id !== entry.id))
    return false
  }
  const fav = toFavorite(entry)
  if (!fav) return false
  // 新收藏的排最前；太多时去掉最早收藏的
  await keepImage(entry.id, src)
  await save([fav, ...favorites.value].slice(0, FAVORITES_MAX))
  return true
}

export const removeFavorite = (id: string) => {
  loadFavorites()
  return save(favorites.value.filter((f) => f.id !== id))
}

// 设置里的缩略图：缓存里有就用缓存的，没有用原图地址
export const favoriteThumb = async (fav: FavoriteWallpaper): Promise<string> => {
  if (typeof caches !== 'undefined') {
    try {
      const response = await (await caches.open(WALLPAPER_CACHE)).match(cacheUrl(fav.id))
      if (response) return URL.createObjectURL(await response.blob())
    } catch {
      // 用原图地址
    }
  }
  return fav.remote
}

// 撤销取消收藏时整份放回去
export const setFavorites = (list: FavoriteWallpaper[]) => {
  loadFavorites()
  return save(parseFavorites(list))
}
