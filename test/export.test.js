import {test} from 'node:test'
import assert from 'node:assert/strict'
import {illustration, motifs, replacePetalCount} from '../src/art.js'
import {desmos} from '../src/desmos.js'
import {readEquations, renderEquations} from '../src/read-equations.js'
import {raster, colorMAE} from '../src/raster.js'

for (const motif of motifs) {
  test('independently render exported ' + motif, () => {
    const scene = illustration(motif, {count: 9, phase: 0.17})
    const equations = desmos(scene)
    const error = colorMAE(raster(scene, 72), renderEquations(equations, 72))
    assert(error < 0.003, error)
    equations.expressions[0].latex += '<script>'
    assert.throws(() => readEquations(equations), /unsupported token/)
  })
}

test('petal revisions preserve protected geometry and replace interior equations', () => {
  const original = illustration('bloom', {count: 10, phase: 0.26, scale: 0.92})
  const revised = replacePetalCount(original, 12)
  const locked = scene => scene.layers.filter(entry => entry.locked)
  assert.deepEqual(locked(original), locked(revised))
  assert.equal(revised.layers.filter(entry => /^main_petal_/.test(entry.id)).length, 12)
  assert(colorMAE(raster(original, 64), raster(revised, 64)) > 0.002)
})
