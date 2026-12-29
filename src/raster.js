import {assert} from './ast.js'
import {paths} from './geometry.js'
import {LIMITS} from './scene.js'

export const rgb = hex => [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16))

function pixelRange(start, end, width) {
  return [Math.max(0, Math.ceil(start - 0.5)), Math.min(width - 1, Math.floor(end - 0.5))]
}

function ellipseSpan(shape, row) {
  const {cx, cy, a, b, c} = shape.analytic
  const dy = row - cy
  const discriminant = b * b * dy * dy - a * (c * dy * dy - 1)
  if (discriminant < 0) return []
  const root = Math.sqrt(discriminant)
  return [[cx + (-b * dy - root) / a, cx + (-b * dy + root) / a]]
}

function finishWindingSpans(crossings) {
  crossings.sort((a, b) => a[0] - b[0])
  const spans = []
  let winding = 0
  let start = 0
  // Coincident crossings are one geometric event. Processing each edge
  // sequentially creates zero-width spans or paints a shared boundary twice.
  for (let index = 0; index < crossings.length;) {
    const x = crossings[index][0]
    let delta = 0
    do {
      delta += crossings[index++][1]
    } while (index < crossings.length && crossings[index][0] === x)
    const next = winding + delta
    if (winding === 0 && next !== 0) start = x
    if (winding !== 0 && next === 0 && x > start) spans.push([start, x])
    winding = next
  }
  return spans
}

function windingSpans(points, row) {
  const crossings = []
  let [x1, y1] = points.at(-1)
  for (const [x2, y2] of points) {
    if ((y1 > row) !== (y2 > row)) {
      crossings.push([x1 + (row - y1) * (x2 - x1) / (y2 - y1), y2 > y1 ? 1 : -1])
    }
    x1 = x2
    y1 = y2
  }
  return finishWindingSpans(crossings)
}

// First sample center at or above y. The literal comparisons repair any
// rounding at the half-pixel threshold before assigning edge events.
function firstCenter(y, first, last) {
  let row = Math.max(first, Math.min(last + 1, Math.ceil(y - 0.5)))
  while (row > first && row - 0.5 >= y) row--
  while (row <= last && row + 0.5 < y) row++
  return row
}

// Only large, sparse scanline workloads are worth indexing. Report literal
// edge visits and event overhead separately; the compositing loop charges
// both and otherwise uses the original full-row path.
export function windingScanlinePlan(points, first, last) {
  const rows = last - first + 1
  if (points.length < 32 || rows < 8) return null
  const literalVisits = points.length * rows
  const preparation = 4 * points.length + rows
  let activeVisits = 0
  let y1 = points.at(-1)[1]
  for (const [, y2] of points) {
    const start = firstCenter(Math.min(y1, y2), first, last)
    const end = firstCenter(Math.max(y1, y2), first, last)
    activeVisits += end - start
    y1 = y2
  }
  // Dense contours do not allocate event buckets at all.
  if (preparation + activeVisits >= literalVisits / 2) {
    return {preparation: points.length, literalVisits, activeVisits, sparse: false}
  }
  const starts = Array.from({length: rows + 1}, () => [])
  const ends = Array.from({length: rows + 1}, () => [])
  let x1 = points.at(-1)[0]
  y1 = points.at(-1)[1]
  for (const [x2, y2] of points) {
    const start = firstCenter(Math.min(y1, y2), first, last)
    const end = firstCenter(Math.max(y1, y2), first, last)
    if (start < end) {
      const edge = [x1, y1, x2, y2]
      starts[start - first].push(edge)
      ends[end - first].push(edge)
    }
    x1 = x2
    y1 = y2
  }
  return {preparation, literalVisits, activeVisits, sparse: true, starts, ends}
}

function indexedSpans(active, row) {
  const crossings = []
  for (const [x1, y1, x2, y2] of active) {
    // Reuse the previous arithmetic exactly, including the half-open
    // crossing predicate and coincident-winding grouping.
    if ((y1 > row) !== (y2 > row)) {
      crossings.push([x1 + (row - y1) * (x2 - x1) / (y2 - y1), y2 > y1 ? 1 : -1])
    }
  }
  return finishWindingSpans(crossings)
}

function edgeDistance(px, py, x, y, dx, dy, lengthSquared) {
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / lengthSquared))
  return (px - x - t * dx) ** 2 + (py - y - t * dy) ** 2
}

function strokeMask(points, width, height, radius, rowMask, spend) {
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1]
    const [nx, ny] = points[i]
    const [left, right] = pixelRange(Math.min(x, nx) - radius, Math.max(x, nx) + radius, width)
    const [first, last] = pixelRange(Math.min(y, ny) - radius, Math.max(y, ny) + radius, height)
    if (right < left || last < first) continue
    spend((right - left + 1) * (last - first + 1))
    const dx = nx - x
    const dy = ny - y
    const lengthSquared = dx * dx + dy * dy
    for (let r = first; r <= last; r++) {
      for (let col = left; col <= right; col++) {
        if (edgeDistance(col + 0.5, r + 0.5, x, y, dx, dy, lengthSquared) <= radius ** 2) rowMask[r * width + col] = 1
      }
    }
  }
}

// A cap or segment can only touch pixels within the path's endpoint AABB
// expanded by radius. This conservative bound needs one linear pass, not
// extra bounds bookkeeping inside the hot per-segment rasterization loop.
function strokeBounds(points, width, height, radius) {
  if (points.length < 2) return null
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const [left, right] = pixelRange(minX - radius, maxX + radius, width)
  const [first, last] = pixelRange(minY - radius, maxY + radius, height)
  return right < left || last < first ? null : [left, right, first, last]
}

function clearMask(mask, width, bounds) {
  if (!bounds) return
  const [left, right, first, last] = bounds
  if (left === 0 && right === width - 1) {
    mask.fill(0, first * width, (last + 1) * width)
  } else {
    for (let row = first; row <= last; row++) {
      mask.fill(0, row * width + left, row * width + right + 1)
    }
  }
}

export function composite(shapes, width, height, aa, background) {
  const w = width * aa
  const h = height * aa
  const data = new Float32Array(w * h * 3)
  for (let j = 0; j < data.length; j += 3) data.set(background, j)
  const mask = new Uint8Array(w * h)
  let previousMask = null
  let work = 0
  const spend = amount => {
    work += amount
    assert(work <= 100_000_000, 'raster', 'raster work limit exceeded', 'WORK_LIMIT')
  }
  for (const shape of shapes) {
    const {points, color, opacity, stroke} = shape
    const blend = offset => {
      for (let c = 0; c < 3; c++) data[offset + c] += (color[c] - data[offset + c]) * opacity
    }
    if (stroke) {
      // Small masks are cheaper to scan directly than to plan.
      if (mask.length <= 4096) {
        mask.fill(0)
        strokeMask(points, w, h, stroke / 2, mask, spend)
        spend(mask.length)
        for (let i = 0; i < mask.length; i++) if (mask[i]) blend(i * 3)
        continue
      }
      // Charge the bounding pass even if the entire path clips out.
      spend(points.length)
      const dirty = strokeBounds(points, w, h, stroke / 2)
      if (!dirty) continue
      const [left, right, first, last] = dirty
      const area = (right - left + 1) * (last - first + 1)
      // Keep the original full, contiguous path for near-full masks.
      // Otherwise clear just the preceding stroke's conservative bounds.
      const dense = area * 4 >= mask.length * 3
      if (dense) mask.fill(0)
      else clearMask(mask, w, previousMask)
      strokeMask(points, w, h, stroke / 2, mask, spend)
      // A union of segment hits is blended only once per covered pixel.
      if (dense) {
        spend(mask.length)
        for (let i = 0; i < mask.length; i++) if (mask[i]) blend(i * 3)
        previousMask = [0, w - 1, 0, h - 1]
      } else {
        spend(area)
        for (let r = first; r <= last; r++) {
          const start = r * w + left, end = r * w + right + 1
          for (let i = start; i < end; i++) if (mask[i]) blend(i * 3)
        }
        previousMask = dirty
      }
      continue
    }
    let minY = Infinity
    let maxY = -Infinity
    for (const [, y] of points) {
      minY = Math.min(y, minY)
      maxY = Math.max(y, maxY)
    }
    const [first, last] = pixelRange(minY, maxY, h)
    const plan = shape.analytic ? null : windingScanlinePlan(points, first, last)
    if (plan) spend(plan.preparation)
    const active = plan?.sparse ? new Set() : null
    for (let row = first; row <= last; row++) {
      let spans
      if (active) {
        for (const edge of plan.ends[row - first]) active.delete(edge)
        for (const edge of plan.starts[row - first]) active.add(edge)
        spend(active.size)
        spans = indexedSpans(active, row + 0.5)
      } else {
        spend(shape.analytic ? 1 : points.length)
        spans = shape.analytic ? ellipseSpan(shape, row + 0.5) : windingSpans(points, row + 0.5)
      }
      for (const [start, end] of spans) {
        const [left, right] = pixelRange(start, end, w)
        for (let col = left; col <= right; col++) blend((row * w + col) * 3)
      }
    }
  }
  const pixels = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0
        for (let i = 0; i < aa; i++) {
          for (let j = 0; j < aa; j++) sum += data[((y * aa + i) * w + x * aa + j) * 3 + c]
        }
        pixels[(y * width + x) * 3 + c] = Math.round(sum / (aa * aa))
      }
    }
  }
  return {width, height, pixels}
}

export function rasterSize(width, height, aa) {
  assert(Number.isInteger(width) && width > 0 && width <= LIMITS.raster &&
    Number.isInteger(height) && height > 0 && height <= LIMITS.raster &&
    Number.isInteger(aa) && aa > 0 && aa <= LIMITS.subpixels, 'raster', 'invalid dimensions or sampling')
}

export function raster(scene, width = 128, height = width, aa = 2) {
  rasterSize(width, height, aa)
  const [left, right, bottom, top] = scene.view
  const sx = width * aa / (right - left)
  const sy = height * aa / (top - bottom)
  const shapes = paths(scene, width, height).map(({layer, points, functions}) => {
    const shape = {
      points: points.map(point => point.map(value => value * aa)),
      color: rgb(scene.palette[layer.paint.color]),
      opacity: layer.paint.opacity,
      stroke: layer.kind === 'stroke' ? layer.paint.width * Math.min(sx, sy) : 0
    }
    if (layer.kind === 'ellipse') {
      const {rotation, offset, scale} = layer.transform
      const rx = functions[0](0) * scale[0]
      const ry = functions[1](0) * scale[1]
      const sine = Math.sin(rotation)
      const cosine = Math.cos(rotation)
      const a = ((cosine / rx) ** 2 + (sine / ry) ** 2) / sx ** 2
      const b = -sine * cosine * (1 / rx ** 2 - 1 / ry ** 2) / (sx * sy)
      const c = ((sine / rx) ** 2 + (cosine / ry) ** 2) / sy ** 2
      const cx = (offset[0] - left) * sx
      const cy = (top - offset[1]) * sy
      const span = sy * Math.hypot(sine * rx, cosine * ry)
      shape.analytic = {a, b, c, cx, cy}
      shape.points = [[cx, cy - span], [cx, cy + span]]
    }
    return shape
  })
  return composite(shapes, width, height, aa, rgb(scene.palette[scene.background]))
}

export function colorMAE(a, b) {
  assert(a.width === b.width && a.height === b.height, 'metric', 'image sizes differ')
  assert(Number.isSafeInteger(a.width) && Number.isSafeInteger(a.height) && a.width > 0 && a.height > 0, 'metric', 'expected a nonempty pixel grid')
  const channels = 3 * a.width * a.height
  assert(Number.isSafeInteger(channels) && a.pixels.length === channels && b.pixels.length === channels, 'metric', 'RGB channel counts differ from the grid')
  let error = 0
  for (let i = 0; i < a.pixels.length; i++) error += Math.abs(a.pixels[i] - b.pixels[i])
  return error / (255 * a.pixels.length)
}
