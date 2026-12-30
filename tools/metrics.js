import {mask} from '../src/observation.js'
import {colorMAE} from '../src/raster.js'

function boundary(binary, w, h) {
  const points = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const index = y * w + x
      if (!binary[index]) continue
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
        !binary[index - 1] || !binary[index + 1] || !binary[index - w] || !binary[index + w]) points.push([x, y])
    }
  }
  return points
}

function directedLiteral(a, b, ceiling, stats) {
  let total = 0
  for (const [x, y] of a) {
    let best = ceiling ** 2
    for (const other of b) {
      if (stats) stats.probes++
      const squared = (x - other[0]) ** 2 + (y - other[1]) ** 2
      if (squared < best) best = squared
      if (best === 0) break
    }
    total += Math.sqrt(best)
  }
  return total / Math.max(1, a.length)
}

// Exact squared Euclidean distance transform. The horizontal nearest
// feature scan yields integer parabola offsets; a lower envelope over
// rows then computes the same two-dimensional squared nearest distance.
function squaredBoundaryField(points, w, h) {
  const field = new Float64Array(w * h).fill(Infinity)
  for (const [x, y] of points) field[y * w + x] = 0
  for (let y = 0; y < h; y++) {
    let nearest = -Infinity
    const row = y * w
    for (let x = 0; x < w; x++) {
      if (field[row + x] === 0) nearest = x
      else field[row + x] = (x - nearest) ** 2
    }
    nearest = Infinity
    for (let x = w - 1; x >= 0; x--) {
      if (field[row + x] === 0) nearest = x
      else field[row + x] = Math.min(field[row + x], (x - nearest) ** 2)
    }
  }
  const sites = new Int32Array(h)
  const starts = new Float64Array(h)
  const costs = new Float64Array(h)
  for (let x = 0; x < w; x++) {
    let top = -1
    for (let y = 0; y < h; y++) {
      const f = field[y * w + x]
      if (!Number.isFinite(f)) continue
      let cross = -Infinity
      while (top >= 0) {
        const q = sites[top]
        cross = (f + y * y - costs[top] - q * q) / (2 * (y - q))
        if (cross > starts[top]) break
        top--
      }
      top++
      sites[top] = y
      costs[top] = f
      starts[top] = top === 0 ? -Infinity : cross
    }
    // Retain envelope costs separately while overwriting this column.
    let active = 0
    for (let y = 0; y < h; y++) {
      while (active < top && starts[active + 1] < y) active++
      field[y * w + x] = costs[active] + (y - sites[active]) ** 2
    }
  }
  return field
}

export function directedBoundaryDistance(a, b, w, h, stats = null) {
  // A sparse point product is cheaper than scanning a dense entire grid.
  // Keep the old accumulation, ordering, and empty-boundary convention.
  if (stats) { stats.method = "literal"; stats.probes = 0 }
  if (!a.length || !b.length || a.length * b.length <= 12 * w * h) {
    return directedLiteral(a, b, Math.hypot(w, h), stats)
  }
  if (stats) { stats.method = "distance-transform"; stats.gridCells = w * h }
  const field = squaredBoundaryField(b, w, h)
  let total = 0
  for (const [x, y] of a) total += Math.sqrt(field[y * w + x])
  return total / a.length
}

export function metrics(expected, actual, expectedPaper, actualPaper) {
  const colorError = colorMAE(expected, actual)
  const a = mask(expected, expectedPaper)
  const b = mask(actual, actualPaper)
  let overlap = 0
  let union = 0
  for (let i = 0; i < a.length; i++) {
    overlap += Number(a[i] && b[i])
    union += Number(a[i] || b[i])
  }
  const pa = boundary(a, expected.width, expected.height)
  const pb = boundary(b, actual.width, actual.height)
  return {colorMAE: colorError, iou: union ? overlap / union : 1,
    boundaryPx: (directedBoundaryDistance(pa, pb, expected.width, expected.height) +
      directedBoundaryDistance(pb, pa, expected.width, expected.height)) / 2,
    targetBoundary: pa.length, predictedBoundary: pb.length}
}
