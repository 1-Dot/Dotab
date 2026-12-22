// 右边的“智能”提示要用到的外部东西：汇率、现在几点、字符名称表。
// 认出是什么、回车和 Tab 做什么在 search/smartHint.ts；这里只管需要时去取、到点刷新
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { detectSmart, type Smart } from '../search/smartHint'
import { describeName, loadCharNames } from '../utils/charInfo'
import { parseConversion } from '../utils/convert'
import { cachedRates, loadRates, type RateTable } from '../utils/rates'

export interface SmartHintInput {
  text: Ref<string>
  enabled: Ref<boolean> // 有标签、组字中、预览推荐时不提示
  visible: Ref<boolean> // 输入框有焦点，提示看得见
  pasted: Ref<boolean>
  pastedLink: Ref<string | null>
  yieldToSuggest: () => boolean // 有补全或关键词时，时区让给它们
}

export function useSmartHint(input: SmartHintInput): Ref<Smart | null> {
  const rates = ref<RateTable | null>(cachedRates())
  const ratesFailed = ref(false)
  const now = ref(new Date())

  // 名称表第一次用到时才读，读好后让提示刷新
  const namesVersion = ref(0)
  let namesAsked = false
  const charName = (codePoints: number[]) => {
    void namesVersion.value
    const name = describeName(codePoints)
    if (name === null && !namesAsked) {
      namesAsked = true
      void loadCharNames().then((table) => {
        if (!table) namesAsked = false
        namesVersion.value++
      })
    }
    return { name, pending: namesAsked }
  }

  const smart = computed(() =>
    input.enabled.value
      ? detectSmart({
          query: input.text.value,
          pasted: input.pasted.value,
          rates: rates.value,
          ratesFailed: ratesFailed.value,
          now: now.value,
          pastedLink: input.pastedLink.value,
          yieldToSuggest: input.yieldToSuggest,
          charName,
        })
      : null,
  )

  // 汇率：第一次出现货币换算时才请求，失败了过半分钟允许再试
  let ratesAsked = false
  watch(
    () => smart.value?.kind === 'convert' && parseConversion(input.text.value)?.kind === 'currency',
    (needed) => {
      if (!needed || ratesAsked) return
      ratesAsked = true
      loadRates()
        .then((table) => {
          rates.value = table
          ratesFailed.value = false
        })
        .catch(() => {
          ratesFailed.value = true
          setTimeout(() => (ratesAsked = false), 30000)
        })
    },
  )

  // 时区：看得见时每 15 秒走一次
  let clock: ReturnType<typeof setInterval> | undefined
  watch(
    () => input.visible.value && smart.value?.kind === 'zone',
    (ticking) => {
      clearInterval(clock)
      if (!ticking) return
      now.value = new Date()
      clock = setInterval(() => (now.value = new Date()), 15000)
    },
  )
  onScopeDispose(() => clearInterval(clock))

  return smart
}
