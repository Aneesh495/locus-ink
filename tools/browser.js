import assert from 'node:assert/strict'
import {mkdir, readFile, rm, writeFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {illustration} from '../src/art.js'
import {desmosImport} from '../src/desmos.js'
import {protectedState} from '../src/editor.js'
import {png, pretty} from '../src/files.js'
import {raster, colorMAE} from '../src/raster.js'
import {renderEquations} from '../src/read-equations.js'
import {readScene} from '../src/scene.js'
import {serve} from '../src/server.js'

import {until, withChrome} from './chrome.js'

try {

const output = resolve(process.argv[2] || '.evidence/browser')
await mkdir(output, {recursive: true})
const server = await serve(0)
try {
  await withChrome(async ({send, run, events}) => {
    const address = 'http://127.0.0.1:' + server.address().port
    const state = () => run("JSON.parse(localStorage.getItem('locus-ink.scene.v1'))")
    const click = id => run('document.getElementById(' + JSON.stringify(id) + ').click()')
    const change = (selector, value) => run('(() => { const el = document.querySelector(' + JSON.stringify(selector) +
      '); el.value = ' + JSON.stringify(String(value)) + "; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); })()")
    const status = substring => until(() => run("document.querySelector('#status')?.textContent.includes(" + JSON.stringify(substring) + ')'), substring)
    const screenshot = async name => {
      await run("document.querySelector('#artwork').decode()")
      const {data} = await send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false})
      await writeFile(join(output, name), Buffer.from(data, 'base64'))
    }
    const fileInput = async (selector, path) => {
      const {root} = await send('DOM.getDocument')
      const {nodeId} = await send('DOM.querySelector', {nodeId: root.nodeId, selector})
      await send('DOM.setFileInputFiles', {files: [path], nodeId})
    }
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Page.setDownloadBehavior', {behavior: 'allow', downloadPath: output})
    await send('Emulation.setDeviceMetricsOverride', {width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false})
    await send('Page.navigate', {url: address})
    await until(() => run("Boolean(document.querySelector('#artwork')?.src.startsWith('blob:'))"), 'studio boot')
    await screenshot('studio.png')

    const reference = raster(illustration('bloom', {count: 8, phase: 0.12, offset: [0.58, -0.38]}), 96)
    const referencePath = join(output, 'operator-reference.png')
    await writeFile(referencePath, png(reference))
    await fileInput('#reference-file', referencePath)
    await status('Reference image attached.')
    await change('#blend', 0.35)
    assert.equal(await run("document.querySelector('#overlay').hidden"), false)
    await change('#blend', 0)
    await click('fit')
    await status('equations from text and image')
    const before = await state()
    assert.equal(before.layers.filter(layer => /^main_petal_/.test(layer.id)).length, 8)
    const begin = performance.now()
    await change('[data-parameter="main_roll"]', 0.48)
    await status('Front petal rotation updated.')
    await run("document.querySelector('#artwork').decode()")
    const observedPreviewMs = performance.now() - begin
    await change('#petals', 12)
    await status('Petal count updated')
    const revised = await state()
    assert.equal(revised.layers.filter(layer => /^main_petal_/.test(layer.id)).length, 12)
    assert.equal(protectedState(revised), protectedState(before))
    assert.equal(revised.parameters.find(parameter => parameter.id === 'main_roll').value, 0.48)
    assert(await run("document.querySelector('[data-color=shade]').disabled"))
    await change('[data-color="hot"]', '#ff9d77')
    await click('undo')
    assert.deepEqual(await state(), revised)
    await click('redo')
    assert.equal((await state()).palette.hot, '#ff9d77')
    await click('undo')
    const download = (key, name) => {
      return run("document.querySelector('.export-menu').open = true; document.querySelector('[data-export=" + key + "]').click()")
        .then(() => until(() => readFile(join(output, name)), 'download ' + name))
    }
    const sceneFile = await download('scene', 'night-garden.scene.json')
    assert.deepEqual(readScene(sceneFile.toString('utf8')), revised)
    const exported = JSON.parse(await download('equations', 'night-garden.expressions.json'))
    const importer = await download('desmos', 'night-garden.desmos-import.js')
    assert.equal(importer.toString(), desmosImport(revised))
    const delta = colorMAE(raster(revised, 128), renderEquations(exported, 128))
    assert(delta < 0.004)

    const invalid = join(output, 'invalid.scene.json')
    await writeFile(invalid, JSON.stringify({...revised, image: 'data:image/png;base64,AAAA'}))
    await fileInput('#scene-file', invalid)
    await status('expected fields')
    assert.deepEqual(await state(), revised)
    await fileInput('#scene-file', join(output, 'night-garden.scene.json'))
    await status('Opened Night garden')
    await send('Page.reload', {ignoreCache: true})
    await until(() => run("Number(document.querySelector('#petals')?.value) === 12"), 'reload persistence')
    assert.deepEqual(await state(), revised)
    await screenshot('studio-revision.png')
    await send('Emulation.setDeviceMetricsOverride', {width: 412, height: 892, deviceScaleFactor: 1, mobile: true})
    assert(await run('document.documentElement.scrollWidth <= innerWidth'))
    await screenshot('studio-mobile.png')
    await send('Emulation.setDeviceMetricsOverride', {width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false})
    await click('composition-example')
    await click('fit')
    await status('6 equations from text.')
    const composed = await state()
    assert.equal(composed.title, 'Harbor light')
    const [towerX, towerY] = composed.layers.find(layer => layer.id === 'tower').transform.offset
    assert(towerX === 0 && Math.abs(towerY + 1.7) < 1e-12)
    assert(composed.layers.find(layer => layer.id === 'base').locked)
    const composition = await download('desmos', 'harbor-light.desmos-import.js')
    assert.equal(composition.toString(), desmosImport(composed))
    await screenshot('studio-composition.png')
    await rm(invalid)
    const errors = events.filter(event => event.method === 'Runtime.exceptionThrown')
    assert.equal(errors.length, 0, JSON.stringify(errors))
    const result = {version: 1, browser: await run('navigator.userAgent'), motions: ['load PNG', 'fit text and image',
      'rotate petals', 'change petal count', 'recolor', 'undo and redo', 'export scene and equations', 'reject invalid scene',
      'reopen export', 'reload', 'mobile viewport', 'compile and export a composition'], previewMs: observedPreviewMs, replayColorMAE: delta,
      startPetals: 8, endPetals: 12, protectedLayers: before.layers.filter(layer => layer.locked).length}
    await writeFile(join(output, 'browser.json'), pretty(result))
    console.log(JSON.stringify(result))
  })
} finally {
  server.close()
}
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not write browser evidence: ' + reason);
  process.exitCode = 1;
}
