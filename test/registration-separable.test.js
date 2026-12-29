import {test} from 'node:test'
import assert from 'node:assert/strict'
import {visibilityLoss} from '../src/registration.js'
import {sample} from '../src/observation.js'

// Independent direct per-pixel, per-channel sampler. Retain the arithmetic
// order of the original loss and gradient, including replicated borders.
function literal(source, target, [dx, dy, scale]) {
  let loss = 0
  const gradient = [0,0,0]
  const cx = (source.width - 1) / 2, cy = (source.height - 1) / 2
  for (let y = 0; y < target.height; y++) for (let x = 0; x < target.width; x++) {
    const sx = cx + (x - cx - dx) / scale, sy = cy + (y - cy - dy) / scale
    const ix = Math.floor(sx), iy = Math.floor(sy), tx = sx - ix, ty = sy - iy
    for (let c = 0; c < 3; c++) {
      const a = sample(source, ix, iy, c), b = sample(source, ix+1, iy, c)
      const v = sample(source, ix, iy+1, c), d = sample(source, ix+1, iy+1, c)
      const m = d-b-v+a
      const residual = (a+(b-a)*tx+(v-a)*ty+m*tx*ty-target.pixels[(y*target.width+x)*3+c])/255
      const gx = (b-a+m*ty)/(255*scale), gy = (v-a+m*tx)/(255*scale)
      loss += residual**2
      gradient[0] -= 2*residual*gx
      gradient[1] -= 2*residual*gy
      gradient[2] -= 2*residual*(gx*(sx-cx)+gy*(sy-cy))
    }
  }
  const area = target.width * target.height * 3
  return {loss: loss/area, gradient: gradient.map(v=>v/area)}
}
function image(width,height,seed) {
  return {width,height,pixels:Uint8Array.from({length:width*height*3},()=>{
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    return seed>>>24
  })}
}
test('separable registration exactly matches literal RGB loss and all gradient components',()=>{
  const shapes = [[1,1,3,4],[1,17,13,1],[8,48,48,8],[48,48,48,48],[16,7,1,18],[96,64,81,50]]
  const transforms = [[0,0,1],[0.36,-0.27,1.035],[-25,17,0.75],[1000,-1000,1.2],[0,0,0.001],[-1,-1,2]]
  for(const [w,h,tw,th] of shapes) for(const t of transforms) {
    const source=image(w,h,1), target=image(tw,th,2)
    assert.deepEqual(visibilityLoss(source,target,t),literal(source,target,t))
  }
})
