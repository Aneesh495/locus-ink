import {assert, cos, mul, number, sin, v} from './ast.js'
import {borderColor, hexColor, resample} from './observation.js'
import {baseScene, layer, validate} from './scene.js'

export const COMPOSITION_LIMIT = 2400
export const COMPOSITION_SAMPLE = `compose: Harbor light
paper #182d3f
moon circle #f6d993 at (5,5) radius 1.8
base rectangle #295d6e at (0,-5.2) size (12,1.2) lock
tower rectangle #ead9be above base by 3.5 size (2.2,6)
roof triangle #c95c46 above tower by 3.5 size (3.4,1.8)
lamp circle #e99353 above tower by 1.8 radius 0.45
wave arc #80afaa at (0,-5.4) radii (5,1.3) angles -170 -10 width 0.16`

const names = /^[a-z][a-z0-9_]{0,31}$/
const tokenPattern = /\s*(#[0-9a-fA-F]{6}|[a-zA-Z][a-zA-Z0-9_]*|[+-]?(?:\d+(?:\.\d+)?|\.\d+)|[(),])/y
const colors = {
  sand: '#efe1c5', ink: '#263342', gold: '#eaba69', coral: '#d67765', blue: '#497d9d',
  mint: '#79a899', plum: '#765374', white: '#ffffff', black: '#242228'
}
export const isComposition = text => /^compose[ \t]*:/i.test(text.trimStart())

function words(line, path) {
  const tokens = []
  tokenPattern.lastIndex = 0
  while (tokenPattern.lastIndex < line.length) {
    const token = tokenPattern.exec(line)
    assert(token, path, 'invalid token', 'INVALID_COMPOSITION')
    tokens.push(token[1].toLowerCase())
  }
  let i = 0
  const next = () => tokens[i++]
  const expect = word => assert(next() === word, path, 'expected ' + word, 'INVALID_COMPOSITION')
  const scalar = (min, max) => {
    const value = Number(next())
    number(value, min, max, path)
    return value
  }
  const pair = (min, max) => {
    expect('(')
    const x = scalar(min, max)
    expect(',')
    const y = scalar(min, max)
    expect(')')
    return [x, y]
  }
  return {next, expect, scalar, pair, more: () => i < tokens.length, path}
}

function position(read, anchors) {
  const dir = read.next()
  if (dir === 'at') return read.pair(-30, 30)
  const offsets = {left: [-1, 0], right: [1, 0], above: [0, 1], below: [0, -1]}
  assert(Object.hasOwn(offsets, dir), read.path, 'expected at, above, below, left or right', 'INVALID_COMPOSITION')
  if (dir === 'left' || dir === 'right') read.expect('of')
  const name = read.next()
  assert(anchors.has(name), read.path, 'expected an earlier anchor', 'INVALID_COMPOSITION')
  read.expect('by')
  const amount = read.scalar(0, 30)
  return anchors.get(name).map((coordinate, axis) => coordinate + amount * offsets[dir][axis])
}

function pigment(token, image, [x, y], path) {
  if (Object.hasOwn(colors, token)) return colors[token]
  if (/^#[0-9a-f]{6}$/.test(token)) return token
  assert(token === 'sample' && image, path, 'use a named color, hex, or sample with a reference', 'INVALID_COMPOSITION')
  assert(x >= -10 && x <= 10 && y >= -10 && y <= 10, path, 'sample anchor is outside the canvas', 'INVALID_COMPOSITION')
  const col = Math.max(1, Math.min(image.width - 2, Math.floor((x + 10) / 20 * image.width)))
  const row = Math.max(1, Math.min(image.height - 2, Math.floor((10 - y) / 20 * image.height)))
  return hexColor([0, 1, 2].map(channel => {
    const values = []
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) values.push(image.pixels[((row + dy) * image.width + col + dx) * 3 + channel])
    }
    return values.sort((a, b) => a - b)[4]
  }))
}

const radians = degrees => degrees * Math.PI / 180

function primitive(shape, read) {
  const t = v('t')
  if (shape === 'circle') {
    read.expect('radius')
    const radius = read.scalar(0.05, 24)
    return {kind: 'ellipse', equations: [radius, radius]}
  }
  if (shape === 'ellipse' || shape === 'arc' || shape === 'segment') {
    read.expect('radii')
    const [rx, ry] = read.pair(0.05, 24)
    if (shape === 'ellipse') return {kind: 'ellipse', equations: [rx, ry]}
    read.expect('angles')
    const domain = [radians(read.scalar(-360, 360)), radians(read.scalar(-360, 360))]
    return {kind: shape === 'arc' ? 'stroke' : 'region', equations: [mul(rx, cos(t)), mul(ry, sin(t))], domain}
  }
  if (shape === 'line') {
    read.expect('by')
    const [dx, dy] = read.pair(-40, 40)
    assert(Math.hypot(dx, dy) > 0.015, read.path, 'line requires a length', 'INVALID_COMPOSITION')
    return {kind: 'stroke', equations: [mul(dx, t), mul(dy, t)], domain: [0, 1]}
  }
  assert(['triangle', 'rectangle', 'star'].includes(shape), read.path, 'unknown shape', 'INVALID_COMPOSITION')
  let vertices
  if (shape === 'star') {
    read.expect('points')
    const count = read.scalar(3, 8)
    assert(Number.isInteger(count), read.path, 'star point count must be an integer', 'INVALID_COMPOSITION')
    read.expect('radii')
    const [outer, inner] = read.pair(0.05, 24)
    assert(outer > inner, read.path, 'star outer radius must be larger', 'INVALID_COMPOSITION')
    vertices = Array.from({length: count * 2}, (_, i) => {
      const angle = Math.PI / 2 + i * Math.PI / count
      const radius = i % 2 ? inner : outer
      return [Math.cos(angle), Math.sin(angle)].map(value => Number((radius * value).toFixed(12)))
    })
  } else {
    read.expect('size')
    const [width, height] = read.pair(0.05, 40).map(value => value / 2)
    vertices = shape === 'triangle' ? [[-width, -height], [width, -height], [0, height]] :
      [[-width, -height], [width, -height], [width, height], [-width, height]]
  }
  return {kind: 'polygon', equations: [vertices.map(point => point[0]), vertices.map(point => point[1])]}
}

function style(read, kind) {
  const options = {width: 0.12}
  const assigned = new Set()
  while (read.more()) {
    const word = read.next()
    assert(!assigned.has(word), read.path, 'duplicate modifier ' + word, 'INVALID_COMPOSITION')
    assigned.add(word)
    if (word === 'turn') options.rotation = radians(read.scalar(-360, 360))
    else if (word === 'opacity') options.opacity = read.scalar(0.01, 1)
    else if (word === 'width' && kind === 'stroke') options.width = read.scalar(0.015, 4)
    else if (word === 'lock') options.locked = true
    else assert(false, read.path, 'unexpected modifier ' + word, 'INVALID_COMPOSITION')
  }
  return options
}

export function compileComposition(text, reference, maxLayers = 20) {
  assert(text.length <= COMPOSITION_LIMIT, 'composition', 'prompt exceeds 2400 characters', 'WORK_LIMIT')
  const lines = text.trim().split(/\r?\n/)
  const title = lines[0].slice(lines[0].indexOf(':') + 1).trim()
  const image = reference ? resample(reference) : null
  const paper = image ? hexColor(borderColor(image)) : '#f8eedb'
  const scene = baseScene(title, {paper})
  const anchors = new Map()
  const sampled = []
  let hasPaper = false
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue
    const read = words(lines[i].trim(), 'composition.line.' + (i + 1))
    const id = read.next()
    if (id === 'paper') {
      assert(!anchors.size && !hasPaper, read.path, 'paper must appear once before the shapes', 'INVALID_COMPOSITION')
      scene.palette.paper = pigment(read.next(), null, [0, 0], read.path)
      assert(!read.more(), read.path, 'unexpected paper settings', 'INVALID_COMPOSITION')
      hasPaper = true
      continue
    }
    assert(names.test(id) && !anchors.has(id), read.path, 'shape name must be unique', 'INVALID_COMPOSITION')
    assert(scene.layers.length < Math.min(20, maxLayers), read.path, 'composition shape budget exceeded', 'WORK_LIMIT')
    const shape = read.next()
    const token = read.next()
    const offset = position(read, anchors)
    const {kind, equations, domain} = primitive(shape, read)
    const paint = style(read, kind)
    const hex = pigment(token, image, offset, read.path)
    const reused = Object.keys(scene.palette).find(key => key !== 'paper' && scene.palette[key] === hex)
    const color = reused || 'color_' + scene.layers.length
    scene.palette[color] = hex
    if (token === 'sample') sampled.push(id)
    anchors.set(id, offset)
    scene.layers.push(layer(id, id.replaceAll('_', ' ') + ' ' + shape, kind, equations,
      {...paint, offset, color, domain, z: scene.layers.length}))
  }
  assert(scene.layers.length, 'composition', 'add at least one shape below the title', 'INVALID_COMPOSITION')
  const {nodes, samples} = validate(scene)
  return {scene, trace: {version: 1, method: 'composition', input: image ? 'combined' : 'text',
    intentStatus: 'supported', selected: 'declared-composition', sampled, layers: scene.layers.length, nodes, samples}}
}
