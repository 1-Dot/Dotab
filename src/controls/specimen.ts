// 把页面上一个真的控件复制成样张。
// 复制的是组件自己渲染出来的 DOM，外面每一层的壳也带着（不占地方），这样
// .add-shortcut-modal .circle-button 这种靠外层才生效的样式、外层给的变量都还在。
import { FORCED } from './states'

// 让哪个元素处在哪种状态。at 是里面的选择器，不写就是它自己
export interface Force {
  as: 'hover' | 'press' | 'focus'
  at?: string
}

export interface ShotOptions {
  force?: Force[]
  // 只管摆放：宽度、去掉固定定位之类。颜色、描边、圆角这些一律不在这里写
  style?: Record<string, string>
  // 给外面某一层补一个状态类（页面在拖着链接时加在网格上的那种）
  outer?: { at: string; add: string }
}

export interface Specimen {
  node: HTMLElement
  // 这个控件背后的底色
  surface: string
  // 没找到要改状态的元素
  missing: string[]
}

// 进场、离场动画的过渡类：复制时动画可能还没收尾，去掉就是停下来的样子
const TRANSITION = /-(enter|leave|appear)-(active|from|to)$/

const tidy = (el: Element) => {
  el.removeAttribute('id')
  for (const name of Array.from(el.classList)) if (TRANSITION.test(name)) el.classList.remove(name)
}

const add = (el: Element, ...names: (keyof typeof FORCED)[]) => el.classList.add(...names.map((n) => FORCED[n]))

// 和真的一样：悬停、按下时外面每一层也算悬停、按下；焦点只在自己身上，外面是 focus-within
const applyForce = (target: Element, as: Force['as']) => {
  if (as === 'focus') add(target, 'focus', 'focus-visible')
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (as === 'focus') add(el, 'focus-within')
    else add(el, 'hover')
    if (as === 'press') add(el, 'active')
  }
}

type Rgba = [number, number, number, number]

// 浏览器给出来的颜色只有这两种写法：rgb()/rgba()，和 color-mix 算出来的 color(srgb …)
export const parseCssColor = (value: string): Rgba | null => {
  const numbers = (value.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number)
  if (/^rgba?\(/.test(value) && numbers.length >= 3) {
    return [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1]
  }
  if (/^color\(srgb /.test(value) && numbers.length >= 3) {
    return [numbers[0] * 255, numbers[1] * 255, numbers[2] * 255, numbers[3] ?? 1]
  }
  return null
}

const over = (top: Rgba, below: Rgba): Rgba => {
  const mix = (i: 0 | 1 | 2) => top[i] * top[3] + below[i] * (1 - top[3])
  return [mix(0), mix(1), mix(2), 1]
}

// 从控件往外一层层找底色，半透明的叠起来，直到不透明为止
export const surfaceOf = (el: Element): string => {
  const layers: Rgba[] = []
  for (let p = el.parentElement; p; p = p.parentElement) {
    const color = parseCssColor(getComputedStyle(p).backgroundColor)
    if (!color || color[3] === 0) continue
    layers.push(color)
    if (color[3] >= 1) break
  }
  const base = layers.pop()
  if (!base) return ''
  const [r, g, b] = layers.reverse().reduce((below, top) => over(top, below), base)
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`
}

export const specimen = (el: HTMLElement, options: ShotOptions = {}): Specimen => {
  const copy = el.cloneNode(true) as HTMLElement
  tidy(copy)
  copy.querySelectorAll('*').forEach(tidy)

  // 外面的壳：只有标签、类和变量，display: contents 不产生盒子
  let top = copy
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const shell = p.cloneNode(false) as HTMLElement
    tidy(shell)
    if (options.outer && p.matches(options.outer.at)) shell.classList.add(options.outer.add)
    shell.style.setProperty('display', 'contents', 'important')
    shell.append(top)
    top = shell
  }

  for (const [name, value] of Object.entries(options.style ?? {})) copy.style.setProperty(name, value)

  const missing: string[] = []
  for (const { as, at } of options.force ?? []) {
    const target = at ? copy.querySelector(at) : copy
    if (target) applyForce(target, as)
    else missing.push(at!)
  }
  return { node: top, surface: surfaceOf(el), missing }
}
