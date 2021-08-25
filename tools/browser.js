import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {illustration} from '../src/art.js'
import {protectedState} from '../src/editor.js'
import {png, pretty} from '../src/files.js'
import {raster, colorMAE} from '../src/raster.js'
import {renderEquations} from '../src/read-equations.js'
import {readScene} from '../src/scene.js'
import {serve} from '../src/server.js'

async function until(read, name, timeout = 15_000) {
  const end = Date.now() + timeout
  let failure
  while (Date.now() < end) {
    try {
      const value = await read()
      if (value) return value
    } catch (error) { failure = error }
    await delay(90)
  }
  throw Error(name + ' timed out' + (failure ? ' (' + failure.message + ')' : ''))
}

async function cdp(url) {
  const socket = new WebSocket(url)
  await once(socket, 'open')
  const pending = new Map()
  const events = []
  let next = 0
  socket.addEventListener('message', event => {
    const packet = JSON.parse(event.data)
    if (!packet.id) { events.push(packet); return }
    const {resolve, reject, timer} = pending.get(packet.id) ?? {}
    if (!timer) return
    clearTimeout(timer)
    pending.delete(packet.id)
    if (packet.error) reject(Error(JSON.stringify(packet.error)))
    else resolve(packet.result)
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++next
      const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')) }, 6000)
      pending.set(id, {resolve, reject, timer})
      socket.send(JSON.stringify({id, method, params}))
    })
  }
  return {socket, send, events}
}

const output = resolve(process.argv[2] || '.evidence/browser')
await mkdir(output, {recursive: true})
const profile = await mkdtemp(join(tmpdir(), 'locus-browser-'))
let server
let browser
let page
try {
  server = await serve(0)
  const executable = process.env.LOCUS_CHROME || (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome')
  browser = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
  {stdio: 'ignore'})
  const started = once(browser, 'spawn')
  await started
  const port = (await until(() => readFile(join(profile, 'DevToolsActivePort'), 'utf8'), 'Chrome')).split('\n')[0]
  const endpoint = 'http://127.0.0.1:' + port
  const [target] = await (await fetch(endpoint + '/json/list')).json()
  page = await cdp(target.webSocketDebuggerUrl)
  const {send} = page
  const address = 'http://127.0.0.1:' + server.address().port
  const run = async expression => {
    const response = await send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true})
    if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description || 'Browser evaluation failed')
    return response.result.value
  }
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
  await rm(invalid)
  const errors = page.events.filter(event => event.method === 'Runtime.exceptionThrown')
  assert.equal(errors.length, 0, JSON.stringify(errors))
  const result = {version: 1, browser: await run('navigator.userAgent'), motions: ['load PNG', 'fit text and image',
    'rotate petals', 'change petal count', 'recolor', 'undo and redo', 'export scene and equations', 'reject invalid scene',
    'reopen export', 'reload', 'mobile viewport'], previewMs: observedPreviewMs, replayColorMAE: delta,
    startPetals: 8, endPetals: 12, protectedLayers: before.layers.filter(layer => layer.locked).length}
  await writeFile(join(output, 'browser.json'), pretty(result))
  console.log(JSON.stringify(result))
} finally {
  page?.socket.close()
  server?.close()
  if (browser && browser.exitCode === null) {
    const exited = once(browser, 'exit').catch(() => {})
    browser.kill()
    await Promise.race([exited, delay(3000)])
  }
  await rm(profile, {recursive: true, force: true, maxRetries: 12, retryDelay: 125})
}
