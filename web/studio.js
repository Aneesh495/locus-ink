import {illustration, replacePetalCount} from '../src/art.js'
import {tau} from '../src/ast.js'
import {COMPOSITION_SAMPLE} from '../src/composition.js'
import {desmos, desmosImport, equation} from '../src/desmos.js'
import {Editor} from '../src/editor.js'
import {resample} from '../src/observation.js'
import {raster} from '../src/raster.js'
import {layer, LIMITS, readScene, validate} from '../src/scene.js'
import {svg} from '../src/svg.js'
import {imageDimensions} from './images.js'

const $ = id => document.getElementById(id)
const storageKey = 'locus-ink.scene.v1'
const defaultScene = () => illustration('bloom', {count: 8})
const expressions = type => ({
  scene: ['.scene.json', 'application/json', () => json(editor.scene)],
  equations: ['.expressions.json', 'application/json', () => json(desmos(editor.scene))],
  desmos: ['.desmos-import.js', 'text/javascript', () => desmosImport(editor.scene)],
  svg: ['.svg', 'image/svg+xml', () => svg(editor.scene)],
  trace: ['.derivation.json', 'application/json', () => json(report)]
})[type]

function status(message, failed = false) {
  $('status').textContent = message
  $('status').dataset.error = String(failed)
}

function resume() {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) return readScene(saved)
  } catch {
    requestAnimationFrame(() => status('Saved scene could not be restored. Open a scene JSON to recover it.', true))
  }
  return defaultScene()
}

const editor = new Editor(resume())
let active = 'main_shell'
let example = editor.scene.title === 'Night garden' ? 'bloom' : null
let artworkURL
let referenceURL
let reference
let referenceEpoch = 0
let report
let reportRevision = -1
let worker
let timer

function json(value) { return JSON.stringify(value, null, 2) + '\n' }

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}

function action(fn) {
  try { fn() } catch (error) {
    status(error.message, true)
    redraw()
  }
}

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(editor.scene)) }
  catch { status('Browser storage is unavailable. Export scene JSON to keep your changes.', true) }
}

function change(mutator, message = 'Scene updated.') {
  editor.change(mutator)
  status(message)
  redraw()
  save()
}

function replace(scene, message) {
  editor.replace(scene)
  active = scene.layers.find(layer => layer.id === 'main_shell')?.id ?? scene.layers[0]?.id
  $('filter').value = ''
  status(message)
  redraw()
  save()
}

function colorInputs(scene) {
  const locked = new Set(scene.layers.filter(entry => entry.locked).map(entry => entry.paint.color))
  $('palette').replaceChildren(...Object.entries(scene.palette).map(([key, value]) => {
    const input = element('input')
    input.type = 'color'
    input.value = value
    input.dataset.color = key
    input.disabled = locked.has(key)
    input.title = locked.has(key) ? key + ' (used by a protected layer)' : key
    input.setAttribute('aria-label', key + ' palette color')
    input.addEventListener('change', () => action(() => change(next => { next.palette[key] = input.value })))
    return input
  }))
}

function coefficients(scene) {
  $('parameters').replaceChildren(...scene.parameters.map(parameter => {
    const label = element('label', undefined, 'slider')
    const caption = element('span', parameter.label)
    const value = element('output', String(parameter.value))
    const slider = element('input')
    slider.type = 'range'
    slider.min = parameter.range[0]
    slider.max = parameter.range[1]
    slider.step = parameter.step
    slider.value = parameter.value
    slider.dataset.parameter = parameter.id
    slider.addEventListener('input', () => { value.value = slider.value })
    slider.addEventListener('change', () => action(() => change(next => {
      next.parameters.find(item => item.id === parameter.id).value = Number(slider.value)
    }, parameter.label + ' updated.')))
    label.append(caption, value, slider)
    return label
  }))
  const petals = scene.layers.filter(entry => /^main_petal_\d+$/.test(entry.id)).length
  $('petal-control').hidden = petals === 0
  $('petals').value = petals || ''
  $('coefficients').hidden = petals === 0 && scene.parameters.length === 0
}

function selection(scene, checked) {
  const selected = scene.layers.find(layer => layer.id === active)
  $('selection-title').textContent = selected?.label ?? 'Selected layer'
  $('lock').hidden = !selected
  $('equation-detail').hidden = !selected
  $('delete-layer').disabled = !selected || selected.locked
  if (!selected) {
    $('layer-properties').replaceChildren()
    return
  }
  $('lock').textContent = selected.locked ? 'Unlock' : 'Lock'
  const properties = element('div', undefined, 'properties')
  const fields = [
    ['X offset', 'offset-x', selected.transform.offset[0], (next, value) => { next.transform.offset[0] = value }],
    ['Y offset', 'offset-y', selected.transform.offset[1], (next, value) => { next.transform.offset[1] = value }],
    ['Rotation', 'rotation', selected.transform.rotation, (next, value) => { next.transform.rotation = value }],
    ['Opacity', 'opacity', selected.paint.opacity, (next, value) => { next.paint.opacity = value }],
    ['Z order', 'z', selected.z, (next, value) => { next.z = value }],
    ['X scale', 'scale-x', selected.transform.scale[0], (next, value) => { next.transform.scale[0] = value }],
    ['Y scale', 'scale-y', selected.transform.scale[1], (next, value) => { next.transform.scale[1] = value }]
  ]
  if (selected.kind === 'stroke') {
    fields.push(['Line width', 'width', selected.paint.width, (next, value) => { next.paint.width = value }])
  }
  if (['region', 'stroke'].includes(selected.kind)) {
    fields.push(['Domain start', 'domain-start', selected.domain[0], (next, value) => { next.domain[0] = value }],
      ['Domain end', 'domain-end', selected.domain[1], (next, value) => { next.domain[1] = value }])
  }
  for (const [label, id, value, assign] of fields) {
    const wrapper = element('label', label)
    const input = element('input')
    input.type = 'number'
    input.step = id === 'z' ? '1' : 'any'
    input.value = String(Number(value.toFixed(6)))
    input.dataset.field = id
    input.disabled = selected.locked
    input.addEventListener('change', () => action(() => change(next => assign(next.layers.find(layer => layer.id === active), input.valueAsNumber))))
    wrapper.append(input)
    properties.append(wrapper)
  }
  const color = element('label', 'Color')
  const picker = element('select')
  picker.disabled = selected.locked
  picker.append(...Object.keys(scene.palette).map(key => new Option(key, key, false, key === selected.paint.color)))
  picker.addEventListener('change', () => action(() => change(next => {
    next.layers.find(layer => layer.id === active).paint.color = picker.value
  })))
  color.append(picker)
  properties.append(color)
  $('layer-properties').replaceChildren(properties)
  const params = new Map(scene.parameters.map(parameter => [parameter.id, parameter.value]))
  $('latex').textContent = equation(checked.compiled.find(entry => entry.layer.id === active), params) +
    (['region', 'stroke'].includes(selected.kind) ? '   t ∈ [' + selected.domain.join(', ') + ']' : '')
  $('ast').value = json(selected.equations).trim()
  $('ast').disabled = selected.locked
  $('edit-expression').querySelector('button').disabled = selected.locked
}

function layers(checked) {
  const filter = $('filter').value.toLowerCase()
  const scene = editor.scene
  const scroll = $('layers').scrollTop
  const rows = checked.compiled.toReversed().filter(({layer}) => (layer.label + ' ' + layer.id).toLowerCase().includes(filter))
  $('layers').replaceChildren(...rows.map(({layer}) => {
    const li = element('li')
    const button = element('button')
    const swatch = element('span', undefined, 'swatch')
    swatch.style.background = scene.palette[layer.paint.color]
    button.type = 'button'
    button.dataset.layer = layer.id
    button.setAttribute('aria-pressed', String(layer.id === active))
    button.append(swatch, element('span', layer.label), element('span', layer.locked ? 'Locked' : layer.kind, 'layer-state'))
    button.addEventListener('click', () => {
      active = layer.id
      layers(checked)
      selection(scene, checked)
      $('layers').querySelector('[data-layer="' + active + '"]')?.focus({preventScroll: true})
    })
    li.append(button)
    return li
  }))
  $('layers').scrollTop = scroll
}

function redraw() {
  const scene = editor.scene
  const checked = validate(scene)
  $('scene-title').textContent = scene.title
  $('scene-stats').textContent = scene.layers.length + ' equations · ' + scene.parameters.length + ' sliders'
  $('layer-count').textContent = String(scene.layers.length)
  $('undo').disabled = !editor.canUndo
  $('redo').disabled = !editor.canRedo
  document.querySelector('[data-export="trace"]').disabled = !report || reportRevision !== editor.revision
  if (!scene.layers.some(layer => layer.id === active)) active = scene.layers.at(-1)?.id
  const url = URL.createObjectURL(new Blob([svg(scene)], {type: 'image/svg+xml'}))
  $('artwork').src = url
  $('artwork').alt = scene.title + ', rendered from its equations'
  if (artworkURL) URL.revokeObjectURL(artworkURL)
  artworkURL = url
  colorInputs(scene)
  coefficients(scene)
  layers(checked)
  selection(scene, checked)
}

function overlay() {
  $('overlay-control').hidden = !reference
  const alpha = Number($('blend').value)
  $('overlay').hidden = !reference || alpha === 0
  $('overlay').style.opacity = String(alpha)
}

function setReference(image, label) {
  reference = image
  if (referenceURL) URL.revokeObjectURL(referenceURL)
  referenceURL = undefined
  $('clear-reference').hidden = !image
  $('upload-label').textContent = label || 'Choose image'
  $('blend').value = '0'
  overlay()
  if (!image) return
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  const data = ctx.createImageData(image.width, image.height)
  for (let pixel = 0; pixel < image.width * image.height; pixel++) {
    for (let channel = 0; channel < 3; channel++) data.data[pixel * 4 + channel] = image.pixels[pixel * 3 + channel]
    data.data[pixel * 4 + 3] = 255
  }
  ctx.putImageData(data, 0, 0)
  const epoch = referenceEpoch
  canvas.toBlob(blob => {
    if (!blob || epoch !== referenceEpoch) return
    referenceURL = URL.createObjectURL(blob)
    $('overlay').src = referenceURL
  })
}

async function loadReference(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8_000_000) throw Error('Choose a PNG, JPEG, or WebP under 8 MB.')
  const [width, height] = imageDimensions(await file.arrayBuffer(), file.type)
  if (width < 1 || height < 1 || width * height > 16_000_000) throw Error('Choose an image under 16 megapixels.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const shrink = Math.max(1, Math.max(bitmap.width, bitmap.height) / 512)
    canvas.width = Math.max(1, Math.round(bitmap.width / shrink))
    canvas.height = Math.max(1, Math.round(bitmap.height / shrink))
    const ctx = canvas.getContext('2d', {willReadFrequently: true})
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const pixels = new Uint8Array(canvas.width * canvas.height * 3)
    for (let i = 0; i < pixels.length / 3; i++) {
      for (let c = 0; c < 3; c++) pixels[i * 3 + c] = data[i * 4 + c]
    }
    return resample({width: canvas.width, height: canvas.height, pixels}, 96)
  } finally { bitmap.close() }
}

function stopWorker() {
  if (worker) worker.terminate()
  worker = undefined
  clearTimeout(timer)
  $('fit').disabled = false
  $('cancel').hidden = true
}

function startFit() {
  const text = $('description').value.trim()
  if (!text && !reference) {
    status('Enter a description or choose a reference image.', true)
    return
  }
  stopWorker()
  const job = new Worker('/web/worker.js', {type: 'module'})
  worker = job
  const revision = editor.revision
  const epoch = referenceEpoch
  $('fit').disabled = true
  $('cancel').hidden = false
  status('Searching equation programs…')
  timer = setTimeout(() => {
    stopWorker()
    status('Reconstruction timed out. Try a simpler reference.', true)
  }, 20_000)
  job.onerror = () => {
    if (worker !== job) return
    stopWorker()
    status('Reconstruction worker failed to start.', true)
  }
  job.onmessage = ({data}) => {
    if (worker !== job) return
    stopWorker()
    if (data.error) return status(data.error, true)
    if (editor.revision !== revision || referenceEpoch !== epoch || $('description').value.trim() !== text) {
      return status('Inputs changed during reconstruction. Run it again with the current inputs.', true)
    }
    const {scene, trace} = data.result
    report = trace
    example = null
    const message = trace.intentStatus === 'reference-only' ?
      'Reconstructed from the reference. The description is outside the supported motifs.' :
      'Reconstructed ' + scene.layers.length + ' equations from ' + (trace.input === 'combined' ? 'text and image' : trace.input) + '.'
    replace(scene, message)
    reportRevision = editor.revision
    redraw()
    markExample()
  }
  job.postMessage({text, image: reference})
}

function markExample() {
  for (const button of document.querySelectorAll('[data-example]')) {
    button.setAttribute('aria-pressed', String(button.dataset.example === example))
  }
}

function download(name, contents, type) {
  const url = URL.createObjectURL(new Blob([contents], {type}))
  const link = element('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

$('composition-example').addEventListener('click', () => {
  $('description').value = COMPOSITION_SAMPLE
  $('description').focus()
})
$('fit').addEventListener('click', () => action(startFit))
$('cancel').addEventListener('click', () => { stopWorker(); status('Reconstruction canceled.') })
$('upload').addEventListener('click', () => $('reference-file').click())
$('reference-file').addEventListener('change', async () => {
  const file = $('reference-file').files[0]
  if (!file) return
  const epoch = ++referenceEpoch
  try {
    const image = await loadReference(file)
    if (epoch !== referenceEpoch) return
    setReference(image, file.name)
    status('Reference image attached.')
  } catch (error) {
    if (epoch === referenceEpoch) status(error.message, true)
  } finally { $('reference-file').value = '' }
})
$('sample-reference').addEventListener('click', () => {
  referenceEpoch++
  setReference(raster(illustration('bloom', {count: 8, offset: [0.58, -0.38], phase: 0.12}), 96), 'Generated flower study')
  status('Demo reference attached.')
})
$('clear-reference').addEventListener('click', () => { referenceEpoch++; setReference(); status('Reference removed.') })
$('blend').addEventListener('input', overlay)
$('axes').addEventListener('click', () => {
  $('grid').hidden = !$('grid').hidden
  $('axes').setAttribute('aria-pressed', String(!$('grid').hidden))
})
$('open-scene').addEventListener('click', () => $('scene-file').click())
$('scene-file').addEventListener('change', async () => {
  const file = $('scene-file').files[0]
  if (!file) return
  try {
    if (file.size > LIMITS.bytes) throw Error('Scene exceeds the 1 MiB limit.')
    const scene = readScene(await file.text())
    example = null
    replace(scene, 'Opened ' + scene.title + '.')
    markExample()
  } catch (error) { status(error.message, true) }
  finally { $('scene-file').value = '' }
})
$('undo').addEventListener('click', () => { editor.undo(); status('Edit undone.'); redraw(); save() })
$('redo').addEventListener('click', () => { editor.redo(); status('Edit restored.'); redraw(); save() })
$('filter').addEventListener('input', () => layers(validate(editor.scene)))
$('validate').addEventListener('click', () => action(() => {
  const checked = validate(editor.scene)
  status('Valid program. ' + checked.nodes + ' expanded AST nodes, ' + checked.samples + ' maximum curve samples.')
}))
$('lock').addEventListener('click', () => action(() => {
  const locked = editor.scene.layers.find(layer => layer.id === active).locked
  editor.lock(active, !locked)
  status(locked ? 'Layer unlocked.' : 'Layer protected.')
  redraw()
  save()
}))
$('add-layer').addEventListener('click', () => action(() => {
  const scene = editor.scene
  const ids = new Set(scene.layers.map(entry => entry.id))
  let number = 1
  while (ids.has('ellipse_' + number)) number++
  let z = Math.max(0, ...scene.layers.map(entry => entry.z))
  z = Math.min(1000, z + 1)
  active = 'ellipse_' + number
  const color = Object.keys(scene.palette).find(key => key !== scene.background) ?? scene.background
  change(next => next.layers.push(layer(active, 'Ellipse ' + number, 'ellipse', [2, 1], {color, z, domain: [0, tau]})), 'Ellipse added.')
}))
$('delete-layer').addEventListener('click', () => action(() => change(scene => {
  scene.layers = scene.layers.filter(layer => layer.id !== active)
}, 'Layer removed. Undo to restore it.')))
$('petals').addEventListener('change', () => action(() => change(next => {
  Object.assign(next, replacePetalCount(next, Number($('petals').value)))
}, 'Petal count updated. Protected layers are intact.')))
$('edit-expression').addEventListener('submit', event => {
  event.preventDefault()
  action(() => change(next => {
    if ($('ast').value.length > LIMITS.bytes) throw Error('Equation is too large.')
    next.layers.find(layer => layer.id === active).equations = JSON.parse($('ast').value)
  }, 'Equation applied.'))
})
for (const button of document.querySelectorAll('[data-example]')) button.addEventListener('click', () => action(() => {
  example = button.dataset.example
  replace(illustration(example, {count: 8}), 'Opened manual scene.')
  markExample()
}))
for (const button of document.querySelectorAll('[data-export]')) button.addEventListener('click', () => action(() => {
  const [extension, type, content] = expressions(button.dataset.export)
  const name = editor.scene.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scene'
  download(name + extension, content(), type)
  document.querySelector('.export-menu').open = false
  status('Exported ' + name + extension + '.')
}))
redraw()
