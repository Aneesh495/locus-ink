import test from 'node:test'
import assert from 'node:assert/strict'
import {checkImage, resample} from '../src/observation.js'

test('resample never returns malformed raster dimensions or exceeds the shared RGB budget', () => {
  const source = {width: 1, height: 1, pixels: Uint8Array.of(10, 20, 30)}
  for (const [width,height] of [[0,1],[1,0],[1.5,1],[1,NaN],[1025,1025]]) {
    assert.throws(() => resample(source,width,height), /resample.*dimensions/i)
  }
  for (const [width,height] of [[1,1],[1,7],[9,1],[3,4]]) {
    const output=resample(source,width,height)
    assert.equal(checkImage(output),output)
    assert.equal(output.pixels.length,width*height*3)
    for (let i=0;i<output.pixels.length;i+=3) assert.deepEqual([...output.pixels.slice(i,i+3)],[10,20,30])
  }
})

test('bilinear RGB resampling rounds once and preserves uniform colors', () => {
  const uniform = {width: 3, height: 2, pixels: Uint8Array.from({length: 18}, (_, i) => [17,73,211][i%3])}
  for (const [width,height] of [[7,9],[11,7],[17,13],[8,8],[2,3]]) {
    const actual = resample(uniform,width,height)
    for (let i=0;i<actual.pixels.length;i+=3) assert.deepEqual([...actual.pixels.slice(i,i+3)],[17,73,211])
  }
  const source = {width: 2, height: 1, pixels: Uint8Array.of(0, 10, 20, 3, 13, 23)}
  const enlarged = resample(source,4,2)
  // Centers on the two interior quarter-pixel positions yield 0.75 and 2.25.
  assert.deepEqual([...enlarged.pixels], [...[0,10,20,1,11,21,2,12,22,3,13,23], ...[0,10,20,1,11,21,2,12,22,3,13,23]])
  assert.deepEqual([...resample(source,2,1).pixels],[...source.pixels])
})
