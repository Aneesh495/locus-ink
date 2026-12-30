import test from 'node:test'
import assert from 'node:assert/strict'
import {representativePigment} from '../src/fit.js'

const distance = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
function literal(points, pixels, paper) {
  const ordered = points.map(i => Array.from(pixels.subarray(i * 3, i * 3 + 3)))
  ordered.sort((a, b) => distance(b, paper) - distance(a, paper))
  return ordered[Math.floor(ordered.length / 4)]
}

test('pigment rank agrees with stable literal sort across repeated and tied colors', () => {
  let seed = 41
  const random = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n }
  for (const size of [1, 31, 32, 33, 64, 127, 512, 2048]) {
    for (let trial = 0; trial < 32; trial++) {
      const paper = [128, 128, 128]
      const colors = [[0,128,128], [255,128,128], [128,0,128], [128,128,0], [128,128,128]]
      const pixels = new Uint8Array(size * 3)
      const points = Array.from({length: size}, (_, i) => i)
      for (let i = 0; i < size; i++) {
        const value = trial % 2 === 0 ? colors[random(colors.length)] : [random(256), random(256), random(256)]
        pixels.set(value, i * 3)
      }
      for (let i = size - 1; i > 0; i--) {
        const j = random(i + 1)
        ;[points[i], points[j]] = [points[j], points[i]]
      }
      const region = {points}
      assert.deepEqual(representativePigment(region, {pixels}, paper), literal(points, pixels, paper))
      points.reverse()
      assert.deepEqual(representativePigment(region, {pixels}, paper), literal(points, pixels, paper))
    }
  }
})
