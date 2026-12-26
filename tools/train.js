import {mkdir, writeFile} from 'node:fs/promises'
import {trainAll} from './training.js'

try {

const dir = process.argv[2] || '.evidence/training'
await mkdir(dir, {recursive: true})
const {selected, runs} = trainAll()
for (const {model, summary} of runs) {
  await writeFile(dir + '/model-' + model.seed + '.json', JSON.stringify(model) + '\n')
  console.log(JSON.stringify(summary))
}
await writeFile(dir + '/training.json', JSON.stringify({selected, runs: runs.map(run => run.summary)}, null, 2) + '\n')
console.log('Selected seed ' + selected + ' on validation log loss.')
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not write training output: ' + reason);
  process.exitCode = 1;
}
