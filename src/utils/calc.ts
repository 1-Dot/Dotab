// 搜索框里的四则运算。扩展页面不允许 eval，这里自己解析。
// 支持 + - * / ^（乘方）、× ÷ x、括号和小数；必须至少有一个运算符，单个数字不算。

const ALLOWED = /^[\d\s.+\-*/×÷xX^()]+$/
// 2024-12-11、12/11/2024 这种更像日期，不当算式
const DATE_LIKE = /^\d{1,4}([-/])\d{1,2}\1\d{1,4}$/
const HAS_OPERATOR = /\d\s*[+\-*/×÷xX^]\s*[\d(.]|\)\s*[+\-*/×÷xX^]/

type Token = { type: 'num'; value: number } | { type: 'op'; value: string }

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = []
  let i = 0
  while (i < input.length) {
    const ch = input[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (/[\d.]/.test(ch)) {
      let j = i
      while (j < input.length && /[\d.]/.test(input[j])) j++
      const text = input.slice(i, j)
      if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null
      tokens.push({ type: 'num', value: Number(text) })
      i = j
      continue
    }
    const op = ch === '×' || ch === 'x' || ch === 'X' ? '*' : ch === '÷' ? '/' : ch
    tokens.push({ type: 'op', value: op })
    i++
  }
  return tokens
}

// 递归下降：expr = term (('+'|'-') term)*；term = power (('*'|'/') power)*；
// power = unary ('^' power)?；unary = '-' unary | '+' unary | primary；primary = num | '(' expr ')'
function parse(tokens: Token[]): number | null {
  let pos = 0
  const peek = () => tokens[pos]
  const isOp = (value: string) => peek()?.type === 'op' && peek()!.value === value

  const primary = (): number | null => {
    const token = peek()
    if (!token) return null
    if (token.type === 'num') {
      pos++
      return token.value
    }
    if (token.value === '(') {
      pos++
      const value = expr()
      if (value === null || !isOp(')')) return null
      pos++
      return value
    }
    return null
  }

  const unary = (): number | null => {
    if (isOp('-')) {
      pos++
      const value = unary()
      return value === null ? null : -value
    }
    if (isOp('+')) {
      pos++
      return unary()
    }
    return primary()
  }

  const power = (): number | null => {
    const base = unary()
    if (base === null) return null
    if (isOp('^')) {
      pos++
      const exponent = power()
      return exponent === null ? null : Math.pow(base, exponent)
    }
    return base
  }

  const term = (): number | null => {
    let value = power()
    while (value !== null && (isOp('*') || isOp('/'))) {
      const op = peek()!.value
      pos++
      const right = power()
      if (right === null) return null
      value = op === '*' ? value * right : value / right
    }
    return value
  }

  const expr = (): number | null => {
    let value = term()
    while (value !== null && (isOp('+') || isOp('-'))) {
      const op = peek()!.value
      pos++
      const right = term()
      if (right === null) return null
      value = op === '+' ? value + right : value - right
    }
    return value
  }

  const result = expr()
  return pos === tokens.length ? result : null
}

// 是算式就返回结果文字，否则返回 null
export function evaluateExpression(input: string): string | null {
  const text = input.trim()
  if (!text || !ALLOWED.test(text) || !HAS_OPERATOR.test(text) || DATE_LIKE.test(text)) return null
  const tokens = tokenize(text)
  if (!tokens) return null
  const result = parse(tokens)
  if (result === null || !Number.isFinite(result)) return null
  return String(Number(result.toPrecision(12)))
}
