import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compile, tangent, add, mul, v} from '../src/ast.js'

test('finite sum indices are constants in the local tangent scope', () => {
  const expressions = [
    [['sum', 1, 3, v('i')], 6, 0],
    [['sum', -2, 2, mul(v('a'), v('i'))], 0, 0],
    [['sum', 1, 3, add(v('a'), mul(v('i'), v('i')))], 20, 3],
  ]
  const values = new Map([['a', 2]])
  for (const [expression, result, da] of expressions) {
    assert.equal(compile(expression, values)(0), result)
    const [value, di] = tangent(expression, values, 'i')(0)
    assert.equal(value, result)
    assert.equal(di, 0)
    assert.equal(tangent(expression, values, 'a')(0)[1], da)
  }
})
