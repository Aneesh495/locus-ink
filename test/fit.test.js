import {test} from 'node:test'
import assert from 'node:assert/strict'
import {illustration} from '../src/art.js'
import {reconstruct} from '../src/fit.js'
import {raster} from '../src/raster.js'
import {register, visibilityLoss} from '../src/registration.js'

test('registration gradient matches central differences away from grid knots', () => {
  const source = raster(illustration('coast'), 18)
  const target = raster(illustration('coast', {phase: 0.4, offset: [0.8, -0.4]}), 18)
  const values = [0.36, -0.27, 1.035]
  const {gradient} = visibilityLoss(source, target, values)
  for (let dimension = 0; dimension < values.length; dimension++) {
    const delta = 1e-6
    const low = values.map((value, i) => value - (i === dimension ? delta : 0))
    const high = values.map((value, i) => value + (i === dimension ? delta : 0))
    const finite = (visibilityLoss(source, target, high).loss - visibilityLoss(source, target, low).loss) / (2 * delta)
    assert(Math.abs(finite - gradient[dimension]) < 1e-7)
  }
})

test('mixed reconstruction respects explicit count and uses real registration', () => {
  const reference = raster(illustration('bloom', {count: 9, offset: [0.7, -0.55]}), 48)
  const fit = reconstruct({text: 'overlapping flowers with 9 petals and lock the silhouette', image: reference, candidates: 2})
  assert.equal(fit.trace.input, 'combined')
  assert(fit.trace.selected.endsWith('registered'))
  assert.equal(fit.scene.layers.filter(entry => entry.id.startsWith('main_petal_')).length, 9)
  assert(fit.trace.alternatives.some(row => row.registration?.accepted > 0))
  assert(fit.trace.selectedStats.colorMAE < 0.06)
})

test('an irregular image-only silhouette produces harmonic equation alternatives', () => {
  const reference = raster(illustration('vessel', {count: 7, phase: 0.42}), 48)
  const fit = reconstruct({image: reference, candidates: 2})
  assert(fit.trace.alternatives.some(alternative => alternative.id === 'harmonic-contours-6'))
  assert(fit.trace.alternatives.some(alternative => alternative.id === 'segmented-regions'))
  assert(fit.trace.selectedStats.colorMAE < 0.06)
})

test('image-only search retains fine tidal contours in a frozen noisy fixture', async () => {
  const {readFile} = await import('node:fs/promises')
  const {example, observation} = await import('../tools/splits.js')
  const model = JSON.parse(await readFile(new URL('../models/proposal.json', import.meta.url)))
  const {render} = observation(example('heldout', 22))
  const fit = reconstruct({image: render, model, candidates: 4, maxLayers: 80})
  assert.match(fit.trace.selected, /^coast-/)
  assert(fit.scene.layers.filter(entry => entry.id.startsWith('wave_')).length >= 6)
  assert(fit.trace.selectedStats.coverageLoss < 0.20)
})

test('nested contours preserve an opening on an unseen ring fixture', async () => {
  const {baseScene, layer} = await import('../src/scene.js')
  const {nestedContours} = await import('../src/fit.js')
  const program = baseScene('Analytic ring', {paper: '#ffffff', ink: '#161618'})
  program.layers.push(layer('edge', 'Outer circle', 'ellipse', [5.4, 5.4], {color: 'ink'}),
    layer('hole', 'Open center', 'ellipse', [3.8, 3.8], {color: 'paper', z: 1}))
  const reference = raster(program, 48, 48, 1)
  const derived = nestedContours(reference, 40)
  const output = raster(derived, 48, 48, 1)
  assert(derived.layers.some(shape => shape.label === 'Opening contour'))
  assert.equal(output.pixels[(24 * 48 + 24) * 3], 255)
  assert(output.pixels[(24 * 48 + 35) * 3] < 40)
  assert.throws(() => reconstruct({text: 'A robot head'}), {code: 'UNSUPPORTED_INTENT'})
  const fallback = reconstruct({text: 'A robot head', image: reference})
  assert.equal(fallback.trace.intentStatus, 'reference-only')
})

// Vertical search bounds must scale with height independently of width.
test('rectangular registration can recover tall-image vertical translations', () => {
  const width = 8, height = 48
  const image = top => {
    const pixels = new Uint8Array(width * height * 3).fill(255)
    for (let y = top; y < top + 6; y++) {
      for (let x = 2; x < 6; x++) pixels.fill(0, (y * width + x) * 3, (y * width + x + 1) * 3)
    }
    return {width,height,pixels}
  }
  const fitted = register(image(12),image(18),0)
  assert(fitted.transform[1] > 4, JSON.stringify(fitted))
  assert(fitted.after < fitted.before * 0.15, JSON.stringify(fitted))
})

test('registration rejects invalid transforms before calculating raster losses', () => {
  const image = {width: 2, height: 2, pixels: new Uint8Array(12).fill(80)}
  for (const transform of [[0, 0, 0], [0, 0, -1], [NaN, 0, 1], [0, Infinity, 1], [0, 0]]) {
    assert.throws(() => visibilityLoss(image, image, transform), {code: 'INVALID_REFERENCE'})
  }
  assert.throws(() => visibilityLoss({...image, pixels: new Uint8Array(3)}, image, [0, 0, 1]),
    {code: 'INVALID_REFERENCE'})
  const valid = visibilityLoss(image, image, [0, 0, 1])
  assert.equal(valid.loss, 0)
  assert.deepEqual(valid.gradient, [0, 0, 0])
})
