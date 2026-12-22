import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {desmos} from '../src/desmos.js'
import {Editor, protectedState} from '../src/editor.js'
import {png, ppm, pretty} from '../src/files.js'
import {reconstruct} from '../src/fit.js'
import {colorMAE, raster, rgb} from '../src/raster.js'
import {renderEquations} from '../src/read-equations.js'
import {revision, root, checksum} from './provenance.js'

const SIZE = 128

function reference(pair) {
  if (!pair) return undefined
  const width = 48
  const pixels = new Uint8Array(width * width * 3)
  const left = rgb(pair.left)
  const right = rgb(pair.right)
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) pixels.set(x < width / 2 ? left : right, (y * width + x) * 3)
  }
  return {width, height: width, pixels}
}

function probe(image, target) {
  const [x, y, color] = target
  const column = Math.floor((x + 10) / 20 * image.width)
  const row = Math.floor((10 - y) / 20 * image.height)
  const index = (row * image.width + column) * 3
  return {expected: rgb(color), observed: [...image.pixels.subarray(index, index + 3)]}
}

export async function compositionCampaign(source = revision()) {
  const specs = await readFile(join(root, 'fixtures/composition/holdout.json'))
  const corpus = JSON.parse(specs)
  assert.equal(corpus.version, 1)
  assert.equal(corpus.records.length, 12)
  assert.equal(new Set(corpus.records.map(item => item.id)).size, 12)
  const files = {'prompts.json': specs}
  const cases = []
  for (const record of corpus.records) {
    const prompt = ['compose: ' + record.title, ...record.lines].join('\n')
    const input = reference(record.reference)
    const {scene, trace} = reconstruct({text: prompt, image: input})
    assert.equal(trace.input, input ? 'combined' : 'text')
    assert.equal(trace.sampled.length, input ? 2 : 0)
    assert.equal(scene.title, record.title)
    const lock = scene.layers.find(layer => layer.id === record.lock)
    assert(lock?.locked)
    const editor = new Editor(scene)
    assert.throws(() => editor.change(next => {
      next.layers.find(layer => layer.id === record.lock).transform.offset[0] += 1
    }), {code: 'LOCKED'})
    const layer = scene.layers.find(item => !item.locked)
    const revised = editor.change(next => { next.layers.find(item => item.id === layer.id).transform.offset[0] += 0.7 })
    assert.equal(protectedState(revised), protectedState(scene))
    assert.deepEqual(editor.undo(), scene)
    const expected = raster(scene, SIZE)
    const edited = raster(revised, SIZE)
    const hit = probe(expected, record.probe)
    assert.deepEqual(hit.observed, hit.expected, record.id + ' world-coordinate probe')
    const equations = desmos(scene)
    const replay = colorMAE(expected, renderEquations(equations, SIZE))
    const revisedReplay = colorMAE(edited, renderEquations(desmos(revised), SIZE))
    const visualEdit = colorMAE(expected, edited)
    assert(replay <= 0.004 && revisedReplay <= 0.004 && visualEdit > 0.00005, record.id + ' visible equation edit')
    const id = record.id
    files[id + '.scene.json'] = pretty(scene)
    files[id + '.expressions.json'] = pretty(equations)
    files[id + '.edited.scene.json'] = pretty(revised)
    files[id + '.png'] = png(expected)
    files[id + '.edited.png'] = png(edited)
    if (input) files[id + '.ppm'] = ppm(input)
    cases.push({id, mode: trace.input, probe: hit, layers: scene.layers.length, sampled: trace.sampled,
      lock: lock.id, edit: layer.id, visualEdit, replay, revisedReplay})
  }

  const invalid = [
    {text: 'compose: Invalid\na circle gold above later by 2 radius 2', reason: /earlier anchor/},
    {text: 'compose: Invalid\na circle gold at (0,0) radius 1\na circle gold at (2,0) radius 1', reason: /unique/},
    {text: 'compose: Invalid\na star gold at (0,0) points 8.5 radii (2,1)', reason: /outside/},
    {text: 'compose: Invalid\na circle sample at (0,0) radius 1', reason: /sample with a reference/},
    {text: 'compose: Invalid\na ellipse gold at (0,0) radii (2,0)', reason: /outside/},
    {text: 'compose: Invalid\na arc gold at (0,0) radii (2,2) angles 120 20', reason: /reversed domain/}
  ]
  for (const item of invalid) assert.throws(() => reconstruct({text: item.text}), item.reason)
  const report = {version: 1, source, fixtures: checksum(specs), cases, rejected: invalid.length}
  files['report.json'] = pretty(report)
  return {report, files}
}
