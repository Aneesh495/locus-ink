import assert from 'node:assert/strict'
import {readFile, readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {desmos, desmosImport, DESMOS_SIZE, desmosRows} from '../src/desmos.js'
import {png, readPPM} from '../src/files.js'
import {raster, rgb} from '../src/raster.js'
import {DESMOS_URL, desmosCases, LIVE_COLOR_MAX, LIVE_IOU_MIN} from './desmos-cases.js'
import {metrics} from './metrics.js'
import {manifest, revision} from './provenance.js'

try {

const dir = process.argv[2] || '.evidence/desmos-live'
const signatures = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
const load = name => readFile(join(dir, name))
const cases = desmosCases()
const expectedNames = ['report.json', ...cases.flatMap(([name]) =>
  ['.desmos-import.js', '.ppm', '.png', '.expected.png', '.rows.json'].map(suffix => name + suffix))]
assert.deepEqual((await readdir(dir)).sort(), [...expectedNames, 'manifest.json'].sort())
const files = Object.fromEntries(await Promise.all(expectedNames.map(async name => [name, await load(name)])))
assert.deepEqual(manifest(files), signatures)
const report = JSON.parse(files['report.json'])
assert.equal(report.version, 1)
assert.equal(report.source, process.argv[3] || revision())
assert.equal(report.url, DESMOS_URL)
assert.equal(report.size, DESMOS_SIZE)
assert(report.invalid.error || !report.invalid.graphable)
assert(report.preservesExistingGraph)
assert.deepEqual(report.stages.map(stage => stage.id), cases.map(([name]) => name))
for (const [index, [name, scene]] of cases.entries()) {
  const equations = desmos(scene)
  const expected = desmosRows(equations)
  const observed = JSON.parse(files[name + '.rows.json'])
  assert.deepEqual(observed.analysis, expected.map(row => ({id:row.id, graphable:true, error:false, message:null})))
  assert.equal(report.stages[index].formulaCount, equations.expressions.length)
  assert.deepEqual(observed.rows.map(row => row.id), expected.map(row => row.id))
  for (const [i, row] of observed.rows.entries()) {
    const wanted = expected[i]
    assert.equal(row.latex, wanted.latex)
    assert.equal(row.color, wanted.color)
    assert.equal(row.lines, wanted.lines)
    assert.equal(Number(row.fillOpacity), wanted.fillOpacity)
    assert.equal(Number(row.lineOpacity), wanted.lineOpacity)
    if (wanted.parametricDomain) {
      assert.deepEqual(row.domain, wanted.parametricDomain)
      assert.equal(row.fill, wanted.fill)
    }
    if (wanted.lines) assert.equal(Number(row.lineWidth), wanted.lineWidth)
  }
  const live = readPPM(files[name + '.ppm'])
  const reference = raster(scene, DESMOS_SIZE)
  assert.deepEqual(files[name + '.png'], png(live))
  assert.deepEqual(files[name + '.expected.png'], png(reference))
  assert.equal(files[name + '.desmos-import.js'].toString(), desmosImport(scene))
  const paper = rgb(equations.paper)
  const score = metrics(reference, live, paper, paper)
  assert.deepEqual(report.stages[index].score, score)
  assert(score.colorMAE <= LIVE_COLOR_MAX && score.iou >= LIVE_IOU_MIN)
}
console.log(JSON.stringify({verified: true, source: report.source, graphs: cases.length,
  rows: report.stages.reduce((sum, stage) => sum + stage.formulaCount, 0)}))
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not verify Desmos evidence: ' + reason);
  process.exitCode = 1;
}
