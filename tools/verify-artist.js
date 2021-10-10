import assert from 'node:assert/strict'
import {readFile, readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {artistCampaign, summarizeArtist} from './artist-campaign.js'
import {manifest, revision} from './provenance.js'

const dir = process.argv[2] || '.evidence/artist-holdout'
const expectedSource = process.argv[3] || revision()
const capturedManifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
const replay = await artistCampaign(expectedSource)
const names = Object.keys(replay.files).concat('report.json').sort()
assert.deepEqual((await readdir(dir)).sort(), [...names, 'manifest.json'].sort())
const captured = Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(join(dir, name))])))
function integrity(files, signatures) {
  assert.deepEqual(manifest(files), signatures)
}
integrity(captured, capturedManifest)

function semanticReport(contents) {
  const report = JSON.parse(contents)
  assert.equal(report.version, 1)
  assert.equal(report.source, expectedSource)
  assert.equal(report.corpus, replay.report.corpus)
  assert.deepEqual(report.budget, replay.report.budget)
  assert.equal(report.rows.length, 72)
  assert.deepEqual(report.rows.map(row => row.id), replay.report.rows.map(row => row.id), 'artist task inventory')
  assert.deepEqual(report.rows.map(row => row.ordering), replay.report.rows.map(row => row.ordering), 'method ordering')
  const {measures, visualTargets, textTargets, unsupportedText, visualEditsVerified, visualCriterion} = report
  assert.deepEqual({measures, visualTargets, textTargets, unsupportedText, visualEditsVerified, visualCriterion},
    summarizeArtist(report.rows), 'artist aggregates')
  function deterministic(rows) {
    return rows.map(row => ({
      ...row,
      methods: Object.fromEntries(Object.entries(row.methods).map(([name, {cpuMs, wallMs, ...values}]) => [name, values]))
    }))
  }
  assert.deepEqual(deterministic(report.rows), deterministic(replay.report.rows), 'artist replay metrics')
  return report
}

function checkFiles(files, expected) {
  for (const [name, original] of Object.entries(expected)) {
    assert.equal(Buffer.compare(files[name], Buffer.from(original)), 0, 'artist artifact identity for ' + name)
  }
}

const report = semanticReport(captured['report.json'])
checkFiles(captured, replay.files)

const removed = JSON.parse(captured['report.json'])
removed.rows.shift()
Object.assign(removed, summarizeArtist(removed.rows))
const forged = {...captured, 'report.json': Buffer.from(JSON.stringify(removed))}
integrity(forged, {...capturedManifest, 'report.json': manifest(forged)['report.json']})
assert.throws(() => semanticReport(forged['report.json']), /72/)
const picture = replay.report.rows.find(row => row.edit).id + '.png'
const other = replay.report.rows.filter(row => row.edit)[2].id + '.png'
const modified = {...captured, [picture]: captured[other]}
integrity(modified, {...capturedManifest, [picture]: manifest(modified)[picture]})
assert.throws(() => checkFiles(modified, replay.files), /artist artifact identity/)
console.log(JSON.stringify({verified: true, source: report.source, cases: report.rows.length, edits: report.visualEditsVerified,
  unsupportedText: report.unsupportedText, rejectedRehashedControls: ['omitted artist task', 'altered artist render']}))
