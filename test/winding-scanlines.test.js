import {test} from 'node:test'
import assert from 'node:assert/strict'
import {composite, windingScanlinePlan} from '../src/raster.js'

function ring(n, cx, cy, rx, ry, wobble=0) {
  return Array.from({length:n}, (_, i) => {
    const a = 2*Math.PI*i/n
    const r = 1+wobble*Math.sin(7*a)
    return [cx+rx*r*Math.cos(a),cy+ry*r*Math.sin(a)]
  })
}

// Independent literal scan of each row and center; group crossings by
// numeric coordinate, then use closed, nonzero-width filled intervals.
// This deliberately neither builds edge events nor uses production spans.
function literal(shapes,width,height,aa,background) {
  const w=width*aa,h=height*aa
  const data=new Float32Array(w*h*3)
  for(let i=0;i<data.length;i+=3)data.set(background,i)
  for(const {points,color,opacity} of shapes) {
    for(let r=0;r<h;r++) {
      const y=r+.5,byX=new Map()
      for(let k=0;k<points.length;k++) {
        const a=points[k],b=points[(k+1)%points.length]
        if ((a[1]<=y && y<b[1]) || (b[1]<=y && y<a[1])) {
          const x=a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1])
          byX.set(x,(byX.get(x)??0)+(b[1]>a[1]?1:-1))
        }
      }
      const sorted=[...byX].sort((a,b)=>a[0]-b[0])
      const filled=[]
      let weight=0,start=0
      for(const [x,delta] of sorted) {
        const next=weight+delta
        if(!weight&&next)start=x
        if(weight&&!next&&start<x)filled.push([start,x])
        weight=next
      }
      for(let x=0;x<w;x++)if(filled.some(([a,b])=>a<=x+.5&&x+.5<=b)) {
        const off=(r*w+x)*3
        for(let c=0;c<3;c++)data[off+c]=data[off+c]+(color[c]-data[off+c])*opacity
      }
    }
  }
  const pixels=new Uint8Array(width*height*3)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<3;c++){
    let sum=0
    for(let i=0;i<aa;i++)for(let j=0;j<aa;j++)sum+=data[((y*aa+i)*w+x*aa+j)*3+c]
    pixels[(y*width+x)*3+c]=Math.round(sum/(aa*aa))
  }
  return {width,height,pixels}
}
const fill=(points,color=[17,91,203],opacity=.65)=>({points,color,opacity,stroke:0})
const background=[240,230,220]

test('sparse winding scanline events match literal complete compositing',()=>{
  let sparse=0, dense=0
  for(let seed=0;seed<72;seed++){
    const aa=1+seed%4,width=19,height=23
    const points=ring(64+seed%61,width*aa*.5,height*aa*.5,
      width*aa*(.36+seed%7*.025),height*aa*(.43+seed%3*.035),seed%5*.024)
    if(seed%3===0)points.reverse()
    if(seed%7===0)points.splice(7,0,points[7])
    // Exact half-pixel boundaries, tiny neighboring values, repeated and
    // coincident crossings, clipping, and both orientations.
    if(seed%6===0)points.splice(0,0,[.5,.5],[.5,.5+Number.EPSILON],[.5,.5])
    const plan=windingScanlinePlan(points,0,height*aa-1)
    if(plan?.sparse)sparse++
    const crossing=Array.from({length:64},(_,i)=>[i%2?1:width*aa-1,i%2?height*aa-1:1])
    const densePlan=windingScanlinePlan(crossing,1,height*aa-2)
    if(densePlan&&!densePlan.sparse)dense++
    const shapes=[fill(points),fill(crossing,[215,12,43],.27)]
    assert.deepEqual(composite(shapes,width,height,aa,background),literal(shapes,width,height,aa,background),`seed ${seed}`)
  }
  assert(sparse>=60)
  assert.equal(dense,72)
})

test('sparse scanline work does not charge every edge on every row',()=>{
  const points=ring(64000,64,1024,44,900)
  const plan=windingScanlinePlan(points,124,1923)
  assert(plan.sparse)
  assert.equal(plan.literalVisits,115200000)
  assert.equal(plan.activeVisits,3600)
  assert(plan.preparation+plan.activeVisits < plan.literalVisits/100)
  const output=composite([fill(points,[0,0,0],1)],32,512,4,[255,255,255])
  assert.equal(output.pixels.length,32*512*3)
  assert.deepEqual([...output.pixels.slice((256*32+16)*3,(256*32+16)*3+3)],[0,0,0])
  assert.deepEqual([...output.pixels.slice(0,3)],[255,255,255])
})
