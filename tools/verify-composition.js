import assert from 'node:assert/strict'
import {readFile, readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {compositionCampaign} from './composition-campaign.js'
import {manifest, revision} from './provenance.js'

try {

const directory = process.argv[2] || '.evidence/composition'
const source = process.argv[3] || revision()
const {files, report} = await compositionCampaign(source)
const list = Object.keys(files)
assert.deepEqual((await readdir(directory)).sort(), [...list, 'manifest.json'].sort())
const observed = Object.fromEntries(await Promise.all(list.map(async name => [name, await readFile(join(directory, name))])))
const captured = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))
const compare = (actual, signatures, result) => {
  assert.deepEqual(manifest(actual), signatures)
  assert.deepEqual(signatures, result, 'composition evidence differs from the independent replay')
}
const expected = manifest(files)
compare(observed, captured, expected)
const tampered = {...observed, 'lighthouse.png': observed['lighthouse.edited.png']}
assert.throws(() => compare(tampered, manifest(tampered), expected), /independent replay/)
console.log(JSON.stringify({verified: true, source, cases: report.cases.length,
  combined: report.cases.filter(item => item.mode === 'combined').length, rejected: report.rejected, tamperControl: true}))
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not verify composition evidence: ' + reason);
  process.exitCode = 1;
}
