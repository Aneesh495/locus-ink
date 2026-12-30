import {assert} from './ast.js'

export const OBS_SIZE = 48

export function checkImage(image) {
  assert(image && Number.isInteger(image.width) && Number.isInteger(image.height) &&
    image.width >= 1 && image.height >= 1 && image.width * image.height <= 1_048_576 &&
    image.pixels instanceof Uint8Array && image.pixels.length === image.width * image.height * 3,
    'reference', 'expected bounded RGB image', 'INVALID_REFERENCE')
  return image
}

export function resample(image, width = OBS_SIZE, height = width) {
  checkImage(image)
  assert(Number.isSafeInteger(width) && Number.isSafeInteger(height) && width >= 1 && height >= 1 &&
    width * height <= 1_048_576, 'resample', 'expected bounded integral raster dimensions', 'INVALID_REFERENCE')
  const scale = Math.min(width / image.width, height / image.height)
  const left = (width - image.width * scale) / 2
  const top = (height - image.height * scale) / 2
  const paper = borderColor(image)
  const pixels = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = (x + 0.5 - left) / scale
      const sy = (y + 0.5 - top) / scale
      const target = (y * width + x) * 3
      if (sx < 0 || sy < 0 || sx >= image.width || sy >= image.height) {
        pixels.set(paper, target)
        continue
      }
      for (let c = 0; c < 3; c++) pixels[target + c] = Math.round(sample(image, sx - 0.5, sy - 0.5, c))
    }
  }
  return {width, height, pixels}
}

export function sample(image, x, y, channel) {
  const sx = Math.max(0, Math.min(image.width - 1, x))
  const sy = Math.max(0, Math.min(image.height - 1, y))
  const x0 = Math.floor(sx)
  const y0 = Math.floor(sy)
  const x1 = Math.min(x0 + 1, image.width - 1)
  const y1 = Math.min(y0 + 1, image.height - 1)
  const mix = (i, j) => image.pixels[(j * image.width + i) * 3 + channel]
  const tx = sx - x0
  const ty = sy - y0
  return (1 - ty) * (mix(x0, y0) * (1 - tx) + mix(x1, y0) * tx) +
    ty * (mix(x0, y1) * (1 - tx) + mix(x1, y1) * tx)
}

export function borderColor(image) {
  const {width, height, pixels} = image
  const count = width === 1 ? height : height === 1 ? width : 2 * width + 2 * height - 4
  // A small perimeter can be sorted without allocating 768 bins. The
  // larger path has fixed auxiliary storage and one visit per byte.
  const small = count <= 64 || !(pixels instanceof Uint8Array)
  const channels = small ? [[], [], []] : Array.from({length: 3}, () => new Uint32Array(256))
  // Each physical perimeter pixel contributes exactly once, including thin images.
  const add = (x,y) => {
    const offset = (y * width + x) * 3
    for (let c = 0; c < 3; c++) {
      if (small) channels[c].push(pixels[offset + c])
      else channels[c][pixels[offset + c]]++
    }
  }
  for (let x = 0; x < width; x++) {
    add(x,0)
    if (height > 1) add(x,height - 1)
  }
  for (let y = 1; y < height - 1; y++) {
    add(0,y)
    if (width > 1) add(width - 1,y)
  }
  const rank = Math.floor(count / 2)
  if (small) return channels.map(values => values.sort((a, b) => a - b)[rank])
  return channels.map(bins => {
    let cumulative = 0
    for (let byte = 0; byte < bins.length; byte++) {
      cumulative += bins[byte]
      if (cumulative > rank) return byte
    }
    throw new Error('invalid perimeter histogram')
  })
}

export function distance(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
}

export const hexColor = values => '#' + values.map(value => Math.round(value).toString(16).padStart(2, '0')).join('')

export function mask(image, background, threshold = 30) {
  checkImage(image)
  assert(background && background.length === 3 &&
    Array.from(background).every(value => Number.isFinite(value) && value >= 0 && value <= 255),
    'mask', 'expected three finite RGB background channels', 'INVALID_REFERENCE')
  assert(Number.isFinite(threshold) && threshold >= 0, 'mask', 'expected finite nonnegative threshold', 'INVALID_REFERENCE')
  const output = new Uint8Array(image.width * image.height)
  for (let i = 0; i < output.length; i++) {
    output[i] = distance(image.pixels.subarray(i * 3, i * 3 + 3), background) >= threshold ** 2 ? 1 : 0
  }
  return output
}

// Compare colors along the ray from paper to pigment so antialiased pixels
// can stay connected even when their coverage differs.
function pigmentMatch(anchor, color, paper) {
  if (distance(anchor, color) <= 44 ** 2) return true
  const a = anchor.map((value, index) => value - paper[index])
  const b = color.map((value, index) => value - paper[index])
  const dot = a.reduce((total, value, index) => total + value * b[index], 0)
  const aa = a.reduce((total, value) => total + value ** 2, 0)
  const bb = b.reduce((total, value) => total + value ** 2, 0)
  return dot > 0 && dot * dot >= 0.985 * aa * bb
}

// Connected eight-neighbor color components at observation resolution.
export function components(image, {minimum = 4, background = borderColor(image)} = {}) {
  const {width, height, pixels} = image
  const foreground = mask(image, background)
  const used = new Uint8Array(width * height)
  const result = []
  for (let index = 0; index < used.length; index++) {
    if (!foreground[index] || used[index]) continue
    const queue = [index]
    used[index] = 1
    const anchor = Array.from(pixels.subarray(index * 3, index * 3 + 3))
    const color = [0, 0, 0]
    let sx = 0
    let sy = 0
    let xx = 0
    let xy = 0
    let yy = 0
    for (let front = 0; front < queue.length; front++) {
      const position = queue[front]
      const x = position % width
      const y = Math.floor(position / width)
      sx += x
      sy += y
      xx += x * x
      xy += x * y
      yy += y * y
      for (let c = 0; c < 3; c++) color[c] += pixels[position * 3 + c]
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1],
        [x - 1, y - 1], [x - 1, y + 1], [x + 1, y - 1], [x + 1, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const neighbor = ny * width + nx
        if (!used[neighbor] && foreground[neighbor] &&
          pigmentMatch(anchor, Array.from(pixels.subarray(neighbor * 3, neighbor * 3 + 3)), background)) {
          used[neighbor] = 1
          queue.push(neighbor)
        }
      }
    }
    const area = queue.length
    if (area < minimum) continue
    const x = sx / area
    const y = sy / area
    result.push({area, points: queue, center: [x, y],
      covariance: [xx / area - x * x, xy / area - x * y, yy / area - y * y],
      color: color.map(value => Math.round(value / area))})
  }
  return result.sort((a, b) => b.area - a.area)
}
