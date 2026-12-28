import {test} from 'node:test'
import assert from 'node:assert/strict'
import {desmos} from '../src/desmos.js'
import {reconstruct} from '../src/fit.js'
import {checkPolygon} from '../src/polygon.js'
import {pointAt} from '../src/geometry.js'
import {renderEquations} from '../src/read-equations.js'
import {baseScene, layer, validate} from '../src/scene.js'
import {raster, colorMAE} from '../src/raster.js'

test('composition resolves an earlier anchor and exports exact paths', () => {
  const {scene, trace} = reconstruct({text: 'compose: Chapel\nbase rectangle mint at (0,0) size (4,3)\nroof triangle gold above base by 2.5 size (4.2,2)'})
  assert.equal(trace.method, 'composition')
  assert.deepEqual(scene.layers[1].transform.offset, [0, 2.5])
  const exported = desmos(scene)
  assert.equal(colorMAE(raster(scene, 64), renderEquations(exported, 64)), 0)
  const [entry] = validate(scene).compiled
  assert.deepEqual(pointAt(entry, 0), [-2, -1.5])
  exported.expressions[0].latex = '\\operatorname{polygon}((0,0),(3,3),(3,0),(0,3))'
  assert.throws(() => renderEquations(exported), /cross/)
})

test('composition enforces bounds and signed polygon validity', () => {
  assert.throws(() => reconstruct({text: 'compose: Auto\na ellipse gold at (0,0) radii (2,0)'}), /outside/)
  const scene = baseScene('Bad polygon', {paper: '#ffffff', ink: '#202ca1'})
  scene.layers.push(layer('a', 'Crossed', 'polygon', [[0, 3, 3, 0], [0, 3, 0, 3]]))
  assert.throws(() => validate(scene), /cross/)
})


test('polygon area acceptance is stable when small valid geometry is translated', () => {
  for (const offset of [0, 16, 255]) {
    const vertices = [[offset,offset],[offset+0.001,offset],
      [offset+0.001,offset+0.000500000001],[offset,offset+0.000500000001]]
    const twiceArea = 2*(vertices[1][0]-offset)*(vertices[2][1]-offset)
    assert.ok(twiceArea > 1e-6)
    assert.deepEqual(checkPolygon(vertices, 256, 'small polygon'), vertices)
    assert.deepEqual(checkPolygon([...vertices].reverse(), 256, 'reversed polygon'), [...vertices].reverse())
  }
})

test('translated polygons genuinely below the area threshold are rejected', () => {
  const offset=240
  const vertices=[[offset,offset],[offset+0.001,offset],
    [offset+0.001,offset+0.000499998],[offset,offset+0.000499998]]
  const twiceArea=2*(vertices[1][0]-offset)*(vertices[2][1]-offset)
  assert.ok(twiceArea < 1e-6)
  assert.throws(()=>checkPolygon(vertices, 256, 'near-degenerate polygon'), /no area/)
})
