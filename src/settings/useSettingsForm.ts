import { nextTick, onUnmounted, reactive, watch } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { onPageHide } from '../utils/pageHide'
import { emptyForm, formOf, patchOf } from './form'

// 改了马上生效：攒 120 毫秒存一次，拖滑块、打字时不用每一下都存
const SAVE_DELAY = 120

// onFill：表单按存着的重新填过一遍
export function useSettingsForm(onFill: () => void) {
  const store = useSettingsStore()
  const form = reactive(emptyForm())
  let tracking = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> = Promise.resolve()

  // 按存着的设置填一遍，不算改动
  const fill = () => {
    tracking = false
    Object.assign(form, formOf(store.$state))
    onFill()
    void nextTick(() => {
      tracking = true
    })
  }

  const stopTimer = () => {
    clearTimeout(timer)
    timer = undefined
  }

  // 和存着的一样时返回 null
  const pending = () => {
    const patch = patchOf(form)
    return JSON.stringify(store.$state) === JSON.stringify({ ...store.$state, ...patch }) ? null : patch
  }

  // 马上存，等它存完
  const save = () => {
    stopTimer()
    const patch = pending()
    if (!patch) return saving
    saving = saving.then(async () => {
      // 存不下时设置已经退回去了，表单也跟着退回
      if (!(await store.applySettings(patch))) fill()
    })
    return saving
  }

  watch(
    form,
    () => {
      if (!tracking) return
      stopTimer()
      timer = setTimeout(save, SAVE_DELAY)
    },
    { deep: true },
  )

  // 开着设置时，别的标签页或同步改了设置：跟着换，不然这里再改一下会把那边改的盖回去
  watch(
    () => JSON.stringify(store.$state),
    () => {
      if (timer === undefined && pending()) fill()
    },
  )

  // 页面关掉或切走时还有没写下去的改动：马上同步放进 store 并开始写入（不排队，后面的同步推送才看得到）
  onUnmounted(
    onPageHide(() => {
      if (timer === undefined) return
      stopTimer()
      const patch = pending()
      if (patch) void store.applySettings(patch)
    }),
  )

  return { form, fill, save }
}
