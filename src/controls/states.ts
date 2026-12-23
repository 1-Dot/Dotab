// 让“悬停、按下、键盘聚焦”不用鼠标也能一直显示。
// 样式里写的是 :hover、:active、:focus-visible，这里在样式表读进来以后，把每一处改成
// :is(:hover, .sg-hover) 这样：真的悬停照旧有效，加上类也有效。就地改，先后顺序和优先级都不变，
// 所以看到的就是组件自己的样式，不是照着抄的一份。

export const FORCED = {
  hover: 'sg-hover',
  active: 'sg-active',
  focus: 'sg-focus',
  'focus-visible': 'sg-focus-visible',
  'focus-within': 'sg-focus-within',
} as const

type Pseudo = keyof typeof FORCED

const PSEUDO = /:(hover|active|focus-visible|focus-within|focus)(?![\w-])/g

export const forceable = (selector: string): string =>
  selector.replace(PSEUDO, (match, name: Pseudo) => `:is(${match}, .${FORCED[name]})`)

const needs = (selector: string) => selector.search(PSEUDO) >= 0

interface RuleLike {
  selectorText?: string
  cssRules?: ArrayLike<RuleLike>
}

const openRules = (rules: ArrayLike<RuleLike>, failed: string[]) => {
  for (const rule of Array.from(rules)) {
    const selector = rule.selectorText
    // 已经改过的不再改
    if (selector && needs(selector) && !selector.includes('.sg-')) {
      rule.selectorText = forceable(selector)
      // 浏览器不认改过的选择器时会保持原样，不报错，所以要核对
      if (!rule.selectorText?.includes('.sg-')) failed.push(selector)
    }
    // @media、@supports 里面的
    if (rule.cssRules?.length) openRules(rule.cssRules, failed)
  }
}

// 改这一页里的所有样式表，返回没改成的选择器
export const openStates = (doc: Document = document): string[] => {
  const failed: string[] = []
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      openRules(sheet.cssRules as unknown as ArrayLike<RuleLike>, failed)
    } catch {
      failed.push(sheet.href ?? '一份读不到的样式表')
    }
  }
  return failed
}
