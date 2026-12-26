import { reactive, shallowRef, onMounted, onUnmounted, nextTick, type UnwrapRef } from 'vue'

interface ContextMenuState<T> {
  visible: boolean
  x: number
  y: number
  shortcut: T | null
  // 下方放不下、改在鼠标上方打开
  flipUp: boolean
  // 用键盘打开的（菜单键、Shift+F10），直接选中第一项
  byKeyboard: boolean
}

export function useContextMenu<T>() {
  const contextMenu = reactive<ContextMenuState<T>>({
    visible: false,
    x: 0,
    y: 0,
    shortcut: null, // Initializing with null for T | null is correct
    flipUp: false,
    byKeyboard: false,
  })
  // 最后按的是不是打开菜单的键。右键事件本身看不出来是鼠标还是键盘发的
  let menuKey = false

  // 靠近屏幕边缘和角落时不让菜单溢出：右边放不下就翻到鼠标左边，下面放不下就翻到鼠标上方，
  // 翻过去也放不下就贴着屏幕边挪进来。在播放打开动画之前定好位置，动画本身不变。
  const EDGE_MARGIN = 8
  const placeWithinViewport = (el: HTMLElement, cx: number, cy: number) => {
    // 先挪到左上角再量：贴着右边时可用宽度不够，菜单会被挤窄、文字折行，量出来的尺寸不对
    el.style.left = '0px'
    el.style.top = '0px'
    el.style.width = ''
    const rect = el.getBoundingClientRect()
    const w = rect.width
    const h = el.offsetHeight
    // 量好就把宽度定住：按下某一项时的缩放效果（外边距收放）会改变它撑开的宽度，
    // 不定住的话整个菜单会跟着窄 4px、其他项一起挪动
    el.style.width = `${w}px`
    const vw = window.innerWidth
    const vh = window.innerHeight
    let x = cx + 1
    let y = cy + 1
    let flipUp = false
    if (x + w > vw - EDGE_MARGIN) {
      x = cx - 1 - w >= EDGE_MARGIN ? cx - 1 - w : vw - EDGE_MARGIN - w
    }
    if (y + h > vh - EDGE_MARGIN) {
      if (cy - 1 - h >= EDGE_MARGIN) {
        y = cy - 1 - h
        flipUp = true
      } else {
        y = vh - EDGE_MARGIN - h
      }
    }
    x = Math.max(EDGE_MARGIN, x)
    y = Math.max(EDGE_MARGIN, y)
    contextMenu.x = x
    contextMenu.y = y
    contextMenu.flipUp = flipUp
    el.style.left = `${x}px`
    el.style.top = `${y}px`
  }

  const openContextMenu = (event: MouseEvent, item: T) => {
    contextMenu.x = event.clientX + 1;
    contextMenu.y = event.clientY + 1;
    contextMenu.flipUp = false;
    contextMenu.byKeyboard = menuKey;
    menuKey = false;
    contextMenu.visible = true;
    contextMenu.shortcut = item as UnwrapRef<T>;


    // 假设 cubicBezier 函数已在别处定义或从之前的代码中复制代码如下：
    // (请确保您已包含了之前版本中提供的 cubicBezier 函数定义)
    const cubicBezier = (t: number, p1x: number, p1y: number, p2x: number, p2y: number): number => {
      function A(aA1: number, aA2: number) { return 1.0 - 3.0 * aA2 + 3.0 * aA1; }
      function B(aA1: number, aA2: number) { return 3.0 * aA2 - 6.0 * aA1; }
      function C(aA1: number) { return 3.0 * aA1; }

      function calcBezier(aT: number, aA1: number, aA2: number) {
        return ((A(aA1, aA2) * aT + B(aA1, aA2)) * aT + C(aA1)) * aT;
      }

      function getSlope(aT: number, aA1: number, aA2: number) {
        return 3.0 * A(aA1, aA2) * aT * aT + 2.0 * B(aA1, aA2) * aT + C(aA1);
      }

      function newtonRaphsonIterate(aX: number, aGuessT: number, mX1: number, mX2: number) {
        for (let i = 0; i < 4; ++i) {
          const currentSlope = getSlope(aGuessT, mX1, mX2);
          if (currentSlope === 0.0) return aGuessT;
          const currentX = calcBezier(aGuessT, mX1, mX2) - aX;
          aGuessT -= currentX / currentSlope;
        }
        return aGuessT;
      }

      if (p1x === p1y && p2x === p2y) return t; // linear
      if (t === 0) return 0;
      if (t === 1) return 1;

      let aGuessT = t;
      aGuessT = newtonRaphsonIterate(t, aGuessT, p1x, p2x);
      return calcBezier(aGuessT, p1y, p2y);
    };


    nextTick(() => {
      const contextMenuElement = document.querySelector('.context-menu-content') as HTMLElement;
      if (contextMenuElement) {
        placeWithinViewport(contextMenuElement, event.clientX, event.clientY);

        const bezierP1x = 0.17;
        const bezierP1y = 0.84;
        const bezierP2x = 0.44;
        const bezierP2y = 1;

        // 定义坐标点的数据结构
        interface ICoordinate {
          value: number;
          unit: string;
        }

        interface IClipPathPoint {
          x: ICoordinate;
          y: ICoordinate;
        }

        // 动画阶段1的参数
        const durationPhase1 = 275; // ms
        const startTransformYPhase1 = -50; // px
        const endTransformYPhase1 = 0; // px

        const clipPathPhase1Start: IClipPathPoint[] = [
          { x: { value: -20, unit: '%' }, y: { value: -startTransformYPhase1, unit: 'px' } },
          { x: { value: 120, unit: '%' }, y: { value: -startTransformYPhase1, unit: 'px' } },
          { x: { value: 120, unit: '%' }, y: { value: 120, unit: '%' } },
          { x: { value: -20, unit: '%' }, y: { value: 120, unit: '%' } }
        ];

        // 阶段1的结束状态，同时也是阶段2的开始状态
        const clipPathPhase1End_Phase2Start: IClipPathPoint[] = [
          { x: { value: -20, unit: '%' }, y: { value: 0, unit: 'px' } }, // -0px 实际上是 0px
          { x: { value: 120, unit: '%' }, y: { value: 0, unit: 'px' } },
          { x: { value: 120, unit: '%' }, y: { value: 120, unit: '%' } },
          { x: { value: -20, unit: '%' }, y: { value: 120, unit: '%' } }
        ];

        // 动画阶段2的参数
        const durationPhase2 = 150; // ms (第二阶段线性动画的持续时间，可调整)
        // 阶段2的结束状态 (clip-path 的最终目标状态)
        const clipPathPhase2End: IClipPathPoint[] = [
          { x: { value: -20, unit: '%' }, y: { value: -10, unit: 'px' } },
          { x: { value: 120, unit: '%' }, y: { value: -10, unit: 'px' } },
          { x: { value: 120, unit: '%' }, y: { value: 120, unit: '%' } },
          { x: { value: -20, unit: '%' }, y: { value: 120, unit: '%' } }
        ];

        // 辅助函数：格式化 clip-path 字符串
        const formatClipPathToString = (points: IClipPathPoint[]): string =>
          `polygon(${points.map(p => `${p.x.value}${p.x.unit} ${p.y.value}${p.y.unit}`).join(', ')})`;

        // 辅助函数：插值 clip-path 点
        const interpolateClipPathPoints = (
          startPoints: IClipPathPoint[],
          endPoints: IClipPathPoint[],
          progress: number
        ): IClipPathPoint[] => {
          return startPoints.map((startPoint, index) => {
            const endPoint = endPoints[index];
            const currentXValue = startPoint.x.value + (endPoint.x.value - startPoint.x.value) * progress;
            const currentYValue = startPoint.y.value + (endPoint.y.value - startPoint.y.value) * progress;
            return {
              x: { value: currentXValue, unit: startPoint.x.unit }, // 单位保持不变
              y: { value: currentYValue, unit: startPoint.y.unit }  // 单位保持不变
            };
          });
        };


        // 1. 设置初始状态 (无过渡)
        contextMenuElement.style.transition = 'none';
        contextMenuElement.style.transform = `translateY(${startTransformYPhase1}px)`;
        contextMenuElement.style.clipPath = formatClipPathToString(clipPathPhase1Start);
        contextMenuElement.style.overflow = 'hidden';

        let startTimePhase1: number | null = null;

        // 动画阶段1：transformY 和 clipPath 使用贝塞尔曲线
        const animatePhase1 = (timestamp: number) => {
          if (!startTimePhase1) {
            startTimePhase1 = timestamp;
          }

          const elapsedTime = timestamp - startTimePhase1;
          const progress = Math.min(elapsedTime / durationPhase1, 1);
          const easedProgress = cubicBezier(progress, bezierP1x, bezierP1y, bezierP2x, bezierP2y);

          // 计算当前 transformY
          const currentTransformY = startTransformYPhase1 + (endTransformYPhase1 - startTransformYPhase1) * easedProgress;
          contextMenuElement.style.transform = `translateY(${currentTransformY}px)`;

          // 计算当前 clipPath
          const currentClipPoints = interpolateClipPathPoints(clipPathPhase1Start, clipPathPhase1End_Phase2Start, easedProgress);
          contextMenuElement.style.clipPath = formatClipPathToString(currentClipPoints);

          if (progress < 1) {
            requestAnimationFrame(animatePhase1);
          } else {
            // 阶段1结束，确保最终状态
            contextMenuElement.style.transform = `translateY(${endTransformYPhase1}px)`;
            contextMenuElement.style.clipPath = formatClipPathToString(clipPathPhase1End_Phase2Start);
            // 启动阶段2动画
            requestAnimationFrame(animatePhase2);
          }
        };

        let startTimePhase2: number | null = null;

        // 动画阶段2：仅 clipPath 进行线性动画
        const animatePhase2 = (timestamp: number) => {
          if (!startTimePhase2) {
            startTimePhase2 = timestamp;
          }

          const elapsedTime = timestamp - startTimePhase2;
          const progress = Math.min(elapsedTime / durationPhase2, 1);
          // 线性进度 (easedProgress = progress)

          // 计算当前 clipPath (从 Phase1End_Phase2Start 到 Phase2End)
          const currentClipPoints = interpolateClipPathPoints(clipPathPhase1End_Phase2Start, clipPathPhase2End, progress); // 使用线性 progress
          contextMenuElement.style.clipPath = formatClipPathToString(currentClipPoints);
          // transformY 保持在 endTransformYPhase1 (已在 animatePhase1 结束时设置)

          if (progress < 1) {
            requestAnimationFrame(animatePhase2);
          } else {
            // 阶段2结束，确保最终状态
            contextMenuElement.style.clipPath = formatClipPathToString(clipPathPhase2End);
            // 可选：清理，例如 contextMenuElement.style.overflow = 'visible';
          }
        };

        // 强制浏览器回流，以确保初始样式已应用
        void contextMenuElement.offsetHeight;

        // 启动动画阶段1
        requestAnimationFrame(animatePhase1);
      }
    });
  };

  const closeContextMenu = () => {
    contextMenu.visible = false
    contextMenu.shortcut = null
  }

  // Esc 关闭菜单；菜单开着时这次 Esc 只关菜单，不再传给搜索框、对话框等。别的键见 useMenuKeyboard
  const handleKeyDown = (event: KeyboardEvent) => {
    menuKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)
    if (event.key !== 'Escape' || !contextMenu.visible) return
    event.preventDefault()
    event.stopImmediatePropagation()
    closeContextMenu()
  }

  const handleClickOutside = (event: MouseEvent) => {
    menuKey = false
    if (contextMenu.visible) {
      // A more robust check could involve checking if event.target is outside the context menu element
      // For simplicity now, any click outside closes it if not handled by menu item click itself.
      const target = event.target as HTMLElement
      if (!target.closest('.context-menu-content')) {
        // Assuming context menu has this class
        closeContextMenu()
      }
    }
  }

  // --- 右键拖选：按住右键时菜单就出现，拖到某一项上松开就执行 ---
  // 菜单的打开方式和动画完全不变，只是 Windows 上菜单改在按下时出现（macOS 本来就是按下时出现）。
  // 原地按一下松开（几乎没移动）不会执行任何一项，菜单照常留着等你点。
  // 按住右键滑到某一项上时，这一项显示和左键按下一样的样式；在菜单项上直接右键点，等于左键点。
  const DRAG_SELECT_DISTANCE = 6
  // fromMenu：在已经打开的菜单上按下的右键
  let press: { x: number; y: number; travelled: number; fromMenu: boolean } | null = null
  // 按下时已经由这里打开了菜单，浏览器随后发出的那次右键事件要吞掉，免得重复打开或弹出系统菜单
  let swallowUntil = 0
  let pressedItem: HTMLElement | null = null
  // 右键正按在哪一个快捷方式上，松开就清空。Windows 上 :active 会一直留到松开；macOS 上右键事件在按下时就发出，
  // Chrome 随即收回 :active，所以靠它让两边一样
  const heldShortcut = shallowRef<T | null>(null)

  const MENU_ITEM = '.context-menu-content li'

  // 和左键按下时的 :active 一样的样式（ContextMenu 里 li:active 和 li.is-pressed 共用一套）
  const setPressed = (item: HTMLElement | null) => {
    if (pressedItem === item) return
    pressedItem?.classList.remove('is-pressed')
    pressedItem = item
    item?.classList.add('is-pressed')
  }

  const endPress = () => {
    press = null
    heldShortcut.value = null
    setPressed(null)
  }

  // 切到别的窗口后收不到松开的事件，先恢复原样
  const handleBlur = () => {
    heldShortcut.value = null
  }

  const itemAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>(MENU_ITEM) ?? null

  // 从页面上按下、刚打开菜单的那一次，要拖开一点距离才算选中，免得原地按一下误触
  const canSelect = (current: NonNullable<typeof press>) =>
    current.fromMenu || current.travelled >= DRAG_SELECT_DISTANCE

  const isEditable = (target: Element) =>
    !!target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')

  const handleRightMouseDown = (event: MouseEvent) => {
    if (event.button !== 2 || !event.isTrusted) return
    endPress()
    swallowUntil = 0
    const target = event.target
    if (!(target instanceof Element) || isEditable(target)) return
    // 在菜单上按右键：按住时显示按下的样式，松开时当成左键点
    if (target.closest('.context-menu-content')) {
      press = { x: event.clientX, y: event.clientY, travelled: 0, fromMenu: true }
      // 随后浏览器发出的右键事件（Windows 上在松开之后，那时菜单可能已经关了）不要再打开菜单
      swallowUntil = Number.POSITIVE_INFINITY
      setPressed(target.closest<HTMLElement>(MENU_ITEM))
      return
    }
    const init: MouseEventInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      button: 2,
      buttons: event.buttons,
      clientX: event.clientX,
      clientY: event.clientY,
      screenX: event.screenX,
      screenY: event.screenY,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
    }
    const start = { x: event.clientX, y: event.clientY, travelled: 0, fromMenu: false }
    swallowUntil = Number.POSITIVE_INFINITY
    // 等关掉旧菜单的那次更新做完，和平时右键一样重新生成菜单、从头播放打开动画
    void nextTick(() => {
      if (swallowUntil === 0) return
      target.dispatchEvent(new MouseEvent('contextmenu', init))
      if (contextMenu.visible) {
        press = start
        heldShortcut.value = contextMenu.shortcut as T | null
      } else {
        // 这里不归我们的菜单管（比如稍后读架、对话框里），交还给浏览器
        swallowUntil = 0
      }
    })
  }

  const handleRightMouseMove = (event: MouseEvent) => {
    if (!press) return
    // 右键已经在别处松开了（比如移出窗口后松开）
    if ((event.buttons & 2) === 0) {
      endPress()
      return
    }
    press.travelled = Math.max(press.travelled, Math.hypot(event.clientX - press.x, event.clientY - press.y))
    setPressed(contextMenu.visible && canSelect(press) ? itemAt(event.clientX, event.clientY) : null)
  }

  const handleRightMouseUp = (event: MouseEvent) => {
    if (event.button !== 2) return
    const current = press
    endPress()
    // Windows 在松开右键后才发出右键事件，再吞一小会儿
    if (swallowUntil) swallowUntil = performance.now() + 400
    if (!current || !contextMenu.visible) return
    current.travelled = Math.max(current.travelled, Math.hypot(event.clientX - current.x, event.clientY - current.y))
    if (!canSelect(current)) return
    const item = itemAt(event.clientX, event.clientY)
    if (!item) return
    item.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: event.clientX,
        clientY: event.clientY,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
      }),
    )
  }

  // 在菜单和触发元素以外的地方右键时关闭菜单
  const handleContextMenuOutside = (event: MouseEvent) => {
    if (event.isTrusted && performance.now() < swallowUntil) {
      event.preventDefault()
      event.stopImmediatePropagation()
      return
    }
    const target = event.target as HTMLElement
    // 菜单上的右键当成左键点（在松开时处理），不弹浏览器自己的菜单
    if (target instanceof Element && target.closest('.context-menu-content')) {
      event.preventDefault()
      return
    }
    if (
      contextMenu.visible &&
      !target.closest('.context-menu-trigger') &&
      !target.closest('.context-menu-content')
    ) {
      closeContextMenu()
    }
  }

  // 添加和移除时用同一个事件名和同一个函数，否则监听不会被移除
  onMounted(() => {
    window.addEventListener('mousedown', handleClickOutside, true)
    window.addEventListener('contextmenu', handleContextMenuOutside, true)
    window.addEventListener('mousedown', handleRightMouseDown)
    window.addEventListener('mousemove', handleRightMouseMove, true)
    window.addEventListener('mouseup', handleRightMouseUp, true)
    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('blur', handleBlur)
  })

  onUnmounted(() => {
    window.removeEventListener('mousedown', handleClickOutside, true)
    window.removeEventListener('contextmenu', handleContextMenuOutside, true)
    window.removeEventListener('mousedown', handleRightMouseDown)
    window.removeEventListener('mousemove', handleRightMouseMove, true)
    window.removeEventListener('mouseup', handleRightMouseUp, true)
    window.removeEventListener('keydown', handleKeyDown, true)
    window.removeEventListener('blur', handleBlur)
  })

  return {
    contextMenu,
    heldShortcut,
    openContextMenu,
    closeContextMenu,
  }
}
