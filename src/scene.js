import {assert, fields, number, inspect, compile, tau} from './ast.js'
import {checkPolygon, MAX_VERTICES} from './polygon.js'

export const LIMITS = Object.freeze({layers: 96, parameters: 256, palette: 32, nodes: 18000,
  samples: 130000, bytes: 1024 * 1024, raster: 512, subpixels: 4, tolerance: 0.07})
const identifier = /^[a-z][a-z0-9_]{0,31}$/
export const hex = /^#[0-9a-f]{6}$/i

function name(value, path) {
  assert(typeof value === 'string' && identifier.test(value), path, 'invalid identifier')
}
function str(value, max, path) {
  assert(typeof value === 'string' && value.length > 0 && value.length <= max, path, 'invalid label')
}
function pair(value, min, max, path) {
  assert(Array.isArray(value) && value.length === 2, path, 'expected a pair')
  number(value[0], min, max, path + '.0')
  number(value[1], min, max, path + '.1')
}
function domain(value, min, max, path) {
  pair(value, min, max, path)
  assert(value[1] - value[0] >= 1e-5, path, 'empty or reversed domain')
}

export function readScene(text) {
  assert(typeof text === 'string' && new TextEncoder().encode(text).length <= LIMITS.bytes,
    'scene', 'input too large', 'WORK_LIMIT')
  let scene
  try { scene = JSON.parse(text) } catch { assert(false, 'scene', 'invalid JSON') }
  validate(scene)
  return scene
}

export function validate(scene) {
  fields(scene, ['version', 'title', 'view', 'palette', 'background', 'parameters', 'layers'], 'scene')
  assert(scene.version === 1, 'version', 'expected version 1')
  str(scene.title, 120, 'title')
  assert(Array.isArray(scene.view) && scene.view.length === 4, 'view', 'expected four bounds')
  domain(scene.view.slice(0, 2), -256, 256, 'view.x')
  domain(scene.view.slice(2), -256, 256, 'view.y')
  assert(Math.min(scene.view[1] - scene.view[0], scene.view[3] - scene.view[2]) >= 1, 'view', 'viewport too small')
  assert(scene.palette && typeof scene.palette === 'object' && !Array.isArray(scene.palette), 'palette', 'expected palette')
  const colors = Object.entries(scene.palette)
  assert(colors.length > 0 && colors.length <= LIMITS.palette, 'palette', 'invalid palette size')
  for (const [key, value] of colors) {
    name(key, 'palette key')
    assert(typeof value === 'string' && hex.test(value), 'palette.' + key, 'expected a hex color')
  }
  const hasColor = key => typeof key === 'string' && Object.hasOwn(scene.palette, key)
  assert(hasColor(scene.background), 'background', 'unknown color')
  assert(Array.isArray(scene.parameters) && scene.parameters.length <= LIMITS.parameters, 'parameters', 'invalid parameter count')
  const env = new Map()
  const values = new Map()
  for (const p of scene.parameters) {
    fields(p, ['id', 'label', 'value', 'range', 'step'], 'parameter')
    name(p.id, 'parameter.id')
    const path = 'parameters.' + p.id
    assert(!env.has(p.id) && !['t', 'i', 'x', 'y'].includes(p.id), path, 'duplicate or reserved parameter')
    str(p.label, 80, path + '.label')
    domain(p.range, -256, 256, path + '.range')
    number(p.value, ...p.range, path + '.value')
    number(p.step, 0.00001, p.range[1] - p.range[0], path + '.step')
    const steps = (p.value - p.range[0]) / p.step
    assert(Math.abs(steps - Math.round(steps)) < 1e-6, path, 'value is off its parameter step')
    env.set(p.id, {range: p.range, slope: 0, curvature: 0})
    values.set(p.id, p.value)
  }
  assert(Array.isArray(scene.layers) && scene.layers.length <= LIMITS.layers, 'layers', 'invalid layer count')
  const budget = {nodes: 0, limit: LIMITS.nodes}
  const ids = new Set()
  const zoom = LIMITS.raster / Math.min(scene.view[1] - scene.view[0], scene.view[3] - scene.view[2])
  let samples = 0
  // Direct editor callers can supply sparse arrays unlike parsed JSON.
  // Visit every index rather than silently leaving an uncompiled hole.
  const compiled = Array.from(scene.layers, (layer, position) => {
    fields(layer, ['id', 'label', 'kind', 'domain', 'equations', 'transform', 'paint', 'z', 'locked'], 'layer')
    name(layer.id, 'layer.id')
    const path = 'layers.' + layer.id
    assert(!ids.has(layer.id), path, 'duplicate layer')
    ids.add(layer.id)
    str(layer.label, 80, path + '.label')
    assert(typeof layer.locked === 'boolean' && Number.isInteger(layer.z), path, 'invalid layer metadata')
    number(layer.z, -1000, 1000, path + '.z')
    assert(['stroke', 'region', 'ellipse', 'polygon'].includes(layer.kind), path, 'unknown primitive')
    domain(layer.domain, -tau, tau, path + '.domain')
    const transform = layer.transform
    fields(transform, ['offset', 'scale', 'rotation'], path + '.transform')
    pair(transform.offset, -256, 256, path + '.offset')
    pair(transform.scale, 0.015, 12, path + '.scale')
    number(transform.rotation, -tau, tau, path + '.rotation')
    const paint = layer.paint
    fields(paint, ['color', 'opacity', 'width'], path + '.paint')
    assert(hasColor(paint.color), path + '.color', 'unknown color')
    number(paint.opacity, 0.01, 1, path + '.opacity')
    number(paint.width, 0.015, 20, path + '.width')
    assert(Array.isArray(layer.equations) && layer.equations.length === 2, path, 'expected two equation components')
    if (layer.kind === 'polygon') {
      const [xs, ys] = layer.equations
      assert(Array.isArray(xs) && Array.isArray(ys) && xs.length === ys.length && xs.length <= MAX_VERTICES,
        path, 'polygon coordinates must have matching lengths within the vertex limit')
      assert(layer.domain[0] === 0 && layer.domain[1] === tau, path, 'polygon requires the full period')
      const vertices = checkPolygon(xs.map((x, i) => [x, ys[i]]), 256, path)
      budget.nodes += 2 * vertices.length
      samples += vertices.length + 1
      assert(budget.nodes <= budget.limit && samples <= LIMITS.samples, path, 'polygon exceeds work budget', 'WORK_LIMIT')
      return {layer, position, vertices, segments: vertices.length, curvature: 0}
    }
    const scope = new Map(env)
    if (layer.kind !== 'ellipse') scope.set('t', {range: layer.domain, slope: 1, curvature: 0})
    const bounds = layer.equations.map((expr, i) => inspect(expr, scope, budget, path + '.equations.' + i))
    if (layer.kind === 'ellipse') {
      assert(layer.domain[0] === 0 && layer.domain[1] === tau, path, 'ellipse requires the full period')
      for (const bound of bounds) {
        assert(bound.range[0] >= 0.015 && bound.range[1] <= 80, path, 'ellipse radii must stay positive and bounded')
      }
    }
    const derivative = bounds.map((bound, i) => (layer.kind === 'ellipse' ? bound.range[1] : bound.curvature) * transform.scale[i])
    const curvature = Math.hypot(...derivative)
    const length = layer.domain[1] - layer.domain[0]
    const segments = Math.max(1, Math.ceil(length * Math.sqrt(curvature * zoom / (8 * LIMITS.tolerance))))
    samples += segments + 1
    assert(samples <= LIMITS.samples, path, 'scene exceeds sample budget', 'WORK_LIMIT')
    return {layer, position, segments, curvature, functions: layer.equations.map(expr => compile(expr, values))}
  })
  compiled.sort((a, b) => a.layer.z - b.layer.z || a.position - b.position)
  return {compiled, samples, nodes: budget.nodes}
}

export function style(color, opacity = 1, width = 0.06) {
  return {color, opacity, width}
}

export function layer(id, label, kind, equations, {
  z = 0, color = 'ink', opacity = 1, width = 0.06, locked = false,
  offset = [0, 0], scale = [1, 1], rotation = 0, domain = [0, tau]
} = {}) {
  return {id, label, kind, domain, equations, transform: {offset, scale, rotation}, paint: style(color, opacity, width), z, locked}
}

export function baseScene(title, palette, view = [-10, 10, -10, 10]) {
  return {version: 1, title, view, palette, background: 'paper', parameters: [], layers: []}
}
