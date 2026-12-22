import {motifs} from '../src/art.js'
import {forward, inputs, random, HIDDEN, TEXT, IMAGE, OUTPUTS} from '../src/proposal.js'
import {example, observation, SPLITS} from './splits.js'

export const SEEDS = [17, 67, 149]
export const EPOCHS = 25

function initialize(seed) {
  const rng = random(seed)
  function layer(rows, columns) {
    const scale = Math.sqrt(6 / (rows + columns))
    return {w: Array.from({length: rows * columns}, () => (rng() * 2 - 1) * scale), b: Array(rows).fill(0)}
  }
  return {version: 1, seed, text: layer(HIDDEN, TEXT), image: layer(HIDDEN, IMAGE), decoder: layer(OUTPUTS, HIDDEN)}
}

export function dataset() {
  return Object.fromEntries(['train', 'validation', 'heldout'].map(split => [
    split, Array.from({length: SPLITS[split].count}, (_, index) => {
      const record = example(split, index)
      return {record, feature: inputs(record.text, observation(record).render)}
    })
  ]))
}

function score(model, examples) {
  const outcomes = {}
  for (const mode of ['text', 'image', 'combined']) {
    let correct = 0
    let error = 0
    let logLoss = 0
    for (const {record, feature} of examples) {
      const {probabilities, output} = forward(model, {
        image: mode === 'text' ? null : feature.image,
        text: mode === 'image' ? null : feature.text
      })
      const truth = motifs.indexOf(record.motif)
      if (probabilities.indexOf(Math.max(...probabilities)) === truth) correct++
      error += Math.abs(record.count - (8 + 4 * output[motifs.length]))
      logLoss -= Math.log(Math.max(1e-16, probabilities[truth]))
    }
    outcomes[mode] = {targets: examples.length, correct, countMAE: error / examples.length, logLoss: logLoss / examples.length}
  }
  return outcomes
}

function update(layer, input, gradient, rate) {
  for (let row = 0; row < gradient.length; row++) {
    const change = rate * gradient[row]
    layer.b[row] -= change
    for (let i = 0; i < input.length; i++) layer.w[row * input.length + i] -= change * input[i]
  }
}

export function train(seed, data) {
  const model = initialize(seed)
  const rng = random(seed + 61222)
  const order = Array.from(data.train.keys())
  const loss = []
  let steps = 0
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    const rate = 0.048 / (1 + 0.055 * epoch)
    let epochLoss = 0
    for (const index of order) {
      const {record, feature} = data.train[index]
      const dropout = rng()
      const input = {text: dropout < 0.25 ? null : feature.text, image: dropout > 0.75 ? null : feature.image}
      const pass = forward(model, input)
      const label = motifs.indexOf(record.motif)
      const count = (record.count - 8) / 4
      const g = Float64Array.from([...pass.probabilities, 0.38 * (pass.output[motifs.length] - count),
        0.2 * (pass.output[motifs.length + 1] - record.phase)])
      g[label] -= 1
      epochLoss += -Math.log(pass.probabilities[label]) + 0.19 * (pass.output[motifs.length] - count) ** 2 +
        0.1 * (pass.output[motifs.length + 1] - record.phase) ** 2
      const hidden = Float64Array.from({length: HIDDEN}, (_, i) =>
        g.reduce((sum, value, row) => sum + value * model.decoder.w[row * HIDDEN + i], 0) / pass.active)
      for (const name of ['text', 'image']) {
        if (!input[name]) continue
        update(model[name], input[name], hidden.map((value, i) => value * (1 - pass[name][i] ** 2)), rate)
      }
      update(model.decoder, pass.fused, g, rate)
      steps++
    }
    loss.push(epochLoss / order.length)
  }
  // Quantize at the persisted checkpoint boundary, then score the persisted weights.
  for (const layer of [model.text, model.image, model.decoder]) {
    for (const key of ['w', 'b']) layer[key] = layer[key].map(value => Number(value.toFixed(8)))
  }
  return {model, summary: {seed, steps, loss, validation: score(model, data.validation), heldout: score(model, data.heldout)}}
}

export function trainAll() {
  const data = dataset()
  const runs = SEEDS.map(seed => train(seed, data))
  const validation = run => Object.values(run.summary.validation).reduce((total, metric) => total + metric.logLoss, 0)
  const selected = [...runs].sort((a, b) => validation(a) - validation(b))[0].model.seed
  return {selected, runs}
}
