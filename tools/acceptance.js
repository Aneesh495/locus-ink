import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {illustration, replacePetalCount} from '../src/art.js'
import {desmos} from '../src/desmos.js'
import {protectedState} from '../src/editor.js'
import {png, ppm, pretty, writeBundle} from '../src/files.js'
import {reconstruct} from '../src/fit.js'
import {colorMAE, raster} from '../src/raster.js'
import {renderEquations} from '../src/read-equations.js'
import {svg} from '../src/svg.js'
import {aggregate, evaluate, evaluationBudget, galleryIndex, reviseGallery} from './campaign.js'
import {conformance} from './conformance.js'
import {manifest, revision, sourceHashes} from './provenance.js'
import {example, SPLITS} from './splits.js'
import {trainAll} from './training.js'

const out = process.argv[2] || '.evidence/acceptance'
const source = revision()
const inventory = await sourceHashes()
const files = {}
function json(name, value) { files[name + '.json'] = pretty(value) }

const g01 = conformance()
json('conformance', g01.summary)
json('open-boundary-scene', g01.scene)
json('open-boundary-fit', g01.fitted)
files['open-boundary.png'] = png(g01.image)
console.log('Conformance: ' + g01.summary.legal + ' legal and ' + g01.summary.invalid + ' invalid programs')

const {selected, runs} = trainAll()
for (const {model} of runs) json('model-' + model.seed, model)
json('splits', {recipe: SPLITS, records: Object.fromEntries(Object.keys(SPLITS).map(split =>
  [split, Array.from({length: SPLITS[split].count}, (_, index) => example(split, index))])), license: 'CC0-1.0'})
const training = {selected, runs: runs.map(run => run.summary)}
json('training', training)
assert.deepEqual(JSON.parse(await readFile(new URL('../models/proposal.json', import.meta.url))),
  runs.find(run => run.model.seed === selected).model)
console.log('Training: ' + runs.map(run => run.summary.seed + '=' + run.summary.steps).join(', '))

const result = evaluate(runs.map(run => run.model), selected)
const summary = {budget: evaluationBudget, rows: result.rows, byMethod: aggregate(result.rows)}
json('benchmark', summary)
console.log('Benchmarks: ' + result.rows.length + ' held-out targets, ' + result.gallery.length + ' gallery programs')
assert.equal(result.gallery.length, 20)

const gallery = []
for (const item of result.gallery) {
  const {record, mode, scene, trace, reference} = item
  const id = record.id
  const ref = raster(scene, 128)
  const equations = desmos(scene)
  const rendererDelta = colorMAE(ref, renderEquations(equations, 128))
  assert(rendererDelta < 0.004)
  const revision = reviseGallery(scene)
  assert.equal(protectedState(scene), protectedState(revision.scene))
  json(id + '-scene', scene)
  json(id + '-equations', equations)
  json(id + '-trace', trace)
  json(id + '-edited', revision.scene)
  files[id + '-reference.ppm'] = ppm(reference)
  files[id + '-render.png'] = png(ref)
  files[id + '-replay.png'] = png(renderEquations(equations, 128))
  gallery.push({id, mode, motif: record.motif, layers: scene.layers.length, rendererDelta,
    editedLayer: revision.layer, editDelta: revision.delta})
}
json('gallery', {indices: galleryIndex, items: gallery})

const model = runs.find(run => run.model.seed === selected).model
const reference = raster(illustration('bloom', {count: 8, phase: 0.12, offset: [0.58, -0.38]}), 96)
const start = reconstruct({text: 'Overlapping flowers with alternating petals, 8 petals and protect the silhouette', image: reference, model})
const revised = replacePetalCount(start.scene, 12)
const stages = {}
for (const [name, scene] of [['initial', start.scene], ['revised', revised]]) {
  const begin = performance.now()
  files[name + '.svg'] = svg(scene)
  const previewMs = performance.now() - begin
  const full = performance.now()
  const equations = desmos(scene)
  const render = raster(scene, 128)
  const replay = renderEquations(equations, 128)
  const replayMs = performance.now() - full
  const rendererDelta = colorMAE(render, replay)
  assert(rendererDelta < 0.004)
  files[name + '.png'] = png(render)
  files[name + '-replay.png'] = png(replay)
  json(name + '-scene', scene)
  json(name + '-equations', equations)
  stages[name] = {petals: scene.layers.filter(layer => /^main_petal_/.test(layer.id)).length, previewMs, replayMs, rendererDelta}
}
assert.equal(protectedState(start.scene), protectedState(revised))
files['revision-reference.ppm'] = ppm(reference)
json('revision-fit', start.trace)
json('revision', {stages, locked: revised.layers.filter(layer => layer.locked).map(layer => layer.id),
  changedImage: colorMAE(raster(start.scene, 128), raster(revised, 128))})
json('manifest', {version: 1, source, runtime: {node: process.version, platform: process.platform, arch: process.arch},
  sourceFiles: inventory, files: manifest(files)})
console.log(await writeBundle(out, files))
