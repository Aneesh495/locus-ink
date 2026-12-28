import {clamp} from './proposal.js'
import {borderColor, checkImage, distance, sample} from './observation.js'
import {assert} from './ast.js'

// Differentiable surrogate: bilinearly sample the composited RGB field after an
// inverse translation and uniform scaling. Raster stroke and edge ownership
// remain the responsibility of the independent shape renderer.
export function visibilityLoss(source, target, transform) {
  checkImage(source)
  checkImage(target)
  assert(Array.isArray(transform) && transform.length === 3 &&
    transform.every(Number.isFinite) && transform[2] > 0 &&
    Number.isFinite(1 / transform[2]), 'registration', 'expected finite translation and positive scale', 'INVALID_REFERENCE')
  const [dx, dy, scale] = transform
  const centerX = (source.width - 1) / 2
  const centerY = (source.height - 1) / 2
  assert([(-centerX - dx) / scale, (target.width - 1 - centerX - dx) / scale,
    (-centerY - dy) / scale, (target.height - 1 - centerY - dy) / scale].every(Number.isFinite),
  'registration', 'transformed field is not finite', 'INVALID_REFERENCE')
  let loss = 0
  const gradient = [0, 0, 0]
  for (let y = 0; y < target.height; y++) {
    for (let x = 0; x < target.width; x++) {
      const sx = centerX + (x - centerX - dx) / scale
      const sy = centerY + (y - centerY - dy) / scale
      const ix = Math.floor(sx)
      const iy = Math.floor(sy)
      const tx = sx - ix
      const ty = sy - iy
      for (let channel = 0; channel < 3; channel++) {
        const a = sample(source, ix, iy, channel)
        const b = sample(source, ix + 1, iy, channel)
        const c = sample(source, ix, iy + 1, channel)
        const d = sample(source, ix + 1, iy + 1, channel)
        const rendered = a + (b - a) * tx + (c - a) * ty + (d - b - c + a) * tx * ty
        const residual = (rendered - target.pixels[(y * target.width + x) * 3 + channel]) / 255
        const gx = (b - a + (d - b - c + a) * ty) / (255 * scale)
        const gy = (c - a + (d - b - c + a) * tx) / (255 * scale)
        loss += residual ** 2
        gradient[0] -= 2 * residual * gx
        gradient[1] -= 2 * residual * gy
        gradient[2] -= 2 * residual * (gx * (sx - centerX) + gy * (sy - centerY))
      }
    }
  }
  const area = target.width * target.height * 3
  return {loss: loss / area, gradient: gradient.map(value => value / area)}
}

function imageCenter(image) {
  const paper = borderColor(image)
  let x = 0
  let y = 0
  let total = 0
  for (let row = 0; row < image.height; row++) {
    for (let col = 0; col < image.width; col++) {
      const i = (row * image.width + col) * 3
      const weight = Math.max(0, Math.sqrt(distance(paper, image.pixels.subarray(i, i + 3))) - 20)
      x += weight * col
      y += weight * row
      total += weight
    }
  }
  return total > 0 ? [x / total, y / total] : [0, 0]
}

export function register(source, target, iterations = 14) {
  let transform = [0, 0, 1]
  const before = visibilityLoss(source, target, transform).loss
  let current = before
  let accepted = 0
  const sourceCenter = imageCenter(source)
  const targetCenter = imageCenter(target)
  const bounds = [0.16 * source.width, 0.16 * source.height]
  const shift = targetCenter.map((value, axis) => clamp(value - sourceCenter[axis], -bounds[axis], bounds[axis]))
  for (const scale of [0.92, 1, 1.08]) {
    for (const factor of [0, 0.75, 1.1]) {
      const seed = [clamp(shift[0] * factor, -bounds[0], bounds[0]),
        clamp(shift[1] * factor, -bounds[1], bounds[1]), scale]
      const {loss} = visibilityLoss(source, target, seed)
      if (loss < current) {
        transform = seed
        current = loss
        accepted++
      }
    }
  }
  for (let i = 0; i < iterations; i++) {
    const {gradient} = visibilityLoss(source, target, transform)
    const step = [100, 100, 0.36]
    for (const rate of [1, 0.5, 0.25]) {
      const trial = transform.map((value, axis) => {
        const next = value - rate * step[axis] * gradient[axis]
        return axis === 2 ? clamp(next, 0.77, 1.20) : clamp(next, -bounds[axis], bounds[axis])
      })
      const {loss} = visibilityLoss(source, target, trial)
      if (loss >= current - 1e-8) continue
      transform = trial
      current = loss
      accepted++
      break
    }
  }
  return {transform, before, after: current, accepted}
}
