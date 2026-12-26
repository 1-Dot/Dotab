import { watch } from 'vue'
import { flatten, setField, type FlatForm, type FormKey, type SettingsForm } from './form'
import type { History, Step } from './history'
import { allSettings, isShown, read, type SettingPage } from './types'

// 键盘调滑块、一下下点颜色，停下来不到这么久的算同一步
const BURST = 800

interface FormStep extends Step {
  before: Partial<FlatForm>
  after: Partial<FlatForm>
}

// 看着表单，每次改动记一步。一次改动可能动到几个字段（选必应：类型和来源），算一步
export function useFormHistory(
  form: SettingsForm,
  pages: SettingPage[],
  history: History,
  // 这一项还没改完（在等授权）：接下来的并进同一步
  unfinished: (id: string) => boolean,
) {
  let known = flatten(form)
  // 正在拖的滑块、开着的取色窗、正打着字的输入框：到松手、关掉、离开为止算一步
  let held = false
  let current: { step: FormStep; at: number; continuous: boolean } | null = null

  // 拖了一圈又回到原处，等于没改
  const dropIfSame = () => {
    if (!current) return
    const { step } = current
    if ((Object.keys(step.after) as FormKey[]).some((key) => step.after[key] !== step.before[key])) return
    history.drop(step)
    current = null
  }

  const write = (fields: Partial<FlatForm>) => {
    for (const [key, value] of Object.entries(fields)) setField(form, key as FormKey, value)
    known = flatten(form)
    current = null
  }

  // 同一个字段可能归好几项管（一张背景图，或者深浅各一张），认现在看得见的那项
  const ownerOf = (keys: FormKey[]) => {
    const owners = allSettings(pages).filter((item) => item.keys?.some((key) => keys.includes(key)))
    return owners.find(isShown) ?? owners[0]
  }

  watch(
    () => flatten(form),
    (now) => {
      const keys = (Object.keys(now) as FormKey[]).filter((key) => now[key] !== known[key])
      if (!keys.length) return
      const pick = (from: FlatForm) => Object.fromEntries(keys.map((key) => [key, from[key]])) as Partial<FlatForm>
      const before = pick(known)
      const after = pick(now)
      known = now
      const owner = ownerOf(keys)
      if (!owner) return

      const time = Date.now()
      const continuous = !!(owner.slider || owner.color)
      if (
        current &&
        current.step === history.last() &&
        current.step.id === owner.id &&
        (held || unfinished(owner.id) || (continuous && time - current.at < BURST))
      ) {
        const { step } = current
        step.before = { ...before, ...step.before }
        step.after = { ...step.after, ...after }
        current.at = time
        if (!held && !unfinished(owner.id)) dropIfSame()
        return
      }
      const step: FormStep = {
        id: owner.id,
        label: read(owner.title),
        before,
        after,
        undo: () => write(step.before),
        redo: () => write(step.after),
      }
      current = { step, at: time, continuous }
      history.record(step)
    },
  )

  return {
    // 表单按存着的重新填过：以前的步子对不上了，从头记
    restart: () => {
      known = flatten(form)
      current = null
      held = false
      history.clear()
    },
    hold: (on: boolean) => {
      if (held === on) return
      // 又一次拖动、又一次打字：和上一次分开算，除非是接连着调的
      if (on && current && !(current.continuous && Date.now() - current.at < BURST)) current = null
      held = on
      if (!on) dropIfSame()
    },
  }
}
