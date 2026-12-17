import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { ACCENT_VARIABLE_NAMES, AUTO_ACCENT, accentVariables } from '../data/accents'
import { autoAccent, useAutoAccent } from './useAutoAccent'
import { effectiveBackground } from '../wallpaper/page'
import { LOCAL_KEYS, localGet, localSet } from '../data/storageKeys'

// 下次打开时在数据读出来之前就用上，避免先闪一下系统配色
export const THEME_HINT_KEY = LOCAL_KEYS.themeHint

export function applyThemeHint() {
  // 读不到就跟随系统
  const mode = localGet(THEME_HINT_KEY)
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode
}

// 现在是不是深色（跟随系统时看系统设置）
export function useIsDark() {
  const settingsStore = useSettingsStore()
  const mql = window.matchMedia('(prefers-color-scheme: dark)')
  const systemDark = ref(mql.matches)
  const onChange = (e: MediaQueryListEvent) => {
    systemDark.value = e.matches
  }
  onMounted(() => mql.addEventListener('change', onChange))
  onUnmounted(() => mql.removeEventListener('change', onChange))
  return computed(() =>
    settingsStore.themeMode === 'system' ? systemDark.value : settingsStore.themeMode === 'dark',
  )
}

// 深浅色和强调色
export function useTheme() {
  const settingsStore = useSettingsStore()

  const themeMode = computed(() => settingsStore.themeMode)
  const accent = computed(() => settingsStore.accent)
  const isDark = useIsDark()

  // 跟随背景：用当前深浅色对应的那张背景取色
  useAutoAccent(
    computed(() => accent.value === AUTO_ACCENT),
    computed(() => effectiveBackground(isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight)),
  )

  watchEffect(() => {
    const root = document.documentElement
    if (themeMode.value === 'system') delete root.dataset.theme
    else root.dataset.theme = themeMode.value

    for (const name of ACCENT_VARIABLE_NAMES) root.style.removeProperty(name)
    for (const [name, value] of Object.entries(accentVariables(accent.value, isDark.value, autoAccent.value))) {
      root.style.setProperty(name, value)
    }
  })

  watchEffect(() => {
    // 只是加速用的提示，存不下没关系
    localSet(THEME_HINT_KEY, settingsStore.themeMode)
  })

  return { isDark }
}
