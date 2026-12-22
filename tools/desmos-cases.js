import {illustration, replacePetalCount} from '../src/art.js'
import {add, cos, mul, sin, v} from '../src/ast.js'
import {baseScene, layer} from '../src/scene.js'
import {COMPOSITION_SAMPLE, compileComposition} from '../src/composition.js'

export const DESMOS_URL = 'https://www.desmos.com/calculator'
export const LIVE_COLOR_MAX = 0.020
export const LIVE_IOU_MIN = 0.90

export function desmosCases() {
  const bloom = illustration('bloom', {count: 8, phase: 0.12, offset: [0.58, -0.38]})
  const micro = baseScene('Domains and layering', {paper: '#f2eee4', ink: '#70375f', blue: '#256b94', rust: '#b65034'})
  const t = v('t')
  micro.layers.push(
    layer('ellipse', 'Rotated implicit ellipse', 'ellipse', [4, 2.1],
      {offset: [-2, 1], rotation: 0.42, color: 'ink', opacity: 0.82}),
    layer('arcfill', 'Restricted filled arc', 'region', [mul(4, cos(t)), mul(3, sin(t))],
      {offset: [1, 0], domain: [-1.3, 1.9], color: 'blue', opacity: 0.62, z: 1}),
    layer('openline', 'Clipped restricted stroke', 'stroke', [mul(4, t), add(-4, t)],
      {domain: [-3, 1], color: 'rust', width: 0.26, opacity: 0.87, z: 2})
  )
  return [
    ['micro', micro],
    ['text-composition', compileComposition(COMPOSITION_SAMPLE).scene],
    ['bloom', bloom],
    ['bloom-revised', replacePetalCount(bloom, 12)],
    ['orbit', illustration('orbit', {count: 9, phase: 0.29})],
    ['coast', illustration('coast', {count: 8, phase: -0.46})],
    ['vessel', illustration('vessel', {count: 9, phase: 0.18})]
  ]
}
