import {assert} from './ast.js'
import {motifs} from './art.js'
import {borderColor, sample} from './observation.js'

export const TEXT = 112
export const IMAGE = 8 * 8 * 4
export const HIDDEN = 24
export const OUTPUTS = motifs.length + 2
export const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value))

export function random(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let z = Math.imul(state ^ (state >>> 15), state | 1)
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
}

export function textFeatures(text) {
  const vector = new Float64Array(TEXT)
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? []
  for (let index = 0; index < words.length; index++) {
    const word = words[index]
    for (const token of [word, index === 0 ? '' : words[index - 1] + '_' + word]) {
      if (!token) continue
      let bucket = 7
      for (const char of token) bucket = (Math.imul(bucket, 31) + char.charCodeAt(0)) >>> 0
      vector[bucket % TEXT] += 1 / Math.sqrt(words.length)
    }
  }
  return vector
}

export function imageFeatures(image) {
  const paper = borderColor(image)
  const vector = new Float64Array(IMAGE)
  let index = 0
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let magnitude = 0
      for (let c = 0; c < 3; c++) {
        let difference = 0
        let energy = 0
        for (const dy of [0.23, 0.72]) {
          for (const dx of [0.23, 0.72]) {
            const value = (sample(image, (x + dx) * image.width / 8 - 0.5,
              (y + dy) * image.height / 8 - 0.5, c) - paper[c]) / 255
            difference += value / 4
            energy += Math.abs(value) / 4
          }
        }
        vector[index++] = difference
        magnitude += energy / 3
      }
      vector[index++] = magnitude
    }
  }
  return vector
}

export function inputs(text, image) {
  return {
    text: text ? textFeatures(text) : null,
    image: image ? imageFeatures(image) : null
  }
}

function linear(weight, bias, input, row) {
  const offset = row * input.length
  let result = bias[row]
  for (let i = 0; i < input.length; i++) result += weight[offset + i] * input[i]
  return result
}

function encode(branch, input, size) {
  if (!input) return null
  return Float64Array.from({length: size}, (_, row) => Math.tanh(linear(branch.w, branch.b, input, row)))
}

export function forward(model, input) {
  const text = encode(model.text, input.text, HIDDEN)
  const image = encode(model.image, input.image, HIDDEN)
  const active = Number(Boolean(text)) + Number(Boolean(image))
  assert(active > 0, 'proposal', 'expected an observation')
  const fused = Float64Array.from({length: HIDDEN}, (_, i) => ((text?.[i] ?? 0) + (image?.[i] ?? 0)) / active)
  const output = Float64Array.from({length: OUTPUTS}, (_, row) => linear(model.decoder.w, model.decoder.b, fused, row))
  const logits = Array.from(output.subarray(0, motifs.length))
  const max = Math.max(...logits)
  const weights = logits.map(value => Math.exp(value - max))
  const normalizer = weights.reduce((sum, value) => sum + value, 0)
  return {text, image, active, fused, output, probabilities: weights.map(value => value / normalizer)}
}

export function proposal(model, text, image) {
  const {output, probabilities} = forward(model, inputs(text, image))
  const choices = motifs.map((motif, i) => ({motif, probability: probabilities[i]}))
    .sort((a, b) => b.probability - a.probability)
  return {choices, count: clamp(Math.round(8 + 4 * output[motifs.length]), 4, 12),
    phase: clamp(output[motifs.length + 1], -0.8, 0.8)}
}

export function checkModel(model) {
  assert(model?.version === 1 && Number.isInteger(model.seed), 'model', 'incompatible proposal model')
  for (const [name, rows, columns] of [['text', HIDDEN, TEXT], ['image', HIDDEN, IMAGE], ['decoder', OUTPUTS, HIDDEN]]) {
    const {w, b} = model[name] || {}
    assert(Array.isArray(w) && Array.isArray(b) && w.length === rows * columns && b.length === rows &&
      [...w, ...b].every(value => Number.isFinite(value) && Math.abs(value) <= 20), 'model.' + name, 'invalid model tensor')
  }
  return model
}
