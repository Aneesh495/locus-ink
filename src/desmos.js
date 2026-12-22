import {validate} from './scene.js'
import {transformPoint} from './geometry.js'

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
  if (entry.vertices) {
    const coordinates = entry.vertices.map(([x, y]) => '(' + transformPoint(x, y, entry.layer.transform).map(num).join(',') + ')')
    return '\\operatorname{polygon}(' + coordinates.join(',') + ')'
  }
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
      domain: ['ellipse', 'polygon'].includes(entry.layer.kind) ? null : entry.layer.domain.map(value => Number(num(value))),
      color: scene.palette[entry.layer.paint.color],
      mode: entry.layer.kind === 'stroke' ? 'line' : 'fill',
      opacity: entry.layer.paint.opacity, width: entry.layer.paint.width
    }))
  }
}

// The calculator's line width is measured in pixels. Calibrate to a square
// 256px rendition of the same math bounds, independently of browser zoom.
export const DESMOS_SIZE = 256

export function desmosRows(document) {
  const [left, right, bottom, top] = document.viewport
  const scale = DESMOS_SIZE / Math.max(right - left, top - bottom)
  const paint = row => ({
    type: 'expression',
    latex: row.latex,
    color: row.color,
    fill: row.mode === 'fill',
    fillOpacity: row.opacity,
    lines: row.mode === 'line',
    lineOpacity: row.mode === 'line' ? row.opacity : 0,
    points: false,
    lineWidth: Number(num(row.width * scale)),
    ...(row.domain && {parametricDomain: {min: num(row.domain[0]), max: num(row.domain[1])}})
  })
  const paper = paint({latex: 'y\\le 257', color: document.paper, opacity: 1, width: 1, mode: 'fill'})
  return [
    {...paper, id: 'locus_paper'},
    ...document.expressions.map((row, index) => ({...paint(row), id: 'locus_' + (index + 1)}))
  ]
}

export function desmosImport(scene) {
  const document = desmos(scene)
  const [left, right, bottom, top] = document.viewport
  return '// Locus Ink. Run in a blank Desmos Graphing Calculator tab to import editable formulas.\n' +
    '(() => {\n' +
    '  if (location.origin !== "https://www.desmos.com" || !/^\\/calculator\\/?$/.test(location.pathname)) {\n' +
    '    throw Error("Open a blank calculator at https://www.desmos.com/calculator.");\n' +
    '  }\n' +
    '  const calculator = globalThis.Calc;\n' +
    '  if (!calculator?.setExpressions) throw Error("Wait for the graphing calculator to load.");\n' +
    '  if (calculator.getExpressions().some(row => row.type !== "expression" || row.latex)) {\n' +
    '    throw Error("Open an empty calculator so your current graph is preserved.");\n' +
    '  }\n' +
    '  calculator.updateSettings({showGrid:false,showXAxis:false,showYAxis:false,degreeMode:false,invertedColors:false});\n' +
    '  calculator.setMathBounds(' + JSON.stringify({left, right, bottom, top}) + ');\n' +
    '  calculator.setExpressions(' + JSON.stringify(desmosRows(document)) + ');\n' +
    '})();\n'
}
