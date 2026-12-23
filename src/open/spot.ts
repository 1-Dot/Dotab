// 页面从哪里展开：你点的（或键盘选中的）那一块。
//
// 两种：
// - 快捷方式的图标：图标底板本身就是窗口，和手机桌面点开 App 一样
// - 别的（右键菜单和推荐里的一行、稍后读架子上的小图标、按钮）：照那一块的位置、大小、圆角铺一块
//   图标底板颜色的窗口，里面的小图标跟着走到正中
//
// 菜单、推荐列表点完就收起来，所以这一类当场就把样子记下来，之后原来的元素不在了也能播。

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export interface TileSpot {
  kind: 'tile'
  icon: HTMLElement // .shortcut-icon-container
}

export interface BoxSpot {
  kind: 'box'
  box: Box
  radius: string
  // 里面的小图标：复制件（样式都写在身上，挂到哪里都一样）和它现在的位置
  glyph: { el: HTMLElement; box: Box; limit: number } | null
}

export type Spot = TileSpot | BoxSpot

const boxOf = (el: Element): Box => {
  const { left, top, width, height } = el.getBoundingClientRect()
  return { left, top, width, height }
}

/** 在窗口里看得见 */
export const onScreen = (box: Box) =>
  box.width > 0 &&
  box.height > 0 &&
  box.top + box.height > 0 &&
  box.left + box.width > 0 &&
  box.top < window.innerHeight &&
  box.left < window.innerWidth

// 图片放大到原图的两倍就开始糊了；SVG 和文字放多大都清楚
const sharpLimit = (el: Element) =>
  el instanceof HTMLImageElement && !/\.svg(\?|$)|^data:image\/svg/i.test(el.src)
    ? Math.max(el.naturalWidth, 32) * 2
    : Infinity

// 小图标的样式多半写在“某某里面的 img”上，单独拿出来就没了，所以把看得见的几样抄到身上
const COPIED = [
  'color',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'objectFit',
  'borderRadius',
  'backgroundImage',
  'backgroundPosition',
  'backgroundRepeat',
  'backgroundSize',
] as const

const copyGlyph = (el: Element, box: Box) => {
  const look = getComputedStyle(el)
  const copy = el.cloneNode(true) as HTMLElement
  for (const name of COPIED) copy.style[name] = look[name]
  Object.assign(copy.style, {
    display: el instanceof HTMLImageElement || el instanceof SVGElement ? 'block' : 'grid',
    placeItems: 'center',
    boxSizing: 'border-box',
    flex: 'none',
    width: `${box.width}px`,
    height: `${box.height}px`,
    margin: '0',
    transition: 'none',
  })
  if (copy instanceof HTMLImageElement) copy.loading = 'eager'
  return copy
}

/** 从快捷方式展开。el 是快捷方式本身或它里面的图标 */
export const tileSpot = (el: Element | null | undefined): TileSpot | null => {
  const icon = el?.matches('.shortcut-icon-container') ? el : el?.querySelector('.shortcut-icon-container')
  return icon instanceof HTMLElement ? { kind: 'tile', icon } : null
}

/** 网格里某个快捷方式的图标；滚到窗口外面、不在网格里时是 null */
export const gridSpot = (id: string): TileSpot | null => {
  const cells = Array.from(document.querySelectorAll<HTMLElement>('.shortcuts-grid [data-shortcut-id]'))
  const spot = tileSpot(cells.find((cell) => cell.dataset.shortcutId === id))
  return spot && onScreen(boxOf(spot.icon)) ? spot : null
}

/**
 * 从别的一块展开。root 是点的那个元素；plate 是里面真正看得见的那一块（不写就是它自己）；glyph 是小图标。
 * 不在窗口里（或还没排好）时是 null，调用的地方照旧直接跳。
 */
export const boxSpot = (
  root: Element | null | undefined,
  { plate, glyph }: { plate?: string; glyph?: string } = {},
): BoxSpot | null => {
  const el = plate ? root?.querySelector(plate) : root
  if (!el) return null
  const box = boxOf(el)
  if (!onScreen(box)) return null
  const mark = glyph ? el.querySelector(glyph) : null
  const markBox = mark && boxOf(mark)
  return {
    kind: 'box',
    box,
    radius: getComputedStyle(el).borderRadius,
    glyph: mark && markBox?.width ? { el: copyGlyph(mark, markBox), box: markBox, limit: sharpLimit(mark) } : null,
  }
}
