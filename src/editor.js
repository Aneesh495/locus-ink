import {assert} from './ast.js'
import {validate} from './scene.js'

function dependencies(expression, into) {
  if (!Array.isArray(expression)) return
  if (expression[0] === 'var') {
    if (!['t', 'i'].includes(expression[1])) into.add(expression[1])
  } else {
    for (const child of expression.slice(1)) dependencies(child, into)
  }
}

export function protectedState(scene) {
  const params = new Set()
  const colors = new Set()
  const layers = scene.layers.filter(layer => layer.locked)
  for (const layer of layers) {
    colors.add(layer.paint.color)
    layer.equations.forEach(expr => dependencies(expr, params))
  }
  return JSON.stringify({
    view: layers.length ? scene.view : [],
    layers,
    params: scene.parameters.filter(param => params.has(param.id)),
    palette: [...colors].sort().map(key => [key, scene.palette[key]])
  })
}

export class Editor {
  #scene
  #history = []
  #future = []
  revision = 0

  constructor(scene) {
    validate(scene)
    this.#scene = structuredClone(scene)
  }

  get scene() { return structuredClone(this.#scene) }
  get canUndo() { return this.#history.length > 0 }
  get canRedo() { return this.#future.length > 0 }

  #record(next) {
    if (JSON.stringify(next) === JSON.stringify(this.#scene)) return this.scene
    this.#history.push(this.#scene)
    if (this.#history.length > 36) this.#history.shift()
    this.#scene = structuredClone(next)
    this.#future = []
    this.revision++
    return this.scene
  }

  change(mutator) {
    const next = this.scene
    mutator(next)
    validate(next)
    assert(protectedState(next) === protectedState(this.#scene), 'edit', 'a protected layer or dependency would change', 'LOCKED')
    return this.#record(next)
  }

  lock(id, state) {
    const next = this.scene
    const layer = next.layers.find(layer => layer.id === id)
    assert(layer && typeof state === 'boolean', 'edit', 'invalid lock target')
    layer.locked = state
    return this.#record(next)
  }

  replace(scene) {
    validate(scene)
    return this.#record(structuredClone(scene))
  }

  undo() {
    if (!this.canUndo) return this.scene
    this.#future.push(this.#scene)
    this.#scene = this.#history.pop()
    this.revision++
    return this.scene
  }

  redo() {
    if (!this.canRedo) return this.scene
    this.#history.push(this.#scene)
    this.#scene = this.#future.pop()
    this.revision++
    return this.scene
  }
}
