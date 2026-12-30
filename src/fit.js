import {assert, mul, v} from './ast.js'
import {baseScene, layer, validate} from './scene.js'
import {illustration, motifs, palettes} from './art.js'
import {borderColor, components, distance, hexColor, mask, resample} from './observation.js'
import {raster, colorMAE, rgb} from './raster.js'
import {checkModel, clamp, proposal} from './proposal.js'
import {register} from './registration.js'
import {compileComposition, isComposition} from './composition.js'
import {contour, harmonicRing, traceBoundaries} from './contour.js'

const patterns = [
  /\b(flower\w*|bloom\w*|blossom\w*|petal\w*|botanical|floral)\b/i,
  /\b(orbit\w*|planet\w*|celestial|globe|satellite\w*)\b/i,
  /\b(coast\w*|ocean|sea|seascape|seabird\w*|shore\w*|tidal|tide|wave\w*)\b/i,
  /\b(vessel|clay|pot|vase|ceramic|pottery|earthenware|glaze)\b/i
]

export function intent(text = '') {
  assert(typeof text === 'string' && text.length <= 600, 'description', 'description is limited to 600 characters')
  const index = patterns.findIndex(pattern => pattern.test(text))
  const palette = Object.keys(palettes).find(name => new RegExp('\\b' + name + '\\b', 'i').test(text))
  const match = index >= 0 ? text.match(/\b(\d{1,2})\s+(?:front\s+)?(?:petals|rings|waves|ribs)\b/i) : null
  if (match) assert(Number(match[1]) >= 4 && Number(match[1]) <= 12, 'description', 'use 4–12 motifs per layer')
  return {motif: motifs[index], palette, count: match ? Number(match[1]) : undefined,
    silhouette: /\b(lock\w*|protect\w*)\s+(?:\w+\s+)?silhouette\b/i.test(text)}
}

function nearestPalette(image) {
  const background = borderColor(image)
  return Object.keys(palettes).sort((a, b) => distance(background, rgb(palettes[a].paper)) -
    distance(background, rgb(palettes[b].paper)))
}

function fitRegions(image, maximum, harmonics) {
  const paper = borderColor(image)
  const scene = baseScene('Observed color regions', {paper: hexColor(paper)})
  const regions = components(image, {background: paper}).slice(0, Math.min(maximum, 30))
  for (const [i, region] of regions.entries()) {
    const [cx, cy] = region.center
    const [pixelXX, pixelXY, pixelYY] = region.covariance
    const factor = 20 / image.width
    // Covariance must be measured in the square scene's coordinates, not
    // raw pixel coordinates. A rectangular observation has unequal scales.
    const aspect = image.width / image.height
    const xx = pixelXX, xy = pixelXY * aspect, yy = pixelYY * aspect * aspect
    const extra = Math.hypot(xx - yy, 2 * xy)
    const major = factor * Math.sqrt(Math.max(0.17, (xx + yy + extra) / 2))
    const minor = factor * Math.sqrt(Math.max(0.17, (xx + yy - extra) / 2))
    const rotation = -Math.atan2(2 * xy, xx - yy) / 2
    const offset = [(cx + 0.5) * factor - 10, 10 - (cy + 0.5) * 20 / image.height]
    const id = 'region_' + i
    const length = major * 1.75
    const width = Math.max(0.04, minor * 2.1)
    scene.palette[id] = hexColor(region.color)
    const options = {offset, rotation, color: id, z: i}
    if (major >= 3.4 * minor) {
      scene.layers.push(layer(id, 'Open color trace ' + (i + 1), 'stroke', [mul(length, v('t')), 0],
        {...options, width, domain: [-1, 1]}))
    } else {
      const outline = harmonics && region.area >= 12 ? contour(region, image.width, image.height, harmonics) : null
      if (outline) {
        scene.layers.push(layer(id, 'Harmonic color contour ' + (i + 1), 'region', outline.expressions,
          {...options, rotation: 0, offset: outline.center}))
      } else {
        scene.layers.push(layer(id, 'Color region ' + (i + 1), 'ellipse', [major * 2, minor * 2], options))
      }
    }
  }
  return scene
}

export function representativePigment(region, image, paper) {
  const points = region.points
  const pixel = index => image.pixels.subarray(index * 3, index * 3 + 3)
  const rank = Math.floor(points.length / 4)
  if (points.length <= 32) {
    const candidates = points.map(pixel)
    candidates.sort((a, b) => distance(b, paper) - distance(a, paper))
    return Array.from(candidates[rank])
  }
  // Only the distance rank matters. Count each distinct squared distance
  // once, then select the original occurrence within the tied distance.
  // Stable input order is the same tie rule as the old stable sort.
  const histogram = new Map()
  const keyAt = index => {
    const offset = index * 3
    return (image.pixels[offset] - paper[0]) ** 2 +
      (image.pixels[offset + 1] - paper[1]) ** 2 +
      (image.pixels[offset + 2] - paper[2]) ** 2
  }
  for (const index of points) {
    const key = keyAt(index)
    histogram.set(key, (histogram.get(key) ?? 0) + 1)
  }
  let remaining = rank
  for (const key of [...histogram.keys()].sort((a, b) => b - a)) {
    const count = histogram.get(key)
    if (remaining >= count) { remaining -= count; continue }
    for (const index of points) {
      if (keyAt(index) !== key) continue
      if (remaining === 0) return Array.from(pixel(index))
      remaining--
    }
  }
  throw Error('Invalid pigment rank')
}

export function nestedContours(image, maximum) {
  const paper = borderColor(image)
  const scene = baseScene('Observed outlines and openings', {paper: hexColor(paper)})
  const regions = components(image, {background: paper, minimum: 4}).map(region => {
    const cycles = traceBoundaries(region, image.width, image.height)
    return {region, cycles, outerArea: Math.max(0, ...cycles.map(cycle => cycle.area))}
  }).sort((a, b) => b.outerArea - a.outerArea)
  for (const {region, cycles} of regions) {
    const pigment = representativePigment(region, image, paper)
    const value = hexColor(pigment)
    let color = Object.keys(scene.palette).find(key => scene.palette[key] === value)
    if (!color) {
      const keys = Object.keys(scene.palette)
      color = 'pigment_' + keys.length
      if (keys.length < 32) scene.palette[color] = value
      else color = keys.sort((a, b) => distance(rgb(scene.palette[a]), pigment) - distance(rgb(scene.palette[b]), pigment))[0]
    }
    const rings = cycles.filter(cycle => Math.abs(cycle.area) >= 4)
      .sort((a, b) => Math.abs(b.area) - Math.abs(a.area))
    for (const ring of rings) {
      if (scene.layers.length >= Math.min(maximum, 45)) return scene
      const outline = harmonicRing(ring.points, image.width, image.height, Math.min(10, Math.max(3, Math.ceil(ring.points.length / 14))))
      if (!outline) continue
      const index = scene.layers.length
      const hole = ring.area < 0
      scene.layers.push(layer('outline_' + index, hole ? 'Opening contour' : 'Pigment contour', 'region',
        outline.expressions, {offset: outline.center, color: hole ? 'paper' : color, z: index}))
    }
  }
  return scene
}

export function vectorBaseline(image, maximum = 24) {
  return fitRegions(image, maximum, 0)
}

export function rasterBaseline(image, budget) {
  const cells = Math.max(1, Math.floor(Math.sqrt(budget)))
  const data = new Uint8Array(image.pixels.length)
  const tiles = Array.from({length: cells ** 2}, () => [0, 0, 0, 0])
  const bucket = (x, y) => Math.floor(y * cells / image.height) * cells + Math.floor(x * cells / image.width)
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const tile = tiles[bucket(x, y)]
      const index = (y * image.width + x) * 3
      for (let c = 0; c < 3; c++) tile[c] += image.pixels[index + c]
      tile[3]++
    }
  }
  const colors = tiles.map(tile => tile.slice(0, 3).map(value => Math.round(value / (tile[3] || 1))))
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) data.set(colors[bucket(x, y)], (y * image.width + x) * 3)
  }
  return {width: image.width, height: image.height, pixels: data, units: cells ** 2}
}

// One-pixel tolerance keeps near-aligned, thin features visible in the search score.
function coverageLoss(expected, actual, width, height) {
  let missing = 0
  let added = 0
  let expectedCount = 0
  let actualCount = 0
  function nearby(mask, x, y) {
    for (let dy = -1; dy <= 1; dy++) {
      const row = y + dy
      if (row < 0 || row >= height) continue
      for (let dx = -1; dx <= 1; dx++) {
        const column = x + dx
        if (column >= 0 && column < width && mask[row * width + column]) return true
      }
    }
    return false
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (expected[i]) {
        expectedCount++
        missing += Number(!nearby(actual, x, y))
      }
      if (actual[i]) {
        actualCount++
        added += Number(!nearby(expected, x, y))
      }
    }
  }
  return 0.65 * missing / Math.max(1, expectedCount) + 0.35 * added / Math.max(1, actualCount)
}

function shapeStats(scene) {
  const {nodes, samples} = validate(scene)
  return {layers: scene.layers.length, nodes, samples, editable: scene.layers.filter(entry => !entry.locked).length,
    sliders: scene.parameters.length}
}

function frontier(rows) {
  const dimensions = row => [row.colorMAE, row.nodes, row.renderMs, -row.editable]
  return rows.filter(row => !rows.some(other => {
    const a = dimensions(other)
    const b = dimensions(row)
    return a.every((value, index) => value <= b[index]) && a.some((value, index) => value < b[index])
  })).map(row => row.id)
}

export function reconstruct({text = '', image, model, method = 'learned', maxLayers = 96, candidates = 6} = {}) {
  assert(typeof text === 'string' && (text.trim() || image), 'input', 'enter a description or supply a reference')
  assert(['learned', 'handcrafted'].includes(method) && Number.isInteger(candidates) && candidates >= 1 && candidates <= 10 &&
    Number.isInteger(maxLayers) && maxLayers >= 12 && maxLayers <= 96, 'input', 'invalid reconstruction budget')
  if (isComposition(text)) return compileComposition(text, image, maxLayers)
  const request = intent(text)
  const target = image ? resample(image) : null
  const supported = Boolean(request.motif)
  const intentStatus = supported ? 'supported' : text.trim() ? 'reference-only' : 'image-only'
  assert(target || supported, 'description',
    'choose flowers, a ringed planet, a coast, or a vessel for text-only reconstruction', 'UNSUPPORTED_INTENT')
  const learned = model && method === 'learned' ? proposal(checkModel(model), supported ? text : '', target) : null
  const paletteNames = supported && request.palette ? [request.palette] : target ? nearestPalette(target) : ['midnight']
  const motifNames = request.motif ? [request.motif] : learned ? learned.choices.map(item => item.motif) : motifs
  const counts = [...new Set([request.count ?? learned?.count ?? 8, 8, 10, 6, 12])]
    .filter(value => request.count === undefined || value === request.count)
  const imageOnly = Boolean(target && !supported)
  const foreground = imageOnly ? mask(target, borderColor(target), 40) : null
  const specialized = imageOnly && learned?.choices[0].probability >= 0.55
  const options = []
  for (let index = 0; index < candidates; index++) {
    const rank = specialized && index !== 1 ? 0 : index % motifNames.length
    const motif = motifNames[rank]
    const round = Math.floor(index / motifNames.length)
    const offset = [0, 0, 2, -2, 1, -1, 3, -3, 4, -4][index]
    const count = specialized ? clamp(counts[0] + offset, 4, 12) : counts[round % counts.length]
    const phase = learned ? (index % 2 ? 0 : learned.phase) : (index % 2 ? -0.21 : 0)
    options.push({motif, count, palette: paletteNames[Math.floor(round / counts.length) % paletteNames.length], phase})
  }
  const rows = []
  let winner
  function compete(scene, id, registration) {
    const stats = shapeStats(scene)
    if (stats.layers > maxLayers) return
    const start = performance.now()
    const render = target ? raster(scene, target.width, target.height, 1) : null
    const renderMs = performance.now() - start
    const error = target ? colorMAE(target, render) : 0
    const coverage = foreground ? coverageLoss(foreground, mask(render, rgb(scene.palette[scene.background]), 40),
      target.width, target.height) : 0
    const score = error + 0.10 * coverage + (imageOnly ? 0.000001 : 0.000002) * stats.nodes
    const row = {id, ...stats, colorMAE: error, coverageLoss: coverage, renderMs, score, registration}
    rows.push(row)
    if (!winner || score < winner.row.score) winner = {scene, row}
  }
  if (!target) {
    const option = options[0]
    compete(illustration(option.motif, option), option.motif + '-text')
  } else {
    for (const [index, option] of options.entries()) {
      const id = option.motif + '-' + index
      const original = illustration(option.motif, option)
      if (original.layers.length > maxLayers) continue
      compete(original, id)
      const trace = register(raster(original, target.width, target.height, 1), target)
      const [dx, dy, scale] = trace.transform
      const offset = [dx * 20 / target.width, -dy * 20 / target.height]
      compete(illustration(option.motif, {...option, offset, scale}), id + '-registered', trace)
    }
    if (!request.motif && !request.count) {
      compete(vectorBaseline(target, maxLayers), 'segmented-regions')
      compete(fitRegions(target, maxLayers, 3), 'harmonic-contours-3')
      compete(fitRegions(target, maxLayers, 6), 'harmonic-contours-6')
      compete(nestedContours(target, maxLayers), 'nested-contours')
    }
  }
  assert(winner, 'fit', 'no candidate fits the layer budget', 'WORK_LIMIT')
  return {
    scene: winner.scene, trace: {version: 1, method: learned ? 'learned' : 'handcrafted', request,
      input: target ? text.trim() ? 'combined' : 'image' : 'text', intentStatus, modelSeed: learned ? model.seed : null,
      choices: learned?.choices ?? [], selected: winner.row.id, selectedStats: winner.row,
      budget: {candidates, maxLayers}, pareto: frontier(rows), alternatives: rows}
  }
}
