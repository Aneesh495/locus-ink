import assert from 'node:assert/strict'
import {cos, sin, add, mul, tau, v} from '../src/ast.js'
import {baseScene, layer, validate, LIMITS} from '../src/scene.js'
import {ellipseContains, pointAt, polyline} from '../src/geometry.js'
import {random} from '../src/proposal.js'
import {raster} from '../src/raster.js'
import {vectorBaseline} from '../src/fit.js'
import {desmos} from '../src/desmos.js'
import {renderEquations} from '../src/read-equations.js'

const PAPER = {paper: '#fffdf5', ink: '#10151c'}

function oracle(l, radius, angle, ellipse) {
  const x = radius[0] * l.transform.scale[0] * (ellipse ? Math.cos(angle) : angle)
  const y = radius[1] * l.transform.scale[1] * (ellipse ? Math.sin(angle) : 1)
  const c = Math.cos(l.transform.rotation)
  const s = Math.sin(l.transform.rotation)
  return [l.transform.offset[0] + c * x - s * y, l.transform.offset[1] + s * x + c * y]
}

export function conformance() {
  const rng = random(42207)
  const illegal = {}
  let sampleMax = 0
  let clipped = 0
  let endpointChecks = 0
  for (let index = 0; index < 1200; index++) {
    const radius = [0.2 + 3 * rng(), 0.2 + 4 * rng()]
    const offset = [(rng() - 0.5) * 30, (rng() - 0.5) * 30]
    const scale = [0.3 + rng(), 0.3 + rng()]
    const rotation = (rng() - 0.5) * tau
    const domain = index % 3 === 0 ? [0, tau] : [-1.5 + 0.4 * rng(), 1 + 0.7 * rng()]
    const isEllipse = index % 3 !== 1
    const isImplicit = index % 3 === 0
    const expression = isImplicit ? radius : isEllipse ?
      [mul(radius[0], cos(v('t'))), mul(radius[1], sin(v('t')))] :
      [mul(radius[0], v('t')), ['sum', 1, 2, mul(radius[1] / 3, v('i'))]]
    const draw = baseScene('Conformance', PAPER)
    const entry = layer('shape', 'Probe', isImplicit ? 'ellipse' : 'stroke', expression, {domain, offset, scale, rotation})
    draw.layers.push(entry)
    const {compiled: [program], samples} = validate(draw)
    const points = polyline(program, 25.6)
    assert(points.length === program.segments + 1)
    for (const [t, p] of [[domain[0], points[0]], [domain[1], points.at(-1)], [(domain[0] + domain[1]) / 2, null]]) {
      const truth = oracle(entry, radius, t, isEllipse)
      const actual = p || pointAt(program, t)
      assert(Math.hypot(actual[0] - truth[0], actual[1] - truth[1]) < 1e-10)
      endpointChecks++
    }
    assert(samples <= LIMITS.samples)
    sampleMax = Math.max(sampleMax, samples)
    if (isImplicit) {
      assert(ellipseContains(program, ...offset))
      const [x, y] = oracle(entry, radius, 0, true)
      assert(!ellipseContains(program, offset[0] + 1.001 * (x - offset[0]), offset[1] + 1.001 * (y - offset[1])))
    }
    if (index % 25 === 0) {
      const left = structuredClone(draw)
      left.layers[0].transform.offset = [65, 70]
      const pixels = raster(left, 21, 19, 2).pixels
      for (let p = 0; p < pixels.length; p += 3) assert.deepEqual([...pixels.subarray(p, p + 3)], [255, 253, 245])
      clipped++
    }
    const invalid = structuredClone(draw)
    const wrong = invalid.layers[0]
    const cases = [
      ['reversed-domain', () => { wrong.domain = [1, 0] }, /reversed domain/],
      ['unknown-operator', () => { wrong.equations[0] = ['eval', 'x'] }, /unknown scalar operator/],
      ['foreign-variable', () => { wrong.equations[0] = v('x') }, /undefined scalar/],
      ['excess-work', () => { wrong.equations[0] = Array.from({length: 20}).reduce(expr => add(1, expr), 0) }, /budget exceeded/],
      ['raster-payload', () => { invalid.image = 'data:image/png;base64,AA' }, /expected fields/],
      ['negative-coefficient', () => {
        wrong.kind = 'ellipse'
        wrong.domain = [0, tau]
        wrong.equations = [-1, 2]
      }, /stay positive/]
    ]
    const [kind, mutate, reason] = cases[index % cases.length]
    mutate()
    assert.throws(() => validate(invalid), reason)
    illegal[kind] = (illegal[kind] || 0) + 1
  }
  const disc = baseScene('Unit disk', PAPER, [-2, 2, -2, 2])
  disc.layers.push(layer('disk', 'Unit disk', 'ellipse', [1, 1]))
  const primary = raster(disc, 29, 29, 1)
  const exported = renderEquations(desmos(disc), 29, 29, 1)
  let circlePixels = 0
  for (let y = 0; y < 29; y++) {
    for (let x = 0; x < 29; x++) {
      const inside = ((x + 0.5) * 4 / 29 - 2) ** 2 + (2 - (y + 0.5) * 4 / 29) ** 2 <= 1
      const index = (y * 29 + x) * 3
      assert.equal(primary.pixels[index], inside ? 16 : 255)
      assert.equal(exported.pixels[index], inside ? 16 : 255)
      circlePixels += Number(inside)
    }
  }
  const scene = baseScene('Open boundary', PAPER)
  scene.layers.push(layer('line', 'Open diagonal trace', 'stroke', [mul(8.8, v('t')), mul(4.5, v('t'))],
    {domain: [-1, 1], width: 0.48}))
  const image = raster(scene, 48, 48, 2)
  const fitted = vectorBaseline(image)
  assert(fitted.layers.some(item => item.kind === 'stroke'))
  return {summary: {legal: 1200, invalid: Object.values(illegal).reduce((a, b) => a + b, 0), illegal,
    endpointChecks, sampleMax, clipped, circlePixels, circleCells: 841, openStrokes: fitted.layers.length}, scene, image, fitted}
}
