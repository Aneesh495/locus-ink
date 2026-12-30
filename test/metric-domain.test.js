import test from 'node:test'
import assert from 'node:assert/strict'
import {mask} from '../src/observation.js'
import {metrics} from '../tools/metrics.js'

const image = {width: 2, height: 1, pixels: Uint8Array.from([255,255,255, 0,0,0])}

test('foreground metrics reject undefined background rather than claiming an identical empty mask', () => {
  const invalid = [[255,255], [255,NaN,255], [255,Infinity,255], [-1,255,255], [256,255,255], ['255',255,255]]
  for (const background of invalid) {
    assert.throws(() => mask(image, background), /RGB background/)
    assert.throws(() => metrics(image, image, background, background), /RGB background/)
  }
  for (const threshold of [NaN, Infinity, -1, '30']) {
    assert.throws(() => mask(image, [255,255,255], threshold), /nonnegative threshold/)
  }
  assert.deepEqual([...mask(image, [255,255,255])], [0,1])
  assert.deepEqual([...mask(image, Uint8Array.from([255,255,255]), 30)], [0,1])
  assert.equal(metrics(image,image,[255,255,255],[255,255,255]).iou, 1)
})
