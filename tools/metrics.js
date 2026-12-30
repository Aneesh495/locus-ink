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

function directed(a, b, ceiling) {
  let total = 0
  for (const [x, y] of a) {
    let best = ceiling ** 2
    for (const other of b) {
      const squared = (x - other[0]) ** 2 + (y - other[1]) ** 2
      if (squared < best) best = squared
      if (best === 0) break
    }
    total += Math.sqrt(best)
  }
  return total / Math.max(1, a.length)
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
  const ceiling = Math.hypot(expected.width, expected.height)
  return {colorMAE: colorError, iou: union ? overlap / union : 1,
    boundaryPx: (directed(pa, pb, ceiling) + directed(pb, pa, ceiling)) / 2,
    targetBoundary: pa.length, predictedBoundary: pb.length}
}
