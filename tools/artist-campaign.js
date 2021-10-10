import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {desmos} from '../src/desmos.js'
import {protectedState} from '../src/editor.js'
import {png, pretty, readPPM, writeBundle} from '../src/files.js'
import {reconstruct, vectorBaseline} from '../src/fit.js'
import {borderColor} from '../src/observation.js'
import {colorMAE, raster, rgb} from '../src/raster.js'
import {renderEquations} from '../src/read-equations.js'
import {validate} from '../src/scene.js'
import {adaptiveTiles} from './adaptive-tiles.js'
import {evaluationBudget, reviseGallery} from './campaign.js'
import {metrics} from './metrics.js'
import {checksum, manifest, revision, root} from './provenance.js'

const directory = join(root, 'fixtures', 'artist')
const modes = ['text', 'image', 'combined']
const corpus = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))
const model = JSON.parse(await readFile(join(root, 'models', 'proposal.json'), 'utf8'))

function measured(calculate) {
  const start = performance.now()
  const cpu = process.cpuUsage()
  const result = calculate()
  const usage = process.cpuUsage(cpu)
  return {result, wallMs: performance.now() - start, cpuMs: (usage.user + usage.system) / 1000}
}

function sceneScore(target, background, scene) {
  const actual = raster(scene, 48, 48, 1)
  const predictedPaper = rgb(scene.palette[scene.background])
  const complexity = validate(scene)
  return {...metrics(target, actual, background, predictedPaper), layers: scene.layers.length,
    nodes: complexity.nodes, editable: scene.layers.filter(layer => !layer.locked).length}
}

function editCheck(scene, id, files) {
  const render = raster(scene, 128)
  const equations = desmos(scene)
  const replay = renderEquations(equations, 128)
  const delta = colorMAE(render, replay)
  const edit = reviseGallery(scene)
  const edited = raster(edit.scene, 128)
  const paired = renderEquations(desmos(edit.scene), 128)
  const editedReplayDelta = colorMAE(edited, paired)
  assert.equal(protectedState(scene), protectedState(edit.scene))
  files[id + '.scene.json'] = pretty(scene)
  files[id + '.expressions.json'] = pretty(equations)
  files[id + '.png'] = png(render)
  files[id + '.edited.scene.json'] = pretty(edit.scene)
  return {rendererDelta: delta, editedReplayDelta, editDelta: edit.delta, editedLayer: edit.layer,
    verified: delta <= 0.004 && editedReplayDelta <= 0.004 && edit.delta > 0}
}

const median = values => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function summarizeArtist(rows) {
  const collection = {}
  for (const row of rows) {
    for (const [method, stats] of Object.entries(row.methods)) {
      if (!Object.hasOwn(stats, 'iou')) continue
      const key = [row.collection, row.mode, method].join('/')
      ;(collection[key] ??= []).push(stats)
    }
  }
  const text = rows.filter(row => row.mode === 'text')
  const measures = Object.fromEntries(Object.entries(collection).map(([key, values]) => {
    const summary = Object.fromEntries(['colorMAE', 'iou', 'boundaryPx', 'layers', 'editable', 'cpuMs', 'wallMs']
      .map(metric => [metric, median(values.map(value => value[metric]))]))
    return [key, {count: values.length, ...summary}]
  }))
  return {
    measures, visualTargets: rows.length - text.length, textTargets: text.length,
    unsupportedText: text.filter(row => row.methods.learned.status === 'UNSUPPORTED_INTENT').length,
    visualEditsVerified: rows.filter(row => row.edit?.verified).length,
    visualCriterion: Object.fromEntries(Object.entries(measures)
      .filter(([key]) => key.endsWith('/learned')).map(([key, value]) => [key, value.iou >= 0.55]))
  }
}

export async function artistCampaign(source = revision()) {
  assert.equal(corpus.version, 1)
  assert.deepEqual(corpus.modes, modes)
  assert.equal(corpus.records.length, 24)
  assert.equal(new Set(corpus.records.map(record => record.id)).size, 24)
  const files = {}
  const rows = []
  for (const [key, source] of Object.entries(corpus.sources)) {
    const terms = await readFile(join(directory, key + '-LICENSE.txt'))
    assert.equal(checksum(terms), source.licenseSha256)
    files[key + '-LICENSE.txt'] = terms
  }
  for (const [index, record] of corpus.records.entries()) {
    assert.match(record.id, /^[a-z0-9-]+$/)
    assert.equal(record.file, record.id + '.ppm')
    const bytes = await readFile(join(directory, record.file))
    assert.equal(checksum(bytes), record.referenceSha256)
    const target = readPPM(bytes)
    const background = borderColor(target)
    files[record.file] = bytes
    for (const [modeIndex, mode] of modes.entries()) {
      const text = mode === 'image' ? '' : record.prompt
      const image = mode === 'text' ? undefined : target
      const id = record.id + '-' + mode
      const methods = {}
      let edit = null
      let result
      const ordering = (index + modeIndex) % 2 ? ['learned', 'handcrafted'] : ['handcrafted', 'learned']
      for (const method of ordering) {
        try {
          const measurement = measured(() => reconstruct({image, text, method, model, ...evaluationBudget}))
          const {result: fit, ...runtime} = measurement
          methods[method] = {
            ...sceneScore(target, background, fit.scene), ...runtime,
            status: fit.trace.intentStatus, selected: fit.trace.selected
          }
          if (method === 'learned') result = fit
        } catch (error) {
          if (error.code !== 'UNSUPPORTED_INTENT') throw error
          methods[method] = {status: error.code}
        }
      }
      if (image && result) {
        const budget = result.scene.layers.length
        assert(budget >= 1, 'nonempty artist reference produced no program')
        const vector = measured(() => vectorBaseline(target, budget))
        methods.vector = {...sceneScore(target, background, vector.result), cpuMs: vector.cpuMs, wallMs: vector.wallMs,
          status: 'baseline'}
        const tiles = measured(() => adaptiveTiles(target, budget))
        methods.adaptive = {...metrics(target, tiles.result, background, borderColor(tiles.result)),
          layers: tiles.result.units, nodes: null, editable: 0, cpuMs: tiles.cpuMs, wallMs: tiles.wallMs, status: 'baseline'}
        assert(methods.vector.layers <= budget && methods.adaptive.layers <= budget)
        edit = editCheck(result.scene, id, files)
      }
      rows.push({id, reference: record.id, collection: record.collection, motif: record.motif, mode, ordering, methods, edit})
    }
  }
  files['fixtures.json'] = pretty(corpus)
  return {files, report: {version: 1, source, corpus: corpus.id, budget: evaluationBudget,
    platform: {node: process.version, platform: process.platform, arch: process.arch}, rows, ...summarizeArtist(rows)}}
}

export async function writeArtistCampaign(directory) {
  const {files, report} = await artistCampaign()
  files['report.json'] = pretty(report)
  files['manifest.json'] = pretty(manifest(files))
  return await writeBundle(directory, files)
}
