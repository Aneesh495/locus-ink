import assert from 'node:assert/strict'
import {readFile, readdir} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {desmos} from '../src/desmos.js'
import {protectedState} from '../src/editor.js'
import {png, ppm, pretty} from '../src/files.js'
import {colorMAE, raster} from '../src/raster.js'
import {readEquations, renderEquations} from '../src/read-equations.js'
import {readScene} from '../src/scene.js'
import {svg} from '../src/svg.js'
import {aggregate, evaluate, evaluationBudget, galleryIndex, reviseGallery} from './campaign.js'
import {conformance} from './conformance.js'
import {checksum, manifest, revision, sourceHashes} from './provenance.js'
import {example, SPLITS} from './splits.js'
import {SEEDS, EPOCHS, trainAll} from './training.js'

try {

const dir = resolve(process.argv[2] || '.evidence/acceptance')
const expectedSha = process.argv[3] || revision()
const load = name => readFile(join(dir, name))
const meta = JSON.parse(await load('manifest.json'))
const inventory = await sourceHashes()
const directory = await readdir(dir, {withFileTypes: true})
assert(directory.length <= 220 && directory.every(entry => entry.isFile() && /^[a-z0-9_.-]+$/.test(entry.name)))
const files = Object.fromEntries(await Promise.all(directory.filter(file => file.name !== 'manifest.json')
  .map(async ({name}) => {
    const contents = await load(name)
    assert(contents.length <= 2_500_000, 'evidence file too large')
    return [name, contents]
  })))
const parse = (files, name) => JSON.parse(files[name + '.json'].toString('utf8'))

function integrity(files, meta) {
  assert.equal(meta.version, 1, 'manifest version')
  assert.equal(meta.source, expectedSha, 'source revision')
  assert.deepEqual(meta.sourceFiles, inventory, 'source identities')
  assert.deepEqual(meta.files, manifest(files), 'capture checksums')
}

function revisionChecks(files) {
  const report = parse(files, 'revision')
  const initial = readScene(files['initial-scene.json'].toString('utf8'))
  const revised = readScene(files['revised-scene.json'].toString('utf8'))
  assert.equal(protectedState(initial), protectedState(revised), 'protected scene changed')
  assert.deepEqual(report.locked, revised.layers.filter(layer => layer.locked).map(layer => layer.id), 'lock inventory')
  for (const [name, scene, count] of [['initial', initial, 8], ['revised', revised, 12]]) {
    const equations = parse(files, name + '-equations')
    readEquations(equations)
    assert.deepEqual(equations, desmos(scene), 'equations must derive from source scene')
    const primary = raster(scene, 128)
    const replay = renderEquations(equations, 128)
    const delta = colorMAE(primary, replay)
    assert.equal(report.stages[name].petals, count, 'reported petal count')
    assert.equal(scene.layers.filter(layer => /^main_petal_/.test(layer.id)).length, count, 'actual petal count')
    assert(delta < 0.004 && Math.abs(delta - report.stages[name].rendererDelta) < 1e-8, 'revision replay tolerance')
    assert.equal(checksum(svg(scene)), checksum(files[name + '.svg']), 'SVG source identity')
    assert.equal(checksum(png(primary)), checksum(files[name + '.png']), 'primary render identity')
    assert.equal(checksum(png(replay)), checksum(files[name + '-replay.png']), 'equation replay image mismatch')
  }
  const change = colorMAE(raster(initial, 128), raster(revised, 128))
  assert(change > 0.002 && Math.abs(change - report.changedImage) < 1e-8, 'revision visibly changes the interior')
  return {change, initial, revised}
}

function coverage(files) {
  const training = parse(files, 'training')
  assert.deepEqual(training.runs.map(run => run.seed), SEEDS, 'training seeds')
  assert(training.runs.every(run => run.steps === EPOCHS * SPLITS.train.count && run.loss.length === EPOCHS), 'optimizer steps')
  const {recipe, records} = parse(files, 'splits')
  assert.deepEqual(recipe, SPLITS, 'independent split recipe')
  for (const split of Object.keys(SPLITS)) {
    assert.deepEqual(records[split], Array.from({length: SPLITS[split].count}, (_, index) => example(split, index)), 'split membership')
  }
  const attempts = parse(files, 'benchmark')
  assert.deepEqual(attempts.budget, evaluationBudget, 'reconstruction budget')
  assert.equal(attempts.rows.length, SPLITS.heldout.count, 'evaluation target count')
  assert.deepEqual(attempts.rows.map(row => row.id), records.heldout.map(record => record.id), 'evaluation membership')
  assert.deepEqual(attempts.byMethod, aggregate(attempts.rows), 'benchmark aggregate')
  const gallery = parse(files, 'gallery')
  assert.deepEqual(gallery.indices, galleryIndex, 'gallery selection')
  assert.deepEqual(gallery.items.map(row => row.id), galleryIndex.map(index => 'heldout_' + index), 'gallery membership')
  return {training, attempts, gallery}
}

function jsonEdit(files, name, mutate) {
  const value = parse(files, name)
  mutate(value)
  files[name + '.json'] = Buffer.from(pretty(value))
}

function negativeControls() {
  const tests = [
    ['coefficient outside slider domain', captures => jsonEdit(captures, 'initial-scene', scene => { scene.parameters[0].value = 30 }),
      revisionChecks, /outside/],
    ['embedded image in equation export', captures => jsonEdit(captures, 'revised-equations', equations => { equations.image = 'data:image/png;base64,AAAA' }),
      revisionChecks, /expected fields/],
    ['changed protected silhouette', captures => jsonEdit(captures, 'revised-scene', scene => {
      scene.layers.find(layer => layer.id === 'main_shell').transform.offset[0] += 0.2
    }), revisionChecks, /protected scene changed/],
    ['forged replay PNG', captures => { captures['revised-replay.png'] = captures['initial-replay.png'] },
      revisionChecks, /equation replay image mismatch/],
    ['omitted held-out target', captures => jsonEdit(captures, 'benchmark', benchmark => {
      benchmark.rows.pop()
      benchmark.byMethod = aggregate(benchmark.rows)
    }), coverage, /evaluation target count/],
    ['forged training step count', captures => jsonEdit(captures, 'training', summary => { summary.runs[0].steps = 7999 }),
      coverage, /optimizer steps/]
  ]
  for (const [name, mutate, check, reason] of tests) {
    const forged = {...files}
    mutate(forged)
    integrity(forged, {...meta, files: manifest(forged)})
    assert.throws(() => check(forged), reason, name)
  }
  return tests.map(([name]) => name)
}

integrity(files, meta)
const conformed = conformance()
assert.deepEqual(parse(files, 'conformance'), conformed.summary)
assert.deepEqual(parse(files, 'open-boundary-scene'), conformed.scene)
assert.deepEqual(parse(files, 'open-boundary-fit'), conformed.fitted)
assert.equal(checksum(files['open-boundary.png']), checksum(png(conformed.image)))
const {training, attempts, gallery} = coverage(files)
const {change} = revisionChecks(files)
const controls = negativeControls()

const rerun = trainAll()
assert.equal(rerun.selected, training.selected, 'validation seed selection')
for (const [index, run] of rerun.runs.entries()) {
  const captured = parse(files, 'model-' + run.model.seed)
  assert.deepEqual(captured, run.model, 'scratch checkpoint replay')
  assert.deepEqual(training.runs[index], run.summary, 'training trace replay')
}
const evaluations = evaluate(rerun.runs.map(run => run.model), training.selected)
const deterministic = rows => rows.map(row => ({...row,
  outcomes: Object.fromEntries(Object.entries(row.outcomes).map(([method, {wallMs, ...values}]) => [method, values]))}))
assert.deepEqual(deterministic(attempts.rows), deterministic(evaluations.rows), 'metric replay')
for (const [index, item] of evaluations.gallery.entries()) {
  const {scene, reference, record, trace} = item
  const id = record.id
  const traceCapture = parse(files, id + '-trace')
  assert.equal(traceCapture.selected, trace.selected, 'fit selection')
  const comparable = ({renderMs, ...row}) => JSON.parse(JSON.stringify(row))
  assert.deepEqual(traceCapture.alternatives.map(comparable), trace.alternatives.map(comparable), 'fit alternatives')
  const equations = parse(files, id + '-equations')
  const primary = raster(scene, 128)
  const replay = renderEquations(equations, 128)
  const delta = colorMAE(primary, replay)
  assert(delta < 0.004, 'gallery equation comparison')
  const edit = reviseGallery(scene)
  assert.deepEqual(gallery.items[index], {id, mode: item.mode, motif: record.motif, layers: scene.layers.length,
    rendererDelta: delta, editedLayer: edit.layer, editDelta: edit.delta})
  assert.equal(protectedState(scene), protectedState(edit.scene))
  assert.equal(checksum(pretty(scene)), checksum(files[id + '-scene.json']), 'gallery scene identity')
  assert.equal(checksum(pretty(edit.scene)), checksum(files[id + '-edited.json']), 'edited gallery scene identity')
  assert.deepEqual(equations, desmos(scene))
  assert.equal(checksum(ppm(reference)), checksum(files[id + '-reference.ppm']))
  assert.equal(checksum(png(primary)), checksum(files[id + '-render.png']))
  assert.equal(checksum(png(replay)), checksum(files[id + '-replay.png']))
}
console.log(pretty({verified: true, source: meta.source, gallery: gallery.items.length, targets: attempts.rows.length,
  programs: conformed.summary.legal + conformed.summary.invalid, seeds: SEEDS, changedImage: change, negativeControls: controls}))
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not verify evidence: ' + reason);
  process.exitCode = 1;
}
