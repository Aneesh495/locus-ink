import {test} from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {illustration} from '../src/art.js'
import {desmos, desmosImport, desmosRows} from '../src/desmos.js'

test('the Desmos importer maps every shape, preserves order and guards the graph', () => {
  const scene = illustration('bloom')
  const doc = desmos(scene)
  const expected = desmosRows(doc)
  const script = desmosImport(scene)
  let rows
  let bounds
  const empty = [{type: 'expression', latex: ''}]
  const calculator = {
    getExpressions: () => empty,
    updateSettings() {},
    setMathBounds(value) { bounds = value },
    setExpressions(value) { rows = value }
  }
  const location = {origin: 'https://www.desmos.com', pathname: '/calculator'}
  runInNewContext(script, {location, Calc: calculator})
  assert.equal(JSON.stringify(rows), JSON.stringify(expected))
  assert.equal(JSON.stringify(bounds), '{"left":-10,"right":10,"bottom":-10,"top":10}')
  assert.equal(rows[0].color, doc.paper)
  assert.equal(rows[1].parametricDomain.max, '1')
  assert.equal(rows[1].lines, true)
  assert(rows.some(row => row.fill && row.parametricDomain))
  empty[0].latex = 'y=x'
  assert.throws(() => runInNewContext(script, {location, Calc: calculator}), /current graph is preserved/)
  assert.throws(() => runInNewContext(script, {location: {...location, origin: 'https://example.com'}, Calc: calculator}), /blank calculator/)
})
