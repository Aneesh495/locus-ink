// This recipe and its partition ids freeze the dataset before any fit starts.
import {illustration, motifs} from '../src/art.js'
import {raster} from '../src/raster.js'
import {random, clamp} from '../src/proposal.js'

export const SPLITS = Object.freeze({
  train: {seed: 6701, count: 320, palettes: ['midnight', 'sunrise', 'lagoon'], templates: 0, counts: [4, 5, 6, 7, 8, 9, 10, 12]},
  validation: {seed: 8893, count: 64, palettes: ['midnight', 'sunrise', 'lagoon'], templates: 0, counts: [4, 5, 6, 7, 8, 9, 10, 12]},
  heldout: {seed: 12487, count: 60, palettes: ['plum'], templates: 1, counts: [5, 8, 11, 12]}
})

const texts = [
  [
    ['overlapping flowers with alternating petals', 'botanical bloom pair with stems', 'garden flowers with petal veins'],
    ['planet and orbital rings', 'a planetary orbit with satellites', 'planetary rings and stars'],
    ['ocean coast with tidal waves', 'sea waves beneath a sun', 'shoreline bands with seabirds'],
    ['ceramic vessel with glaze ribs', 'pottery vase with leaf sprigs', 'a clay jar with glaze']
  ],
  [
    ['a pair of blossoms in a garden', 'floral study with overlapping flowers', 'two flowers and pollen'],
    ['celestial ring study with a planet', 'a ringed globe and satellites', 'planet with tilted orbits'],
    ['a seascape with birds', 'tidal contours below the setting sun', 'an illustration of the ocean shore'],
    ['a fired earthenware pot', 'a decorated vase in profile', 'ribs on a clay vessel']
  ]
]

export function example(split, index) {
  const spec = SPLITS[split]
  const rng = random(spec.seed + 65537 * index)
  const motif = motifs[index % motifs.length]
  const count = spec.counts[Math.floor(rng() * spec.counts.length)]
  const palette = spec.palettes[Math.floor(rng() * spec.palettes.length)]
  const phase = (rng() - 0.5) * 1.15
  const offset = [(rng() - 0.5) * 2.3, (rng() - 0.5) * 2.3]
  const scale = 0.84 + 0.25 * rng()
  const language = texts[spec.templates][index % motifs.length]
  const text = language[Math.floor(rng() * language.length)] + ' with ' + count +
    (motif === 'bloom' ? ' front petals' : motif === 'orbit' ? ' rings' : motif === 'coast' ? ' waves' : ' ribs')
  return {id: split + '_' + index, motif, count, palette, phase, offset, scale, text, noise: Math.floor(rng() * 2 ** 31)}
}

export function observation(record, size = 48, noisy = true) {
  const scene = illustration(record.motif, record)
  const render = raster(scene, size, size, 1)
  if (noisy) {
    const rng = random(record.noise)
    const gain = 0.94 + 0.12 * rng()
    for (let i = 0; i < render.pixels.length; i++) {
      render.pixels[i] = clamp(Math.round(gain * render.pixels[i] + 14 * (rng() - 0.5)), 0, 255)
    }
  }
  return {scene, render}
}
