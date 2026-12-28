import {test} from 'node:test'
import assert from 'node:assert/strict'
import {vectorBaseline} from '../src/fit.js'

function rectangle(width, height, left, top, w, h) {
  const pixels = new Uint8Array(width * height * 3).fill(255)
  for (let y = top; y < top + h; y++) {
    for (let x = left; x < left + w; x++) pixels.fill(0, (y * width + x) * 3, (y * width + x + 1) * 3)
  }
  return {width, height, pixels}
}

const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`)

for (const [width, height, left, top, w, h] of [[48, 24, 8, 4, 12, 8], [24, 48, 4, 8, 8, 12], [48, 48, 8, 4, 12, 8]]) {
  test(`vector fit preserves scene-coordinate moments on ${width}x${height}`, () => {
    const fitted = vectorBaseline(rectangle(width, height, left, top, w, h))
    assert.equal(fitted.layers.length, 1)
    const region = fitted.layers[0]
    assert.equal(region.kind, 'ellipse')
    near(region.transform.offset[0], 20 * (left + w / 2) / width - 10)
    near(region.transform.offset[1], 10 - 20 * (top + h / 2) / height)
    // A uniform integer interval of length n has variance (n^2 - 1)/12.
    const vx = (w * w - 1) / 12 * (20 / width) ** 2
    const vy = (h * h - 1) / 12 * (20 / height) ** 2
    near(region.equations[0], 2 * Math.sqrt(Math.max(vx, vy)))
    near(region.equations[1], 2 * Math.sqrt(Math.min(vx, vy)))
    near(Math.abs(region.transform.rotation), vx > vy ? 0 : Math.PI / 2)
  })
}
