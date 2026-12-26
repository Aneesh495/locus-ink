import {add, assert, cos, mul, sin, tau, v} from './ast.js'

const right = [1, 0]
const down = [0, 1]
const left = [-1, 0]
const up = [0, -1]
const sides = [
  {neighbor: up, corners: [[0, 0], [1, 0]]},
  {neighbor: right, corners: [[1, 0], [1, 1]]},
  {neighbor: down, corners: [[1, 1], [0, 1]]},
  {neighbor: left, corners: [[0, 1], [0, 0]]}
]

export function traceBoundaries(region, width, height) {
  assert(Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0 &&
    Number.isSafeInteger((width + 1) * (height + 1)), 'contour', 'positive integral raster dimensions required')
  assert(Array.isArray(region?.points), 'contour', 'raster points must be an array')
  const occupied = new Set()
  for (const index of region.points) {
    assert(Number.isSafeInteger(index) && index >= 0 && index < width * height,
      'contour', 'raster point outside grid')
    occupied.add(index)
  }
  const outgoing = new Map()
  const edges = []
  const key = ([x, y]) => y * (width + 1) + x
  for (const index of occupied) {
    const x = index % width
    const y = Math.floor(index / width)
    for (const [direction, side] of sides.entries()) {
      const nx = x + side.neighbor[0]
      const ny = y + side.neighbor[1]
      if (nx >= 0 && ny >= 0 && nx < width && ny < height && occupied.has(ny * width + nx)) continue
      const [start, end] = side.corners.map(([dx, dy]) => [x + dx, y + dy])
      const edge = {start, end, direction, used: false}
      if (!outgoing.has(key(start))) outgoing.set(key(start), [])
      outgoing.get(key(start)).push(edge)
      edges.push(edge)
    }
  }

  const cycles = []
  for (const first of edges) {
    if (first.used) continue
    const points = [first.start]
    let current = first
    let area = 0
    while (current && !current.used) {
      current.used = true
      const {start, end, direction} = current
      points.push(end)
      area += start[0] * end[1] - start[1] * end[0]
      if (key(end) === key(first.start)) {
        cycles.push({points, area: area / 2})
        break
      }
      const available = outgoing.get(key(end))?.filter(edge => !edge.used) ?? []
      const priority = [1, 0, 3, 2]
      current = available.sort((a, b) => priority.indexOf((a.direction - direction + 4) % 4) -
        priority.indexOf((b.direction - direction + 4) % 4))[0]
    }
  }
  return cycles
}

export function contour(region, width, height, order) {
  const cycles = traceBoundaries(region, width, height)
  const positive = cycles.filter(cycle => cycle.area > 0).sort((a, b) => b.area - a.area)
  const inner = -cycles.filter(cycle => cycle.area < 0).reduce((sum, cycle) => sum + cycle.area, 0)
  if (positive.length === 0 || positive[0].area < 0.8 * region.area || inner > 0.08 * region.area) return null
  return harmonicRing(positive[0].points, width, height, order)
}

export function harmonicRing(ring, width, height, order) {
  if (ring.length < 7) return null
  const samples = 96
  const points = Array.from({length: samples}, (_, i) => {
    const distance = i * (ring.length - 1) / samples
    const j = Math.floor(distance)
    const u = distance - j
    const position = ring[j].map((coordinate, axis) => coordinate * (1 - u) + ring[j + 1][axis] * u)
    return [20 * position[0] / width - 10, 10 - 20 * position[1] / height]
  })
  const center = [0, 1].map(axis => points.reduce((total, point) => total + point[axis], 0) / samples)
  const coefficients = []
  const expressions = [0, 1].map(axis => {
    let equation = 0
    const trace = []
    for (let harmonic = 1; harmonic <= order; harmonic++) {
      let a = 0
      let b = 0
      for (let i = 0; i < samples; i++) {
        const t = harmonic * tau * i / samples
        const value = points[i][axis] - center[axis]
        a += 2 * value * Math.cos(t) / samples
        b += 2 * value * Math.sin(t) / samples
      }
      trace.push([a, b])
      const angle = mul(harmonic, v('t'))
      equation = add(equation, add(mul(a, cos(angle)), mul(b, sin(angle))))
    }
    coefficients.push(trace)
    return equation
  })
  return {expressions, center, coefficients}
}
