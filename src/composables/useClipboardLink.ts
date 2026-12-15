import { onMounted, onUnmounted, ref } from 'vue'
import { clipboardLink } from '../utils/linkText'

// 打开新标签页时，剪贴板里如果正好是一个网址，就提示“打开刚复制的链接”。
// 同一个链接只提示一次：提示过、关掉或打开过都记下来，下一个新标签页不再出现。
// 读不到剪贴板（没有权限、页面没有焦点等）就什么也不显示。

const SEEN_KEY = 'dotab-clipboard-seen'

const readSeen = (): string | null => {
  try {
    return localStorage.getItem(SEEN_KEY)
  } catch {
    return null
  }
}

const writeSeen = (href: string) => {
  try {
    localStorage.setItem(SEEN_KEY, href)
  } catch {
    // 存不下也无所谓，最多再提示一次
  }
}

// 新标签页刚打开时焦点在地址栏，页面本身没有焦点，navigator.clipboard 会拒绝。
// 扩展有 clipboardRead 权限时，可以用一个不可见的输入框执行粘贴来读
const readByPaste = (): string | null => {
  const previous = document.activeElement as HTMLElement | null
  const area = document.createElement('textarea')
  area.setAttribute('aria-hidden', 'true')
  area.tabIndex = -1
  area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;'
  // 这次粘贴只是为了读文字，别让页面当成用户在粘贴（剪贴板里是图片时会直接打开识图）
  area.addEventListener('paste', (event) => event.stopPropagation())
  document.body.appendChild(area)
  try {
    area.focus({ preventScroll: true })
    const ok = document.execCommand('paste')
    return ok ? area.value : null
  } catch {
    return null
  } finally {
    area.remove()
    if (previous && previous !== document.body) previous.focus({ preventScroll: true })
  }
}

const readClipboard = async (): Promise<string | null> => {
  if (document.hasFocus() && navigator.clipboard?.readText) {
    try {
      return await navigator.clipboard.readText()
    } catch {
      // 换一种方式再试
    }
  }
  return readByPaste()
}

export function useClipboardLink() {
  const link = ref<string | null>(null)
  let done = false
  let reading = false

  const check = async () => {
    if (done || reading || document.visibilityState !== 'visible') return
    reading = true
    try {
      const text = await readClipboard()
      // 读不到就等页面拿到焦点时再试一次
      if (text === null) return
      done = true
      const href = clipboardLink(text)
      if (!href || readSeen() === href) return
      writeSeen(href)
      link.value = href
    } finally {
      reading = false
    }
  }

  const dismiss = () => {
    if (link.value) writeSeen(link.value)
    link.value = null
  }

  const onFocus = () => void check()
  const onVisible = () => {
    if (document.visibilityState === 'visible') void check()
  }

  onMounted(() => {
    void check()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
  })
  onUnmounted(() => {
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onVisible)
  })

  return { link, dismiss }
}
