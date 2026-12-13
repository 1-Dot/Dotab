// TransitionGroup 里要离开的一项：先固定在原来的位置脱离排版，
// 这样它原地淡出的同时，其他项马上平滑地补上空位（父元素需要 position: relative）
export function pinForLeave(el: Element) {
  const item = el as HTMLElement
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = item
  Object.assign(item.style, {
    position: 'absolute',
    left: `${offsetLeft}px`,
    top: `${offsetTop}px`,
    width: `${offsetWidth}px`,
    height: `${offsetHeight}px`,
    margin: '0',
  })
}
