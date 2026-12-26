import test from 'node:test'
import assert from 'node:assert/strict'
import {baseScene, layer, validate} from '../src/scene.js'

test('array gaps cannot silently survive the scene compiler', () => {
  const create = () => baseScene('Dense scene', {paper:'#ffffff',ink:'#000000'})
  const valid = layer('mark','Mark','ellipse',[1,1])
  const a=create(); a.layers=[valid, ,]
  assert.throws(()=>validate(a), /layer.*(object|entry|dense)/i)
  const b=create(); b.layers=Array(1)
  assert.throws(()=>validate(b), /layer.*(object|entry|dense)/i)
  const c=create(); c.layers=[valid]
  assert.equal(validate(c).compiled.length,1)
  const d=create(); d.layers=[]
  assert.equal(validate(d).compiled.length,0)
})
