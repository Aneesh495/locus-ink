import {reconstruct, rasterBaseline, vectorBaseline} from '../src/fit.js'
import {colorMAE, raster, rgb} from '../src/raster.js'
import {borderColor} from '../src/observation.js'
import {validate} from '../src/scene.js'
import {example, observation, SPLITS} from './splits.js'
import {metrics} from './metrics.js'

export const evaluationBudget = Object.freeze({maxLayers: 80, candidates: 4})
export const modes = ['text', 'image', 'combined']
export const galleryIndex = Array.from({length: 20}, (_, i) => i * 3 + i % 3)

export function evaluate(models, selected) {
  const rows = []
  const gallery = []
  for (let index = 0; index < SPLITS.heldout.count; index++) {
    const record = example('heldout', index)
    const mode = modes[index % modes.length]
    const {scene: truth, render: target} = observation(record, 48, false)
    const {render: noisy} = observation(record)
    const text = mode === 'image' ? '' : record.text
    const image = mode === 'text' ? undefined : noisy
    const expectedPaper = rgb(truth.palette[truth.background])
    const outcomes = {}
    function measure(scene, elapsedMs, selectedId) {
      const {nodes, samples} = validate(scene)
      const picture = raster(scene, 48, 48, 1)
      return {...metrics(target, picture, expectedPaper, rgb(scene.palette[scene.background])), wallMs: elapsedMs,
        layers: scene.layers.length, nodes, samples, editable: scene.layers.filter(layer => !layer.locked).length,
        sliders: scene.parameters.length, selected: selectedId}
    }
    for (const [name, model] of [['handcrafted', null], ...models.map(model => ['seed_' + model.seed, model])]) {
      const begin = performance.now()
      const result = reconstruct({text, image, model, ...evaluationBudget, method: model ? 'learned' : 'handcrafted'})
      outcomes[name] = measure(result.scene, performance.now() - begin, result.trace.selected)
      if (model?.seed === selected && galleryIndex.includes(index)) {
        gallery.push({record, mode, scene: result.scene, trace: result.trace, reference: noisy})
      }
    }
    if (image) {
      const start = performance.now()
      const baseline = vectorBaseline(image, evaluationBudget.maxLayers)
      outcomes.vector = measure(baseline, performance.now() - start, 'component-moments')
      const rasterStart = performance.now()
      const tiles = rasterBaseline(image, evaluationBudget.maxLayers)
      outcomes.raster = {...metrics(target, tiles, expectedPaper, borderColor(tiles)), wallMs: performance.now() - rasterStart,
        layers: tiles.units, nodes: null, samples: null, editable: 0, sliders: 0, selected: 'mean-color-tiles'}
    }
    rows.push({id: record.id, motif: record.motif, mode, outcomes})
  }
  return {rows, gallery}
}

export function aggregate(rows) {
  const groups = {}
  for (const row of rows) {
    for (const [method, outcome] of Object.entries(row.outcomes)) {
      for (const mode of [row.mode, 'all']) {
        const key = method + '/' + mode
        ;(groups[key] ??= []).push(outcome)
      }
    }
  }
  return Object.fromEntries(Object.entries(groups).map(([key, values]) => {
    const mean = metric => values.reduce((sum, value) => sum + value[metric], 0) / values.length
    return [key, {targets: values.length, colorMAE: mean('colorMAE'), iou: mean('iou'),
      boundaryPx: mean('boundaryPx'), layers: mean('layers'), editable: mean('editable'), wallMs: mean('wallMs')}]
  }))
}

export function reviseGallery(scene) {
  const next = structuredClone(scene)
  const before = raster(next, 48, 48, 1)
  for (const entry of next.layers.toReversed()) {
    if (entry.locked) continue
    const start = entry.transform.offset[0]
    entry.transform.offset[0] += 0.4
    const delta = colorMAE(before, raster(next, 48, 48, 1))
    if (delta >= 0.00005) return {scene: next, layer: entry.id, delta}
    entry.transform.offset[0] = start
  }
  throw Error('No visible editable layer')
}
