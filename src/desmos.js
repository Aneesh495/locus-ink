import {validate} from './scene.js'

const num = value => String(Number(value.toFixed(12))).includes('e')
  ? value.toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : String(Number(value.toFixed(12)))

function binary(op, left, right) {
  return '(' + left + (op === '*' ? '\\cdot ' : op) + right + ')'
}

function latex(expr, values) {
  if (typeof expr === 'number') return num(expr)
  const [op, a, b, c] = expr
  if (op === 'var') return values.has(a) ? num(values.get(a)) : a
  if (op === 'cos' || op === 'sin') return '\\' + op + '(' + latex(a, values) + ')'
  if (op === 'sum') {
    const terms = []
    for (let index = a; index <= b; index++) terms.push(latex(c, new Map([...values, ['i', index]])))
    return terms.length === 1 ? terms[0] : '(' + terms.join('+') + ')'
  }
  return binary(op, latex(a, values), latex(b, values))
}

function linear(x, y, a, b) {
  return binary('+', binary('*', num(a), x), binary('*', num(b), y))
}

export function equation(entry, values) {
  const [exprX, exprY] = entry.layer.equations
  const {rotation, offset: [ox, oy], scale: [sx, sy]} = entry.layer.transform
  const s = Math.sin(rotation)
  const c = Math.cos(rotation)
  if (entry.layer.kind === 'ellipse') {
    const [rx, ry] = entry.functions.map(fn => fn(0))
    const dx = binary('-', 'x', num(ox))
    const dy = binary('-', 'y', num(oy))
    const u = linear(dx, dy, c / (sx * rx), s / (sx * rx))
    const v = linear(dx, dy, -s / (sy * ry), c / (sy * ry))
    return binary('+', binary('*', u, u), binary('*', v, v)) + '\\le 1'
  }
  const formX = latex(exprX, values)
  const formY = latex(exprY, values)
  const x = binary('+', num(ox), linear(formX, formY, c * sx, -s * sy))
  const y = binary('+', num(oy), linear(formX, formY, s * sx, c * sy))
  return '(' + x + ',' + y + ')'
}

export function desmos(scene) {
  const checked = validate(scene)
  const values = new Map(scene.parameters.map(parameter => [parameter.id, parameter.value]))
  return {
    version: 1, viewport: [...scene.view], paper: scene.palette[scene.background],
    expressions: checked.compiled.map(entry => ({
      id: entry.layer.id, latex: equation(entry, values),
      domain: entry.layer.kind === 'ellipse' ? null : entry.layer.domain.map(value => Number(num(value))),
      color: scene.palette[entry.layer.paint.color],
      mode: entry.layer.kind === 'stroke' ? 'line' : 'fill',
      opacity: entry.layer.paint.opacity, width: entry.layer.paint.width
    }))
  }
}
