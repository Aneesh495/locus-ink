import {add, sub, mul, cos, sin, v, tau, assert} from './ast.js'
import {baseScene, layer, validate} from './scene.js'

export const motifs = ['bloom', 'orbit', 'coast', 'vessel']
export const palettes = Object.freeze({
  midnight: {paper: '#18242e', ink: '#f6ce81', light: '#fbebbe', hot: '#ec795d', shade: '#933d61', leaf: '#679681', deep: '#355f60'},
  sunrise: {paper: '#faf0d4', ink: '#552e36', light: '#ffe0a0', hot: '#d65743', shade: '#a34367', leaf: '#658660', deep: '#426458'},
  lagoon: {paper: '#173c4e', ink: '#f3dda8', light: '#d4ece5', hot: '#64b6ac', shade: '#4a7f9b', leaf: '#c0c281', deep: '#346d78'},
  plum: {paper: '#30223c', ink: '#f1be95', light: '#f8ddca', hot: '#cf8299', shade: '#8b4b85', leaf: '#9cb099', deep: '#53526e'}
})

const t = v('t')
const square = x => mul(x, x)
const polar = (radius, angle = t) => [mul(radius, cos(angle)), mul(radius, sin(angle))]
const circle = (id, label, r, offset, color, options = {}) =>
  layer(id, label, 'ellipse', [r, r], {offset, color, ...options})

function bezier(a, b, c, d) {
  const u = sub(1, t)
  const left = mul(square(u), add(mul(a, u), mul(mul(3, b), t)))
  const right = mul(square(t), add(mul(mul(3, c), u), mul(d, t)))
  return add(left, right)
}

function stem(id, points, options) {
  return layer(id, 'Curved stem', 'stroke', [0, 1].map(axis => bezier(...points.map(point => point[axis]))),
    {color: 'leaf', domain: [0, 1], width: 0.12, ...options})
}

function leaf(id, offset, rotation, scale) {
  const lens = [mul(1.8, cos(t)), mul(mul(0.65, sin(t)), add(0.65, mul(0.35, cos(t))))]
  return [
    layer(id, 'Leaf silhouette', 'region', lens, {offset, rotation, scale, color: 'deep'}),
    layer(id + '_vein', 'Leaf midrib', 'stroke', [mul(1.55, t), mul(0.09, sub(1, square(t)))],
      {offset, rotation, scale, color: 'leaf', domain: [-1, 1], width: 0.035})
  ]
}

function petals(prefix, center, size, count, rotation) {
  const result = []
  for (let index = 0; index < count; index++) {
    const bearing = rotation + tau * index / count
    const roll = v(prefix + '_roll')
    const angle = add(bearing, roll)
    const radius = mul(size, add(0.56, mul(0.32, cos(mul(Math.PI, t)))))
    const spread = mul(2.1 / count, sin(mul(Math.PI, t)))
    const point = [
      mul(radius, cos(add(angle, spread))),
      mul(radius, sin(add(angle, spread)))
    ]
    result.push(layer(prefix + '_petal_' + index, 'Petal ' + (index + 1), 'region', point,
      {offset: center, domain: [-1, 1], color: index % 2 === 0 ? 'hot' : 'light', opacity: 0.94}))
    const inner = mul(size, add(0.43, mul(0.35, t)))
    result.push(layer(prefix + '_line_' + index, 'Petal vein ' + (index + 1), 'stroke',
      polar(inner, add(angle, mul(0.12, sin(mul(Math.PI, t))))),
      {offset: center, domain: [0, 1], color: 'shade', opacity: 0.7, width: 0.038}))
  }
  return result
}

function flower(scene, prefix, center, size, count, rotation, z) {
  scene.parameters.push({id: prefix + '_roll', label: prefix === 'main' ? 'Front petal rotation' : 'Rear petal rotation',
    value: 0, range: [-1.5, 1.5], step: 0.01})
  const outline = mul(size, add(0.93, mul(0.07, cos(mul(8, t)))))
  const layers = [
    layer(prefix + '_shell', 'Protected flower silhouette', 'region', polar(outline),
      {rotation, offset: center, color: 'shade', locked: true}),
    ...petals(prefix, center, size, count, rotation),
    circle(prefix + '_heart', 'Flower center', size * 0.28, center, 'ink'),
    circle(prefix + '_core', 'Center inlay', size * 0.17, center, 'shade')
  ]
  for (let index = 0; index < 9; index++) {
    const angle = tau * index / 9
    const offset = [center[0] + size * 0.216 * Math.cos(angle), center[1] + size * 0.216 * Math.sin(angle)]
    layers.push(circle(prefix + '_seed_' + index, 'Pollen dot', size * 0.021, offset, 'light'))
  }
  scene.layers.push(...layers.map((entry, index) => ({...entry, z: index > 2 * count ? z + 25 + index - 2 * count : z + index})))
}

function bloom(scene, {count, phase}) {
  scene.layers.push(
    stem('stalk_main', [[-1, -8], [-4, -4], [-4, 0], [-2, 3]]),
    stem('stalk_rear', [[-1, -8], [3, -6], [4, -2], [3, 2]]),
    ...leaf('left_leaf', [-3.8, -4.4], -0.67, [1.35, 1.65]),
    ...leaf('right_leaf', [1.65, -4.6], 0.88, [1.38, 1.50]),
    ...leaf('small_leaf', [4.35, -2.8], 0.62, [0.76, 0.94])
  )
  flower(scene, 'rear', [2.58, 1.34], 3.78, 8, -0.12 - phase, 10)
  flower(scene, 'main', [-1.72, 2.04], 4.68, count, 0.18 + phase, 100)
  for (const [index, [x, y, radius]] of [[-6.9, -1.2, 0.13], [6.7, -0.3, 0.09],
    [5.2, 6, 0.12], [-5.9, 6.7, 0.08], [-5.4, -6.8, 0.09], [4.7, -6.1, 0.08]].entries()) {
    scene.layers.push(circle('fleck_' + index, 'Loose pollen', radius, [x, y], 'ink', {z: 180}))
  }
}

function orbit(scene, {count, phase}) {
  scene.layers.push(circle('planet', 'Planet body', 3.55, [-0.15, -0.25], 'deep', {locked: true}))
  const frequencies = ['sum', 1, 3, mul(0.05, cos(mul(v('i'), t)))]
  for (let i = 0; i < count; i++) {
    const r = 3.9 + i * 0.37
    scene.layers.push(layer('ring_' + i, 'Orbital ring ' + (i + 1), 'stroke', polar(add(r, frequencies)),
      {scale: [1.14, 0.44 + i * 0.013], rotation: -0.49 + phase, color: i % 2 ? 'hot' : 'ink',
        domain: i % 3 ? [-2.72, 2.72] : [0, tau], width: 0.05 + 0.015 * (i % 3), opacity: 0.8}))
  }
  scene.layers.push(layer('terminator', 'Illuminated limb', 'region', polar(3.54),
    {domain: [-0.8 + phase, 1.8 + phase], offset: [-0.15, -0.25], color: 'light', opacity: 0.7, z: 1}))
  for (let i = 0; i < 16; i++) {
    const angle = i * 2.39996 + phase
    const radius = 5 + (i % 5) * 0.73
    scene.layers.push(circle('star_' + i, 'Satellite light', 0.039 + (i % 4) * 0.026,
      [radius * Math.cos(angle), radius * Math.sin(angle)], i % 3 ? 'light' : 'hot', {z: 2}))
  }
}

function coast(scene, {count, phase}) {
  scene.layers.push(circle('sun', 'Low sun', 2.48, [3.8 - phase, 3.1], 'hot', {locked: true}))
  for (let i = 0; i < count; i++) {
    const cycle = mul((0.8 + 0.31 * i), t)
    const wave = add(add(-4.1 + i * 0.54, mul(0.36 + i * 0.03, sin(add(cycle, phase)))),
      mul(0.25, cos(add(mul(1.7, t), i))))
    scene.layers.push(layer('wave_' + i, 'Tidal contour ' + (i + 1), 'stroke', [mul(2.9, t), wave],
      {domain: [-3, 3], color: ['light', 'ink', 'leaf', 'hot'][i % 4], width: 0.035 + i * 0.014, z: i + 1}))
  }
  for (let i = 0; i < 4; i++) {
    scene.layers.push(layer('bird_' + i, 'Bird arc ' + (i + 1), 'stroke', [mul(0.65, t), mul(0.24, sin(mul(Math.PI, square(t))))],
      {domain: [-1, 1], offset: [-5 + i * 1.35, 4 + Math.sin(i) * 0.71], color: 'ink', width: 0.06}))
  }
  scene.layers.push(...leaf('rock', [-4.2, -5.3], 0.1, [2.3, 1.1]))
}

function vessel(scene, {count, phase}) {
  const outline = [mul(add(2.68, mul(0.41, cos(mul(3, t)))), cos(t)), mul(4.4, sin(t))]
  scene.layers.push(layer('clay', 'Vessel profile', 'region', outline,
    {offset: [0, -0.85], color: 'deep', rotation: phase / 5, locked: true}))
  scene.layers.push(layer('lip', 'Vessel lip', 'ellipse', [1.85, 0.29], {offset: [0, 3.51], color: 'ink'}))
  scene.layers.push(layer('hollow', 'Vessel opening', 'ellipse', [1.45, 0.12], {offset: [0, 3.51], color: 'paper'}))
  for (let i = 0; i < count; i++) {
    const y = -3.8 + i * 6 / (count - 1)
    const halfWidth = 2.05 * (1 - y * y / 28)
    scene.layers.push(layer('rib_' + i, 'Glaze contour ' + (i + 1), 'stroke',
      [mul(halfWidth, t), add(y, mul(0.25, cos(mul(Math.PI, t))))],
      {domain: [-1, 1], color: i % 2 ? 'light' : 'leaf', width: 0.08, opacity: 0.85}))
  }
  scene.layers.push(...leaf('glaze_left', [-4.9, 0.2], 1.2 + phase, [1.16, 1.4]),
    ...leaf('glaze_right', [4.7, -0.5], 1.9 + phase, [1.04, 1.3]))
}

const builders = {bloom, orbit, coast, vessel}
const titles = {bloom: 'Night garden', orbit: 'Orbital study', coast: 'Before the tide', vessel: 'Fired earth'}

export function illustration(motif = 'bloom', {
  palette = 'midnight', count = 10, phase = 0, offset = [0, 0], scale = 1
} = {}) {
  assert(motifs.includes(motif) && Object.hasOwn(palettes, palette), 'illustration', 'unknown motif or palette')
  assert(Number.isInteger(count) && count >= 4 && count <= 12 && Number.isFinite(phase) && Math.abs(phase) <= 0.8,
    'illustration', 'coefficient outside motif range')
  const scene = baseScene(titles[motif], structuredClone(palettes[palette]))
  builders[motif](scene, {count, phase})
  for (const entry of scene.layers) {
    entry.transform.offset = entry.transform.offset.map((value, axis) => value * scale + offset[axis])
    entry.transform.scale = entry.transform.scale.map(value => value * scale)
  }
  validate(scene)
  return scene
}

export function replacePetalCount(scene, count) {
  assert(Number.isInteger(count) && count >= 4 && count <= 12, 'petals', 'expected 4–12 petals')
  const copy = structuredClone(scene)
  const shell = copy.layers.find(entry => entry.id === 'main_shell' && entry.locked)
  const heart = copy.layers.find(entry => entry.id === 'main_heart')
  const current = copy.layers.filter(entry => /^main_(petal|line)_\d+$/.test(entry.id))
  assert(shell && heart && current.length && current.every(entry => !entry.locked), 'petals', 'missing editable flower')
  assert(Number.isFinite(heart.equations[0]), 'petals', 'expected numeric flower center')
  const replacements = petals('main', shell.transform.offset, heart.equations[0] / 0.28, count, shell.transform.rotation)
  copy.layers = copy.layers.filter(entry => !current.includes(entry))
  copy.layers.push(...replacements.map((entry, index) => ({
    ...entry, z: shell.z + 1 + index,
    transform: {...entry.transform, scale: [...shell.transform.scale]}
  })))
  validate(copy)
  return copy
}
