// Separate reader for emitted LaTeX. This module neither loads scene ASTs nor calls their evaluator.
import {assert, fields, number, tau} from './ast.js'
import {hex, LIMITS} from './scene.js'
import {composite, rasterSize, rgb} from './raster.js'
import {checkPolygon, MAX_VERTICES} from './polygon.js'

function parsePairOrRegion(latex, region) {
  assert(typeof latex === 'string' && latex.length <= 130_000, 'equation', 'invalid expression length')
  const source = latex.replaceAll('\\cdot ', '*').replaceAll('\\sin', 'sin').replaceAll('\\cos', 'cos')
    .replaceAll('\\le ', '<=')
  const pattern = /(?:\d+(?:\.\d+)?|sin|cos|<=|[txy+*(),-])/y
  let cursor = 0
  let tokens = 0
  let token
  function next() {
    assert(++tokens <= 30_000, 'equation', 'too many tokens')
    if (cursor === source.length) {
      token = ''
      return
    }
    pattern.lastIndex = cursor
    const found = pattern.exec(source)
    assert(found, 'equation', 'unsupported token at ' + cursor)
    token = found[0]
    cursor = pattern.lastIndex
  }
  function take(expected) {
    assert(token === expected, 'equation', 'expected ' + expected)
    next()
  }
  const scalar = (f, degree = 0) => ({f, degree})
  const precedence = new Map([['+', 1], ['-', 1], ['*', 2]])
  function read(depth, minimum = 0) {
    assert(depth <= 64, 'equation', 'nesting budget exceeded')
    const first = token
    next()
    let node
    if (first === '(') {
      node = read(depth + 1)
      take(')')
    } else if (first === '-') {
      const value = read(depth + 1, 3)
      node = scalar((...args) => -value.f(...args), value.degree)
    } else if (first === 'sin' || first === 'cos') {
      assert(!region, 'equation', 'implicit ellipse requires a polynomial')
      take('(')
      const value = read(depth + 1)
      take(')')
      node = scalar(t => Math[first](value.f(t)))
    } else if (first === 't' && !region || (first === 'x' || first === 'y') && region) {
      node = scalar((x, y) => first === 'y' ? y : x, 1)
    } else {
      assert(/^\d/.test(first), 'equation', 'expected a scalar')
      const literal = Number(first)
      number(literal, 0, 10_000, 'equation literal')
      node = scalar(() => literal)
    }
    // A flat left-associative chain has constant parse nesting but used
    // to create one nested closure per operator. Keep the same arithmetic
    // order with an iterative list; nested right operands remain depth bounded.
    const firstNode = node
    const chain = []
    let degree = node.degree
    while (precedence.has(token) && precedence.get(token) >= minimum) {
      const op = token
      const binding = precedence.get(op)
      next()
      const right = read(depth + 1, binding + 1)
      degree = op === '*' ? degree + right.degree : Math.max(degree, right.degree)
      assert(!region || degree <= 2, 'equation', 'implicit ellipse must be quadratic')
      chain.push([op, right])
    }
    if (!chain.length) return node
    return scalar((...args) => {
      let value = firstNode.f(...args)
      for (const [op, right] of chain) {
        const nextValue = right.f(...args)
        if (op === '*') value *= nextValue
        else if (op === '+') value += nextValue
        else value -= nextValue
      }
      return value
    }, degree)
  }
  next()
  if (region) {
    const form = read(0)
    take('<=')
    take('1')
    assert(token === '' && form.degree === 2, 'equation', 'expected a quadratic inequality')
    return form.f
  }
  take('(')
  const x = read(0)
  take(',')
  const y = read(0)
  take(')')
  assert(token === '', 'equation', 'unexpected equation suffix')
  return [x.f, y.f]
}

// Derive coefficients from six evaluations of the polynomial. Positive definiteness
// and a positive completed-square level distinguish a closed ellipse.
function quadraticShape(f, screen) {
  const zero = f(0, 0)
  const a = (f(1, 0) + f(-1, 0)) / 2 - zero
  const c = (f(0, 1) + f(0, -1)) / 2 - zero
  const dx = (f(1, 0) - f(-1, 0)) / 2
  const dy = (f(0, 1) - f(0, -1)) / 2
  const b = (f(1, 1) - zero - a - c - dx - dy) / 2
  const det = a * c - b * b
  assert(Number.isFinite(det) && a > 0 && c > 0 && det > 1e-16, 'equation', 'expected a positive quadratic')
  const x = (b * dy - c * dx) / (2 * det)
  const y = (b * dx - a * dy) / (2 * det)
  const level = 1 - f(x, y)
  assert(Number.isFinite(level) && level > 0, 'equation', 'empty or invalid ellipse')
  const [cx, cy] = screen.point(x, y)
  const height = screen.sy * Math.sqrt(level * a / det)
  return {
    points: [[cx, cy - height], [cx, cy + height]],
    analytic: {cx, cy, a: a / (level * screen.sx ** 2), b: -b / (level * screen.sx * screen.sy),
      c: c / (level * screen.sy ** 2)}
  }
}

const polygonOperator = String.raw`\operatorname{polygon}(`

function polygonPoints(latex) {
  const literal = /\((-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\)([,)]?)/y
  literal.lastIndex = polygonOperator.length
  const points = []
  while (points.length < MAX_VERTICES) {
    const match = literal.exec(latex)
    assert(match, 'equation', 'expected a polygon vertex')
    points.push([Number(match[1]), Number(match[2])])
    if (match[3] === ')' && literal.lastIndex === latex.length) return checkPolygon(points, 10_000, 'equation')
    assert(match[3] === ',', 'equation', 'unexpected polygon text')
  }
  assert(false, 'equation', 'polygon vertex limit exceeded')
}

export function readEquations(document) {
  fields(document, ['version', 'viewport', 'paper', 'expressions'], 'export')
  assert(document.version === 1 && typeof document.paper === 'string' && hex.test(document.paper), 'export', 'invalid header')
  const {viewport, expressions} = document
  assert(Array.isArray(viewport) && viewport.length === 4, 'viewport', 'expected four bounds')
  viewport.forEach((bound, index) => number(bound, -256, 256, 'viewport.' + index))
  assert(viewport[1] - viewport[0] >= 1 && viewport[3] - viewport[2] >= 1, 'viewport', 'empty bounds')
  assert(Array.isArray(expressions) && expressions.length <= LIMITS.layers, 'export', 'too many rows')
  const seen = new Set()
  let length = 0
  // Direct callers can pass sparse arrays; visit every slot before rendering.
  return Array.from(expressions, row => {
    fields(row, ['id', 'latex', 'domain', 'color', 'mode', 'opacity', 'width'], 'row')
    assert(typeof row.id === 'string' && /^[a-z][a-z0-9_]{0,31}$/.test(row.id) && !seen.has(row.id),
      'row', 'invalid or duplicate identifier')
    seen.add(row.id)
    assert(typeof row.color === 'string' && hex.test(row.color) && ['line', 'fill'].includes(row.mode), 'row', 'invalid style')
    number(row.opacity, 0.01, 1, 'opacity')
    number(row.width, 0.015, 20, 'width')
    assert(typeof row.latex === 'string', 'equation', 'expected text')
    length += row.latex.length
    assert(length <= 2_000_000, 'export', 'equation text budget exceeded')
    if (row.domain === null) {
      assert(row.mode === 'fill', 'row', 'inequality requires a fill')
    } else {
      assert(Array.isArray(row.domain) && row.domain.length === 2 && row.domain[1] - row.domain[0] >= 1e-5 - 1e-12,
        'domain', 'invalid interval')
      row.domain.forEach(value => number(value, -tau - 1e-12, tau + 1e-12, 'domain'))
    }
    if (row.latex.startsWith(polygonOperator)) {
      assert(row.domain === null, 'equation', 'polygon has no parameter domain')
      return {...row, polygon: polygonPoints(row.latex)}
    }
    const fn = parsePairOrRegion(row.latex, row.domain === null)
    return {...row, fn}
  })
}

export function renderEquations(document, width = 128, height = width, aa = 2) {
  rasterSize(width, height, aa)
  const rows = readEquations(document)
  const [left, right, bottom, top] = document.viewport
  const sx = width * aa / (right - left)
  const sy = height * aa / (top - bottom)
  const screen = {sx, sy, point: (x, y) => [(x - left) * sx, (top - y) * sy]}
  const shapes = rows.map(row => {
    const style = {color: rgb(row.color), opacity: row.opacity, stroke: row.mode === 'line' ? row.width * Math.min(sx, sy) : 0}
    if (row.polygon) return {points: row.polygon.map(point => screen.point(...point)), ...style}
    if (row.domain === null) return {...quadraticShape(row.fn, screen), ...style}
    const [min, max] = row.domain
    const steps = 448
    const points = Array.from({length: steps + 1}, (_, index) => {
      const t = index === steps ? max : min + (max - min) * index / steps
      const [x, y] = row.fn.map(fn => fn(t))
      number(x, -1e7, 1e7, 'x')
      number(y, -1e7, 1e7, 'y')
      return screen.point(x, y)
    })
    return {points, ...style}
  })
  return composite(shapes, width, height, aa, rgb(document.paper))
}
