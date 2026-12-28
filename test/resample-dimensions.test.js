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
