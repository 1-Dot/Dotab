import { onBeforeUnmount, onMounted, ref } from 'vue'
import { initialsOf } from '../utils/initials'

// 连着敲的几个字母，隔了这么久就重新算
const TYPE_PAUSE = 800

interface MenuKeyboardOptions {
  root: () => HTMLElement | null
  // 正拖着菜单里的一项
  busy: () => boolean
}

// 菜单开着时的键盘操作，和系统菜单一样：
// - 上下键走一项，到头绕回去；横着的一排（.action-row）算一站，进去以后左右键走。Home、End 到头尾
// - 回车或空格选中，Ctrl、Shift 跟着一起按就当按着它们点
// - 按字母跳到这个首字母的下一项（汉字按拼音），连着敲几个就按开头几个字找
// - 选中的那一项拿着焦点，看起来和悬停一样，这时鼠标下面那一项不亮；鼠标在菜单里一动就换回鼠标。
//   从鼠标换成键盘时，接着鼠标下面那一项走
// 没碰键盘时什么都不变，焦点也不动。Esc 在 useContextMenu 里
export function useMenuKeyboard({ root, busy }: MenuKeyboardOptions) {
  // 现在听键盘的
  const keyNav = ref(false)
  // 菜单拿走焦点之前焦点在哪儿，关掉时还回去
  let taken = false
  let before: Element | null = null
  let typed = ''
  let typedAt = 0

  const items = () =>
    Array.from(root()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []).filter(
      (item) => !item.classList.contains('tab-row-leave-active'),
    )

  const current = (): HTMLElement | null => {
    if (!keyNav.value) return root()?.querySelector<HTMLElement>('[role="menuitem"]:hover') ?? null
    return items().find((item) => item === document.activeElement) ?? null
  }

  // 只滚动装着它的那一列。scrollIntoView 会连菜单和页面一起滚，打开动画就走样了
  const reveal = (item: HTMLElement) => {
    const list = item.parentElement
    if (!list || list.scrollHeight <= list.clientHeight) return
    const row = item.getBoundingClientRect()
    const box = list.getBoundingClientRect()
    if (row.top < box.top) list.scrollTop -= box.top - row.top
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom
  }

  const go = (item: HTMLElement | undefined) => {
    if (!item) return
    if (!taken) {
      taken = true
      before = document.activeElement
    }
    keyNav.value = true
    item.focus({ preventScroll: true })
    reveal(item)
  }

  const giveBack = () => {
    if (!taken) return
    taken = false
    keyNav.value = false
    if (before instanceof HTMLElement && before.isConnected && before !== document.body) before.focus({ preventScroll: true })
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  const rowOf = (item: HTMLElement | null) => item?.closest('.action-row') ?? null

  const walk = (list: HTMLElement[], from: HTMLElement | null, step: 1 | -1) => {
    const index = from ? list.indexOf(from) : -1
    if (index === -1) return list[step === 1 ? 0 : list.length - 1]
    return list[(index + step + list.length) % list.length]
  }

  const upDown = (step: 1 | -1) => {
    const all = items()
    const inRow = (item: HTMLElement) => all.filter((other) => rowOf(other) && rowOf(other) === rowOf(item))
    const stop = (item: HTMLElement) => (rowOf(item) ? inRow(item)[0] : item)
    const now = current()
    go(walk(all.filter((item) => stop(item) === item), now && stop(now), step))
  }

  const leftRight = (step: 1 | -1) => {
    const now = current()
    const row = rowOf(now)
    if (row) go(walk(items().filter((item) => rowOf(item) === row), now, step))
  }

  const choose = (event: KeyboardEvent) => {
    const item = current()
    if (!item) return
    const { ctrlKey, shiftKey, altKey, metaKey } = event
    // 先把焦点还回去再点：点了以后要去搜索框、对话框的，由它们自己拿走
    giveBack()
    item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey, shiftKey, altKey, metaKey }))
  }

  const matches = (item: HTMLElement, query: string) => {
    const label = (item.getAttribute('aria-label') ?? item.textContent ?? '').trim()
    return label.toLowerCase().startsWith(query) || initialsOf(label).startsWith(query)
  }

  // 从 from 的下一项找起，绕一圈；stay 是从 from 自己找起
  const find = (query: string, from: HTMLElement | null, stay: boolean) => {
    const all = items()
    const start = from ? all.indexOf(from) + (stay ? 0 : 1) : 0
    return [...all.slice(start), ...all.slice(0, start)].find((item) => matches(item, query))
  }

  const typeTo = (char: string) => {
    const now = Date.now()
    if (now - typedAt > TYPE_PAUSE) typed = ''
    typedAt = now
    typed += char.toLowerCase()
    const from = current()
    // 同一个字母连着按是一个一个往下找；接不上的从这个字母重新来
    const more = new Set(typed).size > 1 ? find(typed, from, true) : undefined
    if (more) return go(more)
    typed = char.toLowerCase()
    go(find(typed, from, false))
  }

  const onKeydown = (event: KeyboardEvent) => {
    const { key } = event
    const pick = key === 'Enter' || key === ' '
    if ((event.ctrlKey || event.metaKey || event.altKey) && !pick) return
    const act: Record<string, () => void> = {
      ArrowDown: () => upDown(1),
      ArrowUp: () => upDown(-1),
      ArrowRight: () => leftRight(1),
      ArrowLeft: () => leftRight(-1),
      Home: () => go(items()[0]),
      End: () => go(items().at(-1)),
      // 焦点不跑到菜单后面去
      Tab: () => {},
      Enter: () => !event.repeat && choose(event),
      ' ': () => !event.repeat && choose(event),
    }
    const run = act[key] ?? ([...key].length === 1 ? () => typeTo(key) : null)
    if (!run) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!busy()) run()
  }

  // 排版变了浏览器也会补发鼠标事件，那种没有位移，不算
  const onMousemove = (event: MouseEvent) => {
    if (!keyNav.value || (!event.movementX && !event.movementY)) return
    const target = event.target
    if (target instanceof Element && root()?.contains(target) && target.closest('[role="menuitem"]')) keyNav.value = false
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown, true)
    window.addEventListener('mousemove', onMousemove, true)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown, true)
    window.removeEventListener('mousemove', onMousemove, true)
    // 焦点已经去了别处就不管
    const active = document.activeElement
    if (!active || active === document.body || root()?.contains(active)) giveBack()
  })

  return { keyNav, selectFirst: () => go(items()[0]) }
}
