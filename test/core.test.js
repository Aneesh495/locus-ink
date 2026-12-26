import {test} from 'node:test'
import assert from 'node:assert/strict'
import {add, cos, tau, v} from '../src/ast.js'
import {baseScene, layer, readScene, validate} from '../src/scene.js'
import {ellipseContains, pointAt, polyline} from '../src/geometry.js'
import {svg} from '../src/svg.js'
import {colorMAE} from '../src/raster.js'

test('analytic ellipse, endpoint inclusion and closed interval subdivision', () => {
  const scene = baseScene('Analytic', {paper: '#ffffff', ink: '#000000'})
  scene.layers.push(layer('disc', 'Disc', 'ellipse', [2, 1]))
  const [entry] = validate(scene).compiled
  assert.deepEqual(pointAt(entry, 0), [2, 0])
  assert(ellipseContains(entry, 2, 0))
  assert(!ellipseContains(entry, 2.00001, 0))
  const points = polyline(entry, 20)
  assert.deepEqual(points[0], pointAt(entry, 0))
  assert.deepEqual(points.at(-1), pointAt(entry, tau))
  assert.match(svg(scene), /<ellipse/)
})

test('validation checks the whole coefficient range and rejects undeclared payloads', () => {
  const scene = baseScene('Ranges', {paper: '#ffffff', ink: '#000000'})
  scene.parameters.push({id: 'r', label: 'Radius', value: 2, range: [1, 4], step: 1})
  scene.layers.push(layer('disc', 'Disc', 'ellipse', [v('r'), 1]))
  assert.deepEqual(readScene(JSON.stringify(scene)), scene)
  scene.layers[0].equations[0] = add(v('r'), -2)
  assert.throws(() => validate(scene), /stay positive/)
  scene.layers[0].equations[0] = cos(v('t'))
  assert.throws(() => validate(scene), /undefined scalar/)
  scene.image = 'data:image/png;base64,AAAA'
  assert.throws(() => validate(scene), /expected fields/)
})

test('curve sensitivities agree with analytic finite-sum derivatives', async () => {
  const {tangent, mul, sin} = await import('../src/ast.js')
  const equation = ['sum', 1, 3, mul(v('a'), sin(mul(v('i'), v('t'))))]
  const values = new Map([['a', 1.5]])
  const point = 0.63
  const expected = [1, 2, 3].reduce((sum, i) => sum + Math.sin(i * point), 0)
  const rate = [1, 2, 3].reduce((sum, i) => sum + i * Math.cos(i * point), 0)
  const [value, dt] = tangent(equation, values, 't')(point)
  const [, da] = tangent(equation, values, 'a')(point)
  assert(Math.abs(value - 1.5 * expected) < 1e-12)
  assert(Math.abs(dt - 1.5 * rate) < 1e-12)
  assert(Math.abs(da - expected) < 1e-12)
})

test('color error requires a complete nonempty RGB sample grid', () => {
  const a={width:1,height:1,pixels:Uint8Array.of(0,0,0)}
  const b={width:1,height:1,pixels:Uint8Array.of(255,0,0)}
  assert.equal(colorMAE(a,b),1/3)
  assert.equal(colorMAE(b,a),1/3)
  assert.throws(()=>colorMAE(a,{...b,pixels:Uint8Array.of(255,0)}),/channel counts/)
  assert.throws(()=>colorMAE({...a,pixels:Uint8Array.of(0,0)},b),/channel counts/)
  assert.throws(()=>colorMAE({...a,width:0,pixels:new Uint8Array()}, {...a,width:0,pixels:new Uint8Array()}),/nonempty/)
})
