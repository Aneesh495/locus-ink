import {test} from 'node:test'
import assert from 'node:assert/strict'
import {composite} from '../src/raster.js'

function red(points) {
  const output = composite([{points, color:[0,0,0], opacity:0.5, stroke:0}], 3, 2, 1, [255,255,255])
  return Array.from(output.pixels).filter((_, index) => index % 3 === 0)
}

test('a retraced zero-area contour does not paint a pixel-center tangent', () => {
  assert.deepEqual(red([[0.5,0],[0.5,2],[0.5,0]]), [255,255,255,255,255,255])
})

test('one translucent region with coincident internal crossings blends once', () => {
  const joined = [[0,0],[1.5,0],[1.5,2],[0,2],[0,0],[1.5,0],[3,0],[3,2],[1.5,2],[1.5,0]]
  assert.deepEqual(red(joined), [128,128,128,128,128,128])
  assert.deepEqual(red([...joined].reverse()), [128,128,128,128,128,128])
})

test('ordinary nonzero winding fill still covers the rectangle', () => {
  assert.deepEqual(red([[0,0],[3,0],[3,2],[0,2]]), [128,128,128,128,128,128])
})
