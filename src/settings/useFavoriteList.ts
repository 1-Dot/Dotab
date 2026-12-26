import { computed, onUnmounted, reactive, watch } from 'vue'
import type { FavoriteWallpaper } from '../model/wallpaper'
import { useToastStore } from '../stores/toast'
import {
  favoriteIds,
  favoriteThumb,
  favorites,
  loadFavorites,
  removeFavorite,
  setFavorites,
} from '../wallpaper/favorites'
import type { SettingsForm } from './form'

// 收藏的壁纸：说明、缩略图和取消收藏
export function useFavoriteList(form: SettingsForm) {
  const toastStore = useToastStore()
  loadFavorites()

  const desc = computed(() => {
    const n = favorites.value.length
    if (!n) return '还没有收藏。点右下角或上面的心形，把喜欢的壁纸收进来。'
    return form.wallpaperFavoritesOnly
      ? `每次打开新标签页从 ${n} 张收藏里换一张，不再去取新图。`
      : `收藏了 ${n} 张。打开后每次打开新标签页从里面换一张。`
  })

  // 缩略图：缓存里有的用缓存（blob: 地址，用完释放），没有的直接用原图地址
  const thumbs = reactive<Record<string, string>>({})
  const release = (id: string) => {
    const url = thumbs[id]
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
    delete thumbs[id]
  }
  watch(
    favorites,
    (list) => {
      const ids = new Set(list.map((fav) => fav.id))
      for (const id of Object.keys(thumbs)) if (!ids.has(id)) release(id)
      for (const fav of list) {
        if (fav.id in thumbs) continue
        thumbs[fav.id] = ''
        void favoriteThumb(fav).then((url) => {
          if (fav.id in thumbs) thumbs[fav.id] = url
          else if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        })
      }
    },
    { immediate: true },
  )
  onUnmounted(() => {
    for (const id of Object.keys(thumbs)) release(id)
  })

  // 缩略图加载不出来（断网、图片地址失效）的：显示地点文字
  const broken = reactive(new Set<string>())

  // 取消收藏，给一次撤销的机会（放回原来的位置）
  const remove = (fav: FavoriteWallpaper) => {
    const index = favorites.value.findIndex((f) => f.id === fav.id)
    void removeFavorite(fav.id)
    toastStore.show('已取消收藏', {
      actionLabel: '撤销',
      action: () => {
        if (favoriteIds.value.has(fav.id)) return
        const list = [...favorites.value]
        list.splice(Math.max(0, index), 0, fav)
        void setFavorites(list)
      },
    })
  }

  return { favorites, desc, thumbs, broken, remove }
}
