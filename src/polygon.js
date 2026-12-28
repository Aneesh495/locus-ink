import {assert, number} from './ast.js'

export const MAX_VERTICES = 16

function side([ax, ay], [bx, by], [cx, cy]) {
  const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  return Math.abs(cross) < 1e-9 ? 0 : Math.sign(cross)
}

function intersects(a, b, c, d) {
  for (const axis of [0, 1]) {
    if (Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) ||
        Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis])) return false
  }
  return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0
}

export function checkPolygon(points, limit, path) {
  assert(Array.isArray(points) && points.length >= 3 && points.length <= MAX_VERTICES,
    path, 'polygon requires 3–16 vertices')
  const n = points.length
  for (const [i, point] of points.entries()) {
    assert(Array.isArray(point) && point.length === 2, path, 'polygon vertex must be an ordered pair')
    for (const coordinate of point) number(coordinate, -limit, limit, path + '.vertex.' + i)
  }
  // Translate to a local origin before forming cross products; large common
  // offsets otherwise cancel away the small area being validated.
  const [ox, oy] = points[0]
  let twiceArea = 0
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % n]
    assert(Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6, path, 'polygon has a repeated vertex')
    twiceArea += (a[0] - ox) * (b[1] - oy) - (a[1] - oy) * (b[0] - ox)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      assert(!intersects(a, b, points[j], points[(j + 1) % n]), path, 'polygon edges cross')
    }
  }
  assert(Math.abs(twiceArea) >= 1e-6, path, 'polygon has no area')
  return points
}
