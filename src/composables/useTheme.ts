import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import { ACCENT_VARIABLE_NAMES, accentVariables } from '../data/accents'

// 下次打开时在数据读出来之前就用上，避免先闪一下系统配色
export const THEME_HINT_KEY = 'dotab-theme-mode'

export function applyThemeHint() {
  try {
    const mode = localStorage.getItem(THEME_HINT_KEY)
    if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode
  } catch {
    // 读不到就跟随系统
  }
}

// 深浅色和强调色。设置对话框里没保存的选择也会实时预览
export function useTheme() {
  const settingsStore = useSettingsStore()
  const uiStore = useUiStore()

  const mql = window.matchMedia('(prefers-color-scheme: dark)')
  const systemDark = ref(mql.matches)
  const onChange = (e: MediaQueryListEvent) => {
    systemDark.value = e.matches
  }
  onMounted(() => mql.addEventListener('change', onChange))
  onUnmounted(() => mql.removeEventListener('change', onChange))

  const themeMode = computed(() => uiStore.themePreview?.themeMode ?? settingsStore.themeMode)
  const accent = computed(() => uiStore.themePreview?.accent ?? settingsStore.accent)
  const isDark = computed(() =>
    themeMode.value === 'system' ? systemDark.value : themeMode.value === 'dark',
  )

  watchEffect(() => {
    const root = document.documentElement
    if (themeMode.value === 'system') delete root.dataset.theme
    else root.dataset.theme = themeMode.value

    for (const name of ACCENT_VARIABLE_NAMES) root.style.removeProperty(name)
    for (const [name, value] of Object.entries(accentVariables(accent.value, isDark.value))) {
      root.style.setProperty(name, value)
    }
  })

  watchEffect(() => {
    try {
      localStorage.setItem(THEME_HINT_KEY, settingsStore.themeMode)
    } catch {
      // 只是加速用的提示，存不下没关系
    }
  })

  return { isDark }
}
