import assert from 'node:assert/strict'
import test from 'node:test'
import {borderColor} from '../src/observation.js'

const image = (width, height, values) => ({width,height,pixels:Uint8Array.from(values.flatMap(v=>[v,v,v]))})
test('border median counts each physical perimeter pixel once', () => {
  assert.deepEqual(borderColor(image(3,3,[0,255,0,255,13,255,0,255,0])),[255,255,255])
  assert.deepEqual(borderColor(image(1,4,[0,255,255,0])),[255,255,255])
  assert.deepEqual(borderColor(image(4,1,[0,255,255,0])),[255,255,255])
  assert.deepEqual(borderColor(image(1,1,[23])),[23,23,23])
  assert.deepEqual(borderColor(image(2,2,[0,10,20,30])),[20,20,20])
})
