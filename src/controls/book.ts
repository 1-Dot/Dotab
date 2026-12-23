// 拍好的样张都收在这里，按目录的顺序排成一页。
import { CATALOG, type CatalogRow, type RowId } from './catalog'
import { specimen, type ShotOptions } from './specimen'

interface Shot {
  state: string
  // null：没找到这个控件
  node: HTMLElement | null
  surface: string
}

export class Book {
  readonly shots = new Map<RowId, Shot[]>()
  // 没拍成的，写在页面最上面，不悄悄少一格
  readonly problems: string[] = []

  put(row: RowId, state: string, el: Element | null | undefined, options?: ShotOptions) {
    const list = this.shots.get(row) ?? []
    this.shots.set(row, list)
    if (!(el instanceof HTMLElement)) {
      list.push({ state, node: null, surface: '' })
      this.problems.push(`${row}（${state}）没找到`)
      return
    }
    const { node, surface, missing } = specimen(el, options)
    for (const at of missing) this.problems.push(`${row}（${state}）里没有 ${at}`)
    list.push({ state, node, surface })
  }

  // 平时、悬停、按下、键盘聚焦这四格最常用
  states(
    row: RowId,
    el: Element | null | undefined,
    options: { at?: string; focusAt?: string; keyboard?: boolean; style?: Record<string, string> } = {},
  ) {
    const { at, style, focusAt = at, keyboard = true } = options
    this.put(row, '平时', el, { style })
    this.put(row, '悬停', el, { style, force: [{ as: 'hover', at }] })
    this.put(row, '按下', el, { style, force: [{ as: 'press', at }] })
    if (keyboard) this.put(row, '键盘聚焦', el, { style, force: [{ as: 'focus', at: focusAt }] })
  }
}

const make = (tag: string, className: string, text?: string) => {
  const el = document.createElement(tag)
  el.className = className
  if (text !== undefined) el.textContent = text
  return el
}

const drawRow = (row: CatalogRow, number: number, shots: Shot[]) => {
  const line = make('div', row.wide ? 'sheet-row is-wide' : 'sheet-row')
  line.dataset.row = row.id
  const name = make('div', 'sheet-name')
  name.append(make('b', '', String(number)), make('span', '', row.name))
  if (row.from) name.append(make('i', '', row.from))

  // 一行的底色取第一格的；同一行里背景不一样的格子自己带底色
  const band = make('div', 'sheet-cells')
  const ground = shots[0]?.surface ?? ''
  band.style.backgroundColor = ground
  for (const shot of shots) {
    const cell = make('div', 'sheet-cell')
    const holder = make('div', 'sheet-holder')
    if (shot.surface && shot.surface !== ground) {
      holder.classList.add('has-ground')
      holder.style.backgroundColor = shot.surface
    }
    holder.append(shot.node ?? make('span', 'sheet-missing', '没拍到'))
    cell.append(holder, make('span', 'sheet-state', shot.state))
    band.append(cell)
  }
  line.append(name, band)
  return line
}

export const drawBook = (book: Book, title: string): HTMLElement => {
  const page = make('main', 'sheet no-select')
  page.append(make('h2', 'sheet-title', title))
  if (book.problems.length) page.append(make('p', 'sheet-problems', `有 ${book.problems.length} 处没拍成：${book.problems.join('；')}`))
  let number = 0
  for (const section of CATALOG) {
    const group = make('section', 'sheet-group')
    group.dataset.part = section.part
    group.append(make('h3', 'sheet-section', section.title))
    for (const row of section.rows) group.append(drawRow(row, ++number, book.shots.get(row.id) ?? []))
    page.append(group)
  }
  return page
}
