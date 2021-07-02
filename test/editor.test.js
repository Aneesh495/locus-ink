import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Editor, protectedState} from '../src/editor.js'
import {illustration} from '../src/art.js'
import {v} from '../src/ast.js'

test('a protected dependency blocks an edit atomically and history remains reversible', () => {
  const original = illustration('bloom')
  original.layers.find(layer => layer.id === 'main_shell').equations[0] = v('main_roll')
  const editor = new Editor(original)
  assert.throws(() => editor.change(scene => { scene.parameters[1].value = 0.2 }), /protected layer or dependency/)
  assert.throws(() => editor.change(scene => { scene.palette.shade = '#ffffff' }), /protected layer/)
  assert.equal(editor.revision, 0)
  assert(!editor.canUndo)
  editor.change(scene => { scene.palette.hot = '#ffaa66' })
  assert.equal(protectedState(editor.scene), protectedState(original))
  assert.deepEqual(editor.undo(), original)
  assert.equal(editor.redo().palette.hot, '#ffaa66')
  editor.lock('main_shell', false)
  editor.change(scene => { scene.parameters[1].value = 0.2 })
  assert.equal(editor.scene.parameters[1].value, 0.2)
})

test('a failed AST update does not replace the document or mutate history', () => {
  const original = illustration('coast')
  const editor = new Editor(original)
  assert.throws(() => editor.change(scene => { scene.layers[1].domain.reverse() }), /reversed domain/)
  assert.deepEqual(editor.scene, original)
  assert(!editor.canUndo)
})
