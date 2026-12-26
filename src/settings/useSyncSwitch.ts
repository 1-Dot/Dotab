import { computed, ref } from 'vue'
import { syncAvailable, syncControls, syncEnabled, syncError, syncLastAt } from '../composables/useSync'

const timeText = (at: number) => {
  const date = new Date(at)
  const clock = { hour: '2-digit', minute: '2-digit' } as const
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('zh-CN', clock)
    : date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', ...clock })
}

export function useSyncSwitch() {
  const busy = ref(false)

  const set = async (on: boolean) => {
    if (!on) {
      void syncControls.disable?.()
      return
    }
    busy.value = true
    try {
      await syncControls.enable?.()
    } finally {
      busy.value = false
    }
  }

  const status = computed(() => {
    if (!syncAvailable) return { text: '只有作为扩展安装后才能同步。' }
    if (!syncEnabled.value) return null
    if (syncError.value) return { text: syncError.value, error: true }
    return syncLastAt.value ? { text: `上次同步：${timeText(syncLastAt.value)}` } : null
  })

  return {
    on: computed(() => syncEnabled.value || busy.value),
    disabled: computed(() => !syncAvailable || busy.value),
    status,
    set: (on: boolean) => void set(on),
  }
}
