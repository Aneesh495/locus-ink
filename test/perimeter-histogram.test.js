import assert from 'node:assert/strict'
import test from 'node:test'
import {performance} from 'node:perf_hooks'
import {borderColor, resample} from '../src/observation.js'

function literal({width,height,pixels}) {
  const channels = [[],[],[]]
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    if (x!==0 && y!==0 && x!==width-1 && y!==height-1) continue
    for (let c=0;c<3;c++) channels[c].push(pixels[(y*width+x)*3+c])
  }
  return channels.map(values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)])
}
let state=0x13579bdf
function next() {state=(Math.imul(state,1664525)+1013904223)>>>0;return state}
function make(width,height) {
  return {width,height,pixels:Uint8Array.from({length:width*height*3},()=>next()>>>24)}
}
test('finite byte spectrum preserves exact upper medians and paper padding',()=>{
  for(let i=0;i<512;i++){
    const image=make(1+next()%67,1+next()%59)
    assert.deepEqual(borderColor(image),literal(image))
  }
  for (const [w,h] of [[1,1],[1,64],[1,65],[65,1],[32,2],[33,2],[1024,1024],[1,65536]]) {
    const image=make(w,h)
    assert.deepEqual(borderColor(image),literal(image))
  }
  const image=make(1,256)
  const expected=literal(image)
  const projected=resample(image,48,48)
  assert.deepEqual(Array.from(projected.pixels.slice(0,3)),expected)
  const large=make(1,65536)
  const baseline=literal(large)
  assert.deepEqual(borderColor(large),baseline)
  const times=(fn)=>{
    const values=[]
    for(let sample=0;sample<5;sample++){
      const start=performance.now()
      for(let rep=0;rep<6;rep++)assert.deepEqual(fn(large),baseline)
      values.push(performance.now()-start)
    }
    return values.sort((a,b)=>a-b)[2]
  }
  console.log('perimeter exact 520+ controls; 65536-pixel six-query median ms literal='+times(literal).toFixed(3)+' histogram='+times(borderColor).toFixed(3))
})
