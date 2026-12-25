import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Editor} from '../src/editor.js'
import {illustration} from '../src/art.js'

test('committed document and redo history are independent of a retained editor draft', () => {
  const original = illustration('bloom')
  const editor = new Editor(original)
  let retained
  editor.change(draft => {
    retained = draft
    draft.palette.hot = '#ffaa66'
  })
  const committed = editor.scene
  retained.palette.hot = '#000000'
  retained.layers[0].domain.reverse()
  assert.deepEqual(editor.scene, committed)
  assert.equal(editor.revision, 1)
  assert.deepEqual(editor.undo(), original)
  assert.deepEqual(editor.redo(), committed)
})
