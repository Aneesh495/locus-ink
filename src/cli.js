#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {assert} from './ast.js'
import {illustration, replacePetalCount} from './art.js'
import {desmos, desmosImport} from './desmos.js'
import {boundedFile, digest, png, ppm, pretty, readPPM, writeBundle} from './files.js'
import {reconstruct} from './fit.js'
import {raster, colorMAE} from './raster.js'
import {renderEquations} from './read-equations.js'
import {LIMITS, readScene, validate} from './scene.js'
import {serve} from './server.js'
import {svg} from './svg.js'

const commands = {
  serve: ['port'],
  demo: ['out'],
  manual: ['motif', 'out'],
  reconstruct: ['text', 'reference', 'method', 'out'],
  revise: ['scene', 'petals', 'out'],
  export: ['scene', 'out'],
  check: ['scene', 'equations']
}
const modelPath = new URL('../models/proposal.json', import.meta.url)
const model = async () => JSON.parse(await boundedFile(modelPath, 200_000))
const source = async path => readScene((await boundedFile(path, LIMITS.bytes)).toString('utf8'))
const help = `Locus Ink
  serve [--port 4173]
  demo --out DIR
  manual [--motif bloom|orbit|coast|vessel] --out DIR
  reconstruct [--text DESCRIPTION] [--reference P6.ppm] [--method learned|handcrafted] --out DIR
  revise --scene scene.json --petals 12 --out DIR
  export --scene scene.json --out DIR
  check --scene scene.json --equations expressions.json
`

export function bundle(scene) {
  const data = desmos(scene)
  const image = raster(scene, 256, 256, 2)
  const comparison = colorMAE(raster(scene, 128), renderEquations(data, 128))
  assert(comparison <= 0.004, 'export', 'equation replay exceeds color tolerance', 'EXPORT_MISMATCH')
  return {'scene.json': pretty(scene), 'expressions.json': pretty(data), 'art.svg': svg(scene),
    'art.png': png(image), 'desmos-import.js': desmosImport(scene), 'export-check.json': pretty({colorMAE: comparison, size: 128, antialias: 2, tolerance: 0.004})}
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  if (!command || ['--help', 'help'].includes(command)) {
    process.stdout.write(help)
    return
  }
  assert(Object.hasOwn(commands, command), 'command', 'unknown command')
  const options = Object.fromEntries(commands[command].map(key => [key, {type: 'string'}]))
  const {values} = parseArgs({args, options, strict: true})
  if (command === 'serve') {
    const server = await serve(Number(values.port ?? 4173))
    console.log('http://127.0.0.1:' + server.address().port)
    return
  }
  if (command === 'check') {
    const scene = await source(values.scene)
    const equations = JSON.parse(await boundedFile(values.equations, 2_400_000))
    const error = colorMAE(raster(scene, 128), renderEquations(equations, 128))
    assert(digest(pretty(desmos(scene))) === digest(pretty(equations)) && error <= 0.004,
      'check', 'export differs from the scene', 'EXPORT_MISMATCH')
    console.log(JSON.stringify({rows: equations.expressions.length, colorMAE: error, ...validateStats(scene)}))
    return
  }
  assert(values.out, 'output', 'provide --out DIR')
  let entries
  switch (command) {
    case 'manual':
      entries = bundle(illustration(values.motif))
      break
    case 'reconstruct': {
      const image = values.reference ? readPPM(await boundedFile(values.reference, 3_150_000)) : undefined
      const result = reconstruct({text: values.text, image, model: await model(), method: values.method})
      entries = {...bundle(result.scene), 'derivation.json': pretty(result.trace)}
      break
    }
    case 'revise':
      entries = bundle(replacePetalCount(await source(values.scene), Number(values.petals)))
      break
    case 'export':
      entries = bundle(await source(values.scene))
      break
    case 'demo': {
      const reference = raster(illustration('bloom', {count: 8, offset: [0.58, -0.38], phase: 0.12}), 96)
      const text = 'Overlapping flowers with alternating petals, 8 petals and protect the silhouette'
      const result = reconstruct({text, image: reference, model: await model()})
      const changed = replacePetalCount(result.scene, 12)
      const revised = bundle(changed)
      entries = {...bundle(result.scene), 'reference.ppm': ppm(reference), 'reference.png': png(reference),
        'derivation.json': pretty(result.trace), 'revised.scene.json': revised['scene.json'],
        'revised.expressions.json': revised['expressions.json'], 'revised.desmos-import.js': revised['desmos-import.js'], 'revised.svg': revised['art.svg'],
        'revised.png': revised['art.png'], 'revised.export-check.json': revised['export-check.json']}
      break
    }
  }
  console.log(await writeBundle(values.out, entries))
}

function validateStats(scene) {
  const {nodes, samples} = validate(scene)
  return {nodes, samples}
}

if (process.argv[1] && new URL('file:' + process.argv[1]).href === import.meta.url) {
  main().catch(error => {
    console.error(JSON.stringify({error: error.code ?? 'COMMAND_FAILED', message: error.message}))
    process.exitCode = 1
  })
}
