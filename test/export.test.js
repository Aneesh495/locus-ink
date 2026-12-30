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

test('flat exported arithmetic chains obey token bounds without recursive evaluation failure', () => {
  const scene = illustration('bloom', {count: 9, phase: 0.17})
  const equation = desmos(scene)
  const row = equation.expressions.find(item => item.domain !== null)
  assert(row)
  row.latex = '(1' + '+0'.repeat(12000) + ',t)'
  const read = readEquations(equation).find(item => item.id === row.id)
  assert.equal(read.fn[0](0), 1)
  assert.equal(read.fn[1](0.25), 0.25)
  row.latex = '(10000-10000+0.5-0.25,t)'
  assert.equal(readEquations(equation).find(item => item.id === row.id).fn[0](0), 0.25)
})


test('independent equation reader rejects missing rows at the import boundary', () => {
  const document = desmos(illustration('bloom', {count: 9}))
  assert(document.expressions.length > 2)
  for (const rows of [Array(1), [document.expressions[0], , document.expressions[2]], [, document.expressions[1]]]) {
    assert.throws(() => readEquations({...document, expressions: rows}), error =>
      error.code === 'INVALID_PROGRAM' && error.path === 'row')
  }
  assert.equal(readEquations({...document, expressions: []}).length, 0)
  assert.equal(readEquations(document).length, document.expressions.length)
})
