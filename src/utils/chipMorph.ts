// 快捷方式拖到搜索框上松手：浮起的副本就地形变成站内搜索标签，不飞回格子。
// 图标的圆角方块一路长成标签的圆角矩形、颜色过渡成强调色，图标先淡出，标签的字后淡入；
// 图标下的名字跟着往标签那边带一点就淡掉。全程同一条先快后慢的曲线，没有回弹。
// 只用一层临时的副本做动画，真标签在这期间藏着，结束时换成真的，看起来是同一个东西。

export const CHIP_MORPH_DURATION = 420
const EASE = 'cubic-bezier(0.2, 0, 0, 1)'

interface Box {
  left: number
  top: number
  width: number
  height: number
}

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect()
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}

// 标签不受进场动画的缩放影响时的位置：用它在那一排里的布局位置算
export function chipLayoutBox(chip: HTMLElement): Box {
  const row = chip.offsetParent as HTMLElement | null
  const rowBox = row ? row.getBoundingClientRect() : { left: 0, top: 0 }
  return { left: rowBox.left + chip.offsetLeft, top: rowBox.top + chip.offsetTop, width: chip.offsetWidth, height: chip.offsetHeight }
}

const fixedAt = (el: HTMLElement, box: Box) => {
  Object.assign(el.style, {
    position: 'fixed',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    margin: '0',
    pointerEvents: 'none',
    zIndex: '1002',
    boxSizing: 'border-box',
  })
}

// ghostEl：浮起的副本（里面是一个快捷方式）；chip：要变成的那个真标签（此时藏着）。
// 返回一个在动画结束（或被打断）时完成的 Promise
// tilt：松手时副本还带着的倾斜角度（度），形变途中一起回正
// onPress：形变途中点了这个正在成形的标签（和点真标签一样，去掉它）。
// 形变层这时接着用退场的样子缩小淡出，不用等形变播完
export function playChipMorph(
  ghostEl: HTMLElement,
  chip: HTMLElement,
  tilt = 0,
  onPress?: () => void,
): Promise<void> {
  const icon = ghostEl.querySelector<HTMLElement>('.shortcut-icon-container')
  const name = ghostEl.querySelector<HTMLElement>('.shortcut-name')
  if (!icon || typeof icon.animate !== 'function') return Promise.resolve()

  // 倾斜时外接框会变大：按方块还原出它本身的大小，中心不变
  const bound = boxOf(icon)
  const rad = (tilt * Math.PI) / 180
  const k = Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad)) * (icon.offsetHeight / Math.max(1, icon.offsetWidth))
  const fw = bound.width / k
  const fh = fw * (icon.offsetHeight / Math.max(1, icon.offsetWidth))
  const from: Box = { left: bound.left + (bound.width - fw) / 2, top: bound.top + (bound.height - fh) / 2, width: fw, height: fh }
  const to = chipLayoutBox(chip)
  const iconStyle = getComputedStyle(icon)
  const chipStyle = getComputedStyle(chip)
  const layer: HTMLElement[] = []

  // 外壳：从图标方块长成标签
  const shell = document.createElement('div')
  fixedAt(shell, from)
  Object.assign(shell.style, {
    overflow: 'hidden',
    borderRadius: iconStyle.borderTopLeftRadius,
    backgroundColor: iconStyle.backgroundColor,
    boxShadow: iconStyle.boxShadow,
    border: `${iconStyle.borderTopWidth} solid ${iconStyle.borderTopColor}`,
  })
  shell.style.setProperty('corner-shape', chipStyle.getPropertyValue('corner-shape') || 'superellipse(1.5)')

  // 图标本身：留在外壳正中，缩小淡出。按图标方块本身的大小摆，再缩放到浮起时的大小
  const lift = from.width / Math.max(1, icon.offsetWidth)
  const iconFace = document.createElement('div')
  Object.assign(iconFace.style, {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: `${icon.offsetWidth}px`,
    height: `${icon.offsetHeight}px`,
    marginLeft: `${-icon.offsetWidth / 2}px`,
    marginTop: `${-icon.offsetHeight / 2}px`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  })
  // 图标里的图片、首字母靠快捷方式组件的样式定尺寸，挪出来以后那些样式够不着（会按图片原尺寸撑大），
  // 所以把算好的尺寸和样子直接写到副本上
  for (const child of Array.from(icon.children) as HTMLElement[]) {
    const copy = child.cloneNode(true) as HTMLElement
    const cs = getComputedStyle(child)
    const w = child.offsetWidth || parseFloat(cs.width) || 0
    const h = child.offsetHeight || parseFloat(cs.height) || 0
    Object.assign(copy.style, {
      width: `${w}px`,
      height: `${h}px`,
      flex: 'none',
      borderRadius: cs.borderTopLeftRadius,
      objectFit: cs.objectFit,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: `${h}px`,
      textAlign: 'center',
      color: cs.color,
    })
    copy.style.setProperty('corner-shape', cs.getPropertyValue('corner-shape'))
    iconFace.appendChild(copy)
  }
  shell.appendChild(iconFace)

  // 标签的样子：按最终大小摆在外壳正中，后半程淡入
  const chipFace = chip.cloneNode(true) as HTMLElement
  chipFace.classList.remove('is-morph-target')
  Object.assign(chipFace.style, {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: `${to.width}px`,
    height: `${to.height}px`,
    marginLeft: `${-to.width / 2}px`,
    marginTop: `${-to.height / 2}px`,
    transform: 'none',
    transition: 'none',
    opacity: '0',
    overflow: 'hidden',
    background: 'transparent',
  })
  shell.appendChild(chipFace)
  document.body.appendChild(shell)
  layer.push(shell)

  // 图标下的名字：单独一层，跟着往标签方向带一点就淡掉
  let nameLayer: HTMLElement | null = null
  if (name) {
    nameLayer = name.cloneNode(true) as HTMLElement
    const nameBox = boxOf(name)
    fixedAt(nameLayer, nameBox)
    const nameStyle = getComputedStyle(name)
    Object.assign(nameLayer.style, {
      font: nameStyle.font,
      color: nameStyle.color,
      textAlign: nameStyle.textAlign,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    })
    document.body.appendChild(nameLayer)
    layer.push(nameLayer)
  }

  const timing = { duration: CHIP_MORPH_DURATION, easing: EASE, fill: 'forwards' as const }
  const animations: Animation[] = []
  animations.push(
    shell.animate(
      [
        {
          left: `${from.left}px`,
          top: `${from.top}px`,
          width: `${from.width}px`,
          height: `${from.height}px`,
          borderRadius: iconStyle.borderTopLeftRadius,
          backgroundColor: iconStyle.backgroundColor,
          boxShadow: iconStyle.boxShadow,
          borderColor: iconStyle.borderTopColor,
          transform: `rotate(${tilt}deg)`,
        },
        {
          left: `${to.left}px`,
          top: `${to.top}px`,
          width: `${to.width}px`,
          height: `${to.height}px`,
          borderRadius: chipStyle.borderTopLeftRadius,
          backgroundColor: chipStyle.backgroundColor,
          boxShadow: 'none',
          borderColor: 'transparent',
          transform: 'rotate(0deg)',
        },
      ],
      timing,
    ),
  )
  // 图标在前 45% 里缩小淡出；字在后 55% 里淡入
  animations.push(
    iconFace.animate(
      [
        { opacity: 1, transform: `scale(${lift})` },
        { opacity: 0, transform: `scale(${lift * Math.min(1, to.height / from.height)})`, offset: 0.45 },
        { opacity: 0, transform: `scale(${lift * Math.min(1, to.height / from.height)})` },
      ],
      timing,
    ),
  )
  animations.push(chipFace.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], timing))
  if (nameLayer) {
    const dx = (to.left + to.width / 2 - (from.left + from.width / 2)) * 0.35
    const dy = (to.top + to.height / 2 - (from.top + from.height / 2)) * 0.35
    animations.push(
      nameLayer.animate(
        [
          { opacity: 1, transform: 'translate(0, 0)' },
          { opacity: 0, transform: `translate(${dx}px, ${dy}px)`, offset: 0.35 },
          { opacity: 0, transform: `translate(${dx}px, ${dy}px)` },
        ],
        timing,
      ),
    )
  }

  let cleanup = () => {}
  const result = new Promise<void>((resolve) => {
    let ended = false
    cleanup = () => {
      if (ended) return
      ended = true
      for (const el of layer) el.remove()
      resolve()
    }
    void Promise.all(animations.map((a) => a.finished.catch(() => undefined))).then(() => cleanup())
    // 标签页在后台时动画可能不走，兜底收掉
    setTimeout(() => cleanup(), CHIP_MORPH_DURATION + 200)
  })

  // 形变途中也能点：点下去就当场退场
  if (onPress) {
    shell.style.pointerEvents = 'auto'
    shell.style.cursor = 'pointer'
    shell.addEventListener(
      'click',
      () => {
        shell.style.pointerEvents = 'none'
        for (const a of animations) a.pause()
        nameLayer?.remove()
        onPress()
        shell
          // 停在当前形状上，用独立的 scale、translate 叠一层退场，不动形变本身的 transform
          .animate(
            [
              { opacity: 1, scale: '1', translate: '0 0' },
              { opacity: 0, scale: '0.6', translate: '-8px 0' },
            ],
            { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
          )
          .finished.then(
            () => cleanup(),
            () => cleanup(),
          )
      },
      { once: true },
    )
  }
  return result
}
