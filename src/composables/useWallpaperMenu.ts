// 274 空白处右键：换一张壁纸、收藏正在显示的这张。
// 只在做得到时才有这两项：换一张要正用着会轮换的在线壁纸（聚焦、收藏轮换），收藏要正显示着在线壁纸
import { computed, watch } from 'vue'
import { isOnlineBackground } from '../model/settings'
import { creditOf, toFavorite } from '../model/wallpaper'
import { useSettingsStore } from '../stores/settings'
import { useToastStore } from '../stores/toast'
import { clipTitle } from '../model/readLater'
import { favoriteIds, favorites, loadFavorites, setFavorites, toggleFavorite } from '../wallpaper/favorites'
import { askWallpaper, canRotate, liveWallpaper, shownWallpaper } from '../wallpaper/page'
import { useIsDark } from './useTheme'

// 平时下一张早就备好了，马上换；这么久还没换上就是没拿到
const NEXT_TIMEOUT = 8000
let stopWaiting = () => {}

export function useWallpaperMenu() {
  const settingsStore = useSettingsStore()
  const toastStore = useToastStore()
  const isDark = useIsDark()
  loadFavorites()

  // 这一页正显示着的在线壁纸。现在的深浅色用的不是在线壁纸时没有
  const shown = computed(() => {
    const bg = isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight
    return isOnlineBackground(bg) ? shownWallpaper.value : null
  })

  const canChange = computed(() => {
    const live = liveWallpaper.value
    if (!shown.value || !live || !canRotate(live)) return false
    // 只在收藏里轮换：除了眼前这张还有别的才换得了
    return !live.favorite || favorites.value.some((f) => f.id !== shown.value!.entry.id)
  })
  const isFavorite = computed(() => !!shown.value && favoriteIds.value.has(shown.value.entry.id))
  const canFavorite = computed(() => !!shown.value && (isFavorite.value || !!toFavorite(shown.value.entry)))

  const changeWallpaper = () => {
    stopWaiting()
    const before = shownWallpaper.value?.entry.id
    const timer = setTimeout(() => {
      stopWaiting()
      toastStore.show('没拿到新的壁纸，先用着这张')
    }, NEXT_TIMEOUT)
    const unwatch = watch(
      () => shownWallpaper.value?.entry.id,
      (id) => id !== before && stopWaiting(),
      { flush: 'sync' },
    )
    stopWaiting = () => {
      clearTimeout(timer)
      unwatch()
    }
    askWallpaper('next')
  }

  const favoriteWallpaper = async () => {
    const target = shown.value
    if (!target) return
    const before = [...favorites.value]
    const { place } = creditOf(target.entry)
    const added = await toggleFavorite(target.entry, target.src)
    toastStore.show(added ? (place ? `已收藏“${clipTitle(place)}”` : '已收藏这张壁纸') : '已取消收藏', {
      actionLabel: '撤销',
      action: () => void setFavorites(before),
    })
  }

  return { canChange, canFavorite, isFavorite, changeWallpaper, favoriteWallpaper }
}
