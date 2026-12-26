export class InkError extends Error {
  constructor(code, path, message) {
    super(path + ': ' + message)
    this.code = code
    this.path = path
  }
}

export function assert(condition, path, message, code = 'INVALID_PROGRAM') {
  if (!condition) throw new InkError(code, path, message)
}

export function fields(value, keys, path) {
  assert(value && typeof value === 'object' && !Array.isArray(value), path, 'expected an object')
  const actual = Object.keys(value)
  assert(actual.length === keys.length && keys.every(key => Object.hasOwn(value, key)), path,
    'expected fields ' + keys.join(', '))
}

export function number(value, low, high, path) {
  assert(Number.isFinite(value) && value >= low && value <= high, path, 'outside [' + low + ', ' + high + ']')
}

export const v = name => ['var', name]
export const add = (a, b) => ['+', a, b]
export const sub = (a, b) => ['-', a, b]
export const mul = (a, b) => ['*', a, b]
export const sin = a => ['sin', a]
export const cos = a => ['cos', a]
export const tau = 2 * Math.PI

const abs = value => Math.max(Math.abs(value[0]), Math.abs(value[1]))
const maxBound = 1e7

function sum(a, b) {
  return [a[0] + b[0], a[1] + b[1]]
}

function difference(a, b) {
  return [a[0] - b[1], a[1] - b[0]]
}

function product(a, b) {
  const endpoints = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]]
  return [Math.min(...endpoints), Math.max(...endpoints)]
}

function waveRange(op, [low, high]) {
  if (high - low >= tau) return [-1, 1]
  const wave = Math[op]
  const peak = op === 'sin' ? Math.PI / 2 : 0
  const first = Math.ceil((low - peak) / Math.PI)
  const last = Math.floor((high - peak) / Math.PI)
  const values = [wave(low), wave(high)]
  for (let i = first; i <= last; i++) values.push(i % 2 === 0 ? 1 : -1)
  return [Math.min(...values), Math.max(...values)]
}

function constant(range) {
  return {range, slope: 0, curvature: 0}
}

function combine(op, a, b) {
  if (op === '*') {
    return {
      range: product(a.range, b.range),
      slope: a.slope * abs(b.range) + abs(a.range) * b.slope,
      curvature: a.curvature * abs(b.range) + 2 * a.slope * b.slope + abs(a.range) * b.curvature
    }
  }
  return {
    range: (op === '+' ? sum : difference)(a.range, b.range),
    slope: a.slope + b.slope,
    curvature: a.curvature + b.curvature
  }
}

// Returns a conservative enclosure and bounds on the first and second t derivatives.
export function inspect(expr, env, budget, path = 'expression', depth = 0) {
  assert(++budget.nodes <= budget.limit && depth <= 18, path, 'expression budget exceeded', 'WORK_LIMIT')
  if (typeof expr === 'number') {
    number(expr, -256, 256, path)
    return constant([expr, expr])
  }
  assert(Array.isArray(expr) && expr.length > 0, path, 'expected scalar expression')
  const [op, a, b, c] = expr
  const visit = (value, index, scope = env) => inspect(value, scope, budget, path + '.' + index, depth + 1)
  let result
  switch (op) {
    case 'var':
      assert(expr.length === 2 && typeof a === 'string' && env.has(a), path, 'undefined scalar variable')
      result = env.get(a)
      break
    case '+':
    case '-':
    case '*':
      assert(expr.length === 3, path, 'expected two operands')
      result = combine(op, visit(a, 1), visit(b, 2))
      break
    case 'sin':
    case 'cos': {
      assert(expr.length === 2, path, 'expected one operand')
      const operand = visit(a, 1)
      result = {
        range: waveRange(op, operand.range), slope: operand.slope,
        curvature: operand.slope ** 2 + operand.curvature
      }
      break
    }
    case 'sum': {
      assert(expr.length === 4 && Number.isInteger(a) && Number.isInteger(b) && a <= b &&
        a >= -8 && b <= 8 && !env.has('i'), path, 'invalid finite sum bounds or scope')
      result = constant([0, 0])
      for (let index = a; index <= b; index++) {
        const scope = new Map(env)
        scope.set('i', constant([index, index]))
        result = combine('+', result, visit(c, 3, scope))
      }
      break
    }
    default:
      throw new InkError('INVALID_PROGRAM', path, 'unknown scalar operator')
  }
  assert(abs(result.range) <= maxBound && result.slope <= maxBound && result.curvature <= maxBound,
    path, 'enclosure exceeds numeric budget', 'WORK_LIMIT')
  return result
}

// Only validated ASTs reach these closures. Finite sums are expanded once.
export function compile(expr, values) {
  if (typeof expr === 'number') return () => expr
  const [op, a, b, c] = expr
  if (op === 'var') return a === 't' ? t => t : () => values.get(a)
  if (op === 'sum') {
    const terms = []
    for (let index = a; index <= b; index++) {
      terms.push(compile(c, new Map([...values, ['i', index]])))
    }
    return t => terms.reduce((total, term) => total + term(t), 0)
  }
  const left = compile(a, values)
  if (op === 'sin' || op === 'cos') return t => Math[op](left(t))
  const right = compile(b, values)
  if (op === '+') return t => left(t) + right(t)
  if (op === '-') return t => left(t) - right(t)
  return t => left(t) * right(t)
}

// Forward-mode evaluation for a single real input, independent of interval bounds.
export function tangent(expr, values, variable) {
  if (typeof expr === 'number') return () => [expr, 0]
  const [op, a, b, c] = expr
  if (op === 'var') return t => [a === 't' ? t : values.get(a), Number(a === variable)]
  if (op === 'sum') {
    const terms = []
    for (let index = a; index <= b; index++) {
      terms.push(tangent(c, new Map([...values, ['i', index]]), variable === 'i' ? null : variable))
    }
    return t => {
      let value = 0
      let derivative = 0
      for (const term of terms) {
        const [component, sensitivity] = term(t)
        value += component
        derivative += sensitivity
      }
      return [value, derivative]
    }
  }
  const left = tangent(a, values, variable)
  if (op === 'sin' || op === 'cos') {
    return t => {
      const [x, dx] = left(t)
      return op === 'sin' ? [Math.sin(x), Math.cos(x) * dx] : [Math.cos(x), -Math.sin(x) * dx]
    }
  }
  const right = tangent(b, values, variable)
  return t => {
    const [x, dx] = left(t)
    const [y, dy] = right(t)
    if (op === '+') return [x + y, dx + dy]
    if (op === '-') return [x - y, dx - dy]
    return [x * y, dx * y + x * dy]
  }
}
