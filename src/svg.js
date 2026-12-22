import {assert} from './ast.js'
import {LIMITS} from './scene.js'
import {paths} from './geometry.js'

const round = x => Number(x.toFixed(5))
const escape = x => x.replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[char]))

export function svg(scene, width = 512, height = width) {
  assert(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 &&
    width <= LIMITS.raster && height <= LIMITS.raster, 'svg', 'invalid dimensions')
  const [left, right, bottom, top] = scene.view
  const scale = Math.min(width / (right - left), height / (top - bottom))
  const rendered = paths(scene, width, height).map(({layer, points, functions}) => {
    const paint = layer.paint
    const color = scene.palette[paint.color]
    if (layer.kind === 'ellipse' && width / (right - left) === height / (top - bottom)) {
      const {offset, rotation, scale: stretch} = layer.transform
      const [cx, cy] = [(offset[0] - left) * scale, (top - offset[1]) * scale]
      return '<ellipse cx="' + round(cx) + '" cy="' + round(cy) + '" rx="' + round(functions[0](0) * stretch[0] * scale) +
        '" ry="' + round(functions[1](0) * stretch[1] * scale) + '" transform="rotate(' + round(-rotation * 180 / Math.PI) +
        ' ' + round(cx) + ' ' + round(cy) + ')" fill="' + color + '" opacity="' + paint.opacity + '"/>'
    }
    const closed = layer.kind !== 'stroke'
    const d = points.map((point, i) => (i === 0 ? 'M' : 'L') + point.map(round).join(' ')).join(' ') + (closed ? ' Z' : '')
    const attrs = closed ? 'fill="' + color + '" fill-rule="nonzero"' :
      'fill="none" stroke="' + color + '" stroke-width="' + round(scale * paint.width) + '" stroke-linecap="round" stroke-linejoin="round"'
    return '<path d="' + d + '" ' + attrs + ' opacity="' + paint.opacity + '"/>'
  })
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" overflow="hidden" role="img">' +
    '<title>' + escape(scene.title) + '</title><rect width="100%" height="100%" fill="' + scene.palette[scene.background] + '"/>' +
    rendered.join('') + '</svg>\n'
}
