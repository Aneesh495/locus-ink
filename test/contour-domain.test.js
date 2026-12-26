import test from 'node:test'
import assert from 'node:assert/strict'
import {traceBoundaries} from '../src/contour.js'

test('raster boundary rejects fractional or out-of-domain pixel IDs', () => {
  for (const index of [-1, 4, 1.5, NaN, '1']) {
    assert.throws(() => traceBoundaries({points: [index]}, 2, 2), /raster point outside grid/)
  }
  for (const width of [0, -1, 1.5, Infinity, true]) {
    assert.throws(() => traceBoundaries({points: [0]}, width, 2), /positive integral/)
  }
  assert.throws(() => traceBoundaries({}, 2, 2), /points must be an array/)
})
test('the full 2 by 2 raster retains exact outer area despite duplicate input', () => {
  const cycles = traceBoundaries({points: [0, 1, 2, 3, 1]}, 2, 2)
  assert.equal(cycles.length, 1)
  assert.equal(cycles[0].area, 4)
  assert.deepEqual(cycles[0].points[0], cycles[0].points.at(-1))
})
