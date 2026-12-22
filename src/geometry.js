import {LIMITS, validate} from './scene.js'

export function transformPoint(x, y, transform) {
  const [sx, sy] = transform.scale
  const [ox, oy] = transform.offset
  const sine = Math.sin(transform.rotation)
  const cosine = Math.cos(transform.rotation)
  return [ox + cosine * sx * x - sine * sy * y, oy + sine * sx * x + cosine * sy * y]
}

export function pointAt(entry, t) {
  if (entry.vertices) {
    const [lo, hi] = entry.layer.domain
    const n = entry.vertices.length
    const position = Math.min(n, Math.max(0, (t - lo) * n / (hi - lo)))
    const index = Math.floor(position)
    const a = entry.vertices[index % n]
    const b = entry.vertices[(index + 1) % n]
    const fraction = position - index
    return transformPoint(a[0] + fraction * (b[0] - a[0]), a[1] + fraction * (b[1] - a[1]), entry.layer.transform)
  }
  const [x, y] = entry.functions
  const ellipse = entry.layer.kind === 'ellipse'
  return transformPoint(ellipse ? x(0) * Math.cos(t) : x(t), ellipse ? y(0) * Math.sin(t) : y(t), entry.layer.transform)
}

export function polyline(entry, pixelsPerUnit, tolerance = LIMITS.tolerance) {
  if (entry.vertices) return [...entry.vertices, entry.vertices[0]].map(([x, y]) => transformPoint(x, y, entry.layer.transform))
  const [start, end] = entry.layer.domain
  const segments = Math.max(1, Math.ceil((end - start) * Math.sqrt(entry.curvature * pixelsPerUnit / (8 * tolerance))))
  return Array.from({length: segments + 1}, (_, i) => pointAt(entry, i === segments ? end : start + (end - start) * i / segments))
}

export function paths(scene, width, height, checked = validate(scene)) {
  const [left, right, bottom, top] = scene.view
  const sx = width / (right - left)
  const sy = height / (top - bottom)
  return checked.compiled.map(entry => ({
    ...entry,
    points: polyline(entry, Math.max(sx, sy)).map(([x, y]) => [(x - left) * sx, (top - y) * sy])
  }))
}

export function ellipseContains(entry, x, y) {
  const {offset, scale, rotation} = entry.layer.transform
  const [rx, ry] = entry.functions
  const dx = x - offset[0]
  const dy = y - offset[1]
  const cosine = Math.cos(rotation)
  const sine = Math.sin(rotation)
  const localX = (cosine * dx + sine * dy) / (scale[0] * rx(0))
  const localY = (-sine * dx + cosine * dy) / (scale[1] * ry(0))
  return localX ** 2 + localY ** 2 <= 1
}
