import { nextTick, type Ref } from 'vue'
import { locate, type SettingPage } from './types'

interface RevealOptions {
  pages: SettingPage[]
  pageId: Ref<SettingPage['id']>
  query: Ref<string>
  content: Ref<HTMLElement | null>
}

// 带到某一项：换到它那一栏，滚到看得见，底色亮一下强调色
export function usePaneReveal({ pages, pageId, query, content }: RevealOptions) {
  let target: string | null = null

  const settle = () => {
    // 换栏时旧的先淡出、新的再出来，旧的里面可能也有这一项，不算
    const el = content.value?.querySelector<HTMLElement>(`section:not(.section-leave-active) [data-setting="${target}"]`)
    if (!target || !el) return
    target = null
    el.scrollIntoView({ block: 'nearest' })
    const lit = 'color-mix(in srgb, var(--accent-color) 16%, var(--settings-card-bg))'
    el.animate?.([{ backgroundColor: lit }, { backgroundColor: lit, offset: 0.35 }, {}], { duration: 1200, easing: 'ease-out' })
  }

  const reveal = (id: string) => {
    const found = locate(pages, id)
    if (!found) return
    if (found.parent?.expander) found.parent.expander.open.value = true
    target = id
    query.value = ''
    pageId.value = found.page.id
    void nextTick(settle)
  }

  // 新的一栏出来时再找一次
  return { reveal, settle }
}
