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
  toggleFavorite,
} from '../wallpaper/favorites'
import { shownWallpaper } from '../wallpaper/page'
import type { SettingsForm } from './form'
import type { History } from './history'

// 收藏的壁纸：说明、缩略图和取消收藏
export function useFavoriteList(form: SettingsForm, history: History) {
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

  // 放回原来的位置
  const putBack = (fav: FavoriteWallpaper, index: number) => {
    if (favoriteIds.value.has(fav.id)) return
    const list = [...favorites.value]
    list.splice(Math.max(0, index), 0, fav)
    void setFavorites(list)
  }
  const takeOut = (fav: FavoriteWallpaper) => void removeFavorite(fav.id)

  // 取消收藏，返回这一步怎么撤
  const forget = (fav: FavoriteWallpaper) => {
    const index = favorites.value.findIndex((f) => f.id === fav.id)
    const step = { id: 'favorites-only', label: '取消收藏', undo: () => putBack(fav, index), redo: () => takeOut(fav) }
    takeOut(fav)
    history.record(step)
    return step
  }

  const remove = (fav: FavoriteWallpaper) => {
    const step = forget(fav)
    toastStore.show('已取消收藏', {
      actionLabel: '撤销',
      action: () => {
        step.undo()
        history.drop(step)
      },
    })
  }

  // 预览上的心形：收藏或取消收藏正在显示的那张
  const toggleShown = async () => {
    const shown = shownWallpaper.value
    if (!shown) return
    const old = favorites.value.find((f) => f.id === shown.entry.id)
    if (old) {
      forget(old)
      return
    }
    if (!(await toggleFavorite(shown.entry, shown.src))) return
    const added = favorites.value.find((f) => f.id === shown.entry.id)
    if (added) history.record({ id: 'background', label: '收藏', undo: () => takeOut(added), redo: () => putBack(added, 0) })
  }

  return { favorites, desc, thumbs, broken, remove, toggleShown: () => void toggleShown() }
}
