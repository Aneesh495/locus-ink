import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {desmos, desmosImport, DESMOS_SIZE, desmosRows} from '../src/desmos.js'
import {png, ppm, pretty, writeBundle} from '../src/files.js'
import {raster, rgb} from '../src/raster.js'
import {until, withChrome} from './chrome.js'
import {DESMOS_URL, desmosCases, LIVE_COLOR_MAX, LIVE_IOU_MIN} from './desmos-cases.js'
import {metrics} from './metrics.js'
import {manifest, revision} from './provenance.js'

const output = resolve(process.argv[2] || '.evidence/desmos-live')
const files = {}
const report = await withChrome(async ({run, send}) => {
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 810, deviceScaleFactor: 1, mobile: false})
  await send('Page.navigate', {url: DESMOS_URL})
  await until(() => run("location.origin === 'https://www.desmos.com' && typeof Calc?.setExpressions === 'function'"), 'public Desmos', 30000)
  const browser = await run('navigator.userAgent')
  const scripts = await run('Array.from(document.scripts, s => s.src).filter(src => src.startsWith(location.origin) && src.includes("/assets/")).sort()')
  const stages = []
  const ready = async ids => await until(() => run(`(() => {
    const ids = ${JSON.stringify(ids)};
    const available = Calc.expressionAnalysis;
    if (!ids.every(id => Object.hasOwn(available, id))) return null;
    return ids.map(id => ({
      id, graphable: !!available[id].isGraphable, error: !!available[id].isError,
      message: available[id].errorMessage || null
    }));
  })()`), 'Desmos analysis')

  async function snapshot(viewport) {
    const [left, right, bottom, top] = viewport
    const bounds = {left, right, bottom, top}
    const pixels = await run(`(async () => {
      const size = ${DESMOS_SIZE};
      const shot = await new Promise(resolve =>
        Calc.asyncScreenshot({width:size,height:size,mathBounds:${JSON.stringify(bounds)},showLabels:false},resolve));
      const img = new Image();
      img.src = shot;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      const rgba = ctx.getImageData(0,0,size,size).data;
      const rgb = new Uint8Array(size*size*3);
      for (let i=0; i<size*size; i++) {
        rgb[i*3]=rgba[i*4];
        rgb[i*3+1]=rgba[i*4+1];
        rgb[i*3+2]=rgba[i*4+2];
      }
      return rgb.toBase64();
    })()`)
    const raw = Buffer.from(pixels, 'base64')
    assert.equal(raw.length, DESMOS_SIZE * DESMOS_SIZE * 3)
    return {width: DESMOS_SIZE, height: DESMOS_SIZE, pixels: raw}
  }

  for (const [name, scene] of desmosCases()) {
    const exportRows = desmos(scene)
    const expected = desmosRows(exportRows)
    const script = desmosImport(scene)
    await run('Calc.setBlank()')
    await run(script)
    const analysis = await ready(expected.map(row => row.id))
    assert(analysis.every(row => row.graphable && !row.error), JSON.stringify({name, analysis: analysis.filter(row => row.error || !row.graphable)}))
    const rows = await run(`Calc.getExpressions().filter(row => row.id.startsWith("locus_")).map(row => ({
      id:row.id, latex:row.latex, color:row.color, domain:row.parametricDomain, fill:row.fill ?? null, lines:row.lines ?? null,
      fillOpacity:row.fillOpacity, lineOpacity:row.lineOpacity, lineWidth:row.lineWidth
    }))`)
    assert.deepEqual(rows.map(row => row.id), expected.map(row => row.id))
    for (const [i, row] of rows.entries()) {
      assert.equal(row.latex, expected[i].latex)
      assert.equal(row.color, expected[i].color)
      assert.equal(row.lines, expected[i].lines)
      assert.equal(Number(row.fillOpacity), expected[i].fillOpacity)
      assert.equal(Number(row.lineOpacity), expected[i].lineOpacity)
      if (expected[i].parametricDomain) {
        assert.deepEqual(row.domain, expected[i].parametricDomain)
        assert.equal(row.fill, expected[i].fill)
      }
      if (expected[i].lines) assert.equal(Number(row.lineWidth), expected[i].lineWidth)
    }
    const live = await snapshot(scene.view)
    const reference = raster(scene, DESMOS_SIZE)
    const paper = rgb(exportRows.paper)
    const score = metrics(reference, live, paper, paper)
    assert(score.colorMAE <= LIVE_COLOR_MAX && score.iou >= LIVE_IOU_MIN, JSON.stringify({name, score}))
    files[name + '.desmos-import.js'] = script
    files[name + '.ppm'] = ppm(live)
    files[name + '.png'] = png(live)
    files[name + '.expected.png'] = png(reference)
    files[name + '.rows.json'] = pretty({rows, analysis})
    stages.push({id: name, formulaCount: exportRows.expressions.length, score})
    console.log(name, exportRows.expressions.length, score)
  }

  await assert.rejects(run(desmosImport(desmosCases()[0][1])), /current graph is preserved/)
  await run('Calc.setExpression({id:"locus_bad",latex:"(,t)"})')
  const [invalid] = await ready(['locus_bad'])
  assert(invalid.error || !invalid.graphable, 'malformed live row accepted')
  return {version: 1, source: revision(), url: DESMOS_URL, browser, scripts, size: DESMOS_SIZE,
    observedAt: new Date().toISOString(), stages, invalid, preservesExistingGraph: true}
})
files['report.json'] = pretty(report)
files['manifest.json'] = pretty(manifest(files))
console.log(await writeBundle(output, files))
