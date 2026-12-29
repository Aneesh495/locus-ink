import test from 'node:test'
import assert from 'node:assert/strict'
import {composite} from '../src/raster.js'

// Independent literal compositor: each subpixel is evaluated against each
// segment, not the production clipped segment rectangles or reused mask.
function literal(shapes,width,height,aa,background) {
  const w=width*aa,h=height*aa
  const grid=new Float32Array(w*h*3)
  for(let i=0;i<grid.length;i+=3) grid.set(background,i)
  for(const {points,color,opacity,stroke} of shapes) {
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      let hit=false
      if(stroke) {
        for(let j=1;j<points.length&&!hit;j++) {
          const [ax,ay]=points[j-1], [bx,by]=points[j]
          const dx=bx-ax,dy=by-ay,den=dx*dx+dy*dy
          const t=den===0?0:Math.min(1,Math.max(0,((x+.5-ax)*dx+(y+.5-ay)*dy)/den))
          const qx=ax+t*dx,qy=ay+t*dy
          hit=Math.hypot(x+.5-qx,y+.5-qy)<=stroke/2
        }
      } else {
        // The fixture's only filled layers are axis-aligned rectangles
        // with integer vertices, so half-pixel centers are never on edges.
        hit=x+.5>=points[0][0]&&x+.5<=points[2][0]&&y+.5>=points[0][1]&&y+.5<=points[2][1]
      }
      if(hit) for(let c=0;c<3;c++) {
        const at=(y*w+x)*3+c
        grid[at]+=(color[c]-grid[at])*opacity
      }
    }
  }
  const pixels=new Uint8Array(width*height*3)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) for(let c=0;c<3;c++) {
    let sum=0
    for(let i=0;i<aa;i++) for(let j=0;j<aa;j++) sum+=grid[((y*aa+i)*w+x*aa+j)*3+c]
    pixels[(y*width+x)*3+c]=Math.round(sum/(aa*aa))
  }
  return {width,height,pixels}
}

const stroke=(points,color=[17,94,203],opacity=.5,width=2.25)=>({points,color,opacity,stroke:width})
test('localized translucent strokes match literal full compositing at AA1–4',()=>{
  const background=[237,231,218]
  for(let aa=1;aa<=4;aa++) for(let seed=0;seed<24;seed++) {
    const width=Math.ceil(67/aa),height=Math.ceil(65/aa)
    const w=width*aa,h=height*aa
    const x=(seed*7)%(w+8)-4,y=(seed*11)%(h+8)-4
    const shapes=[
      stroke([[x,y],[x+4.25,y+2.75],[x+6.5,y-3.25],[x,y]],[0,45,200],.37,2.37),
      stroke([[w-2.25,h-2.75],[w+4,h+9]],[183,32,81],.63,3.31),
      {points:[[1,1],[w-1,1],[w-1,h-1],[1,h-1]],color:[31,67,122],opacity:.2,stroke:0},
      stroke([[x+2.25,y-1.75],[x+2.25,y-1.75]],[200,10,40],.8,3.07),
      stroke([[w+5,h+5],[w+7,h+7]],[0,0,0],1,1.11),
      stroke([[2,2]],[255,0,0],1,2.25),
      stroke([[-2,0],[w+2,h],[0,h],[w,0]],[2,170,34],.41,1.73),
      stroke([[1.25,1.25],[3.75,2.75],[1.25,1.25]],[250,44,3],.77,1.37)
    ]
    assert.deepEqual(composite(shapes,width,height,aa,background),literal(shapes,width,height,aa,background),`AA${aa} seed${seed}`)
  }
})

test('many single-subpixel strokes fit the actual raster work budget',()=>{
  const shapes=Array.from({length:96},()=>stroke([[10.5,10.5],[10.5,10.5]],[0,0,0],1,.8))
  const expected=new Uint8Array(256*256*3).fill(255)
  expected.fill(239,(2*256+2)*3,(2*256+2)*3+3)
  assert.deepEqual(composite(shapes,256,256,4,[255,255,255]).pixels,expected)
})

test('dense stroke work is still bounded rather than bypassing the full-mask cap',()=>{
  const shapes=Array.from({length:50},()=>stroke([[0,0],[1024,1024]],[0,0,0],.5,3))
  assert.throws(()=>composite(shapes,256,256,4,[255,255,255]),{code:'WORK_LIMIT'})
})

test('small masks retain the direct scan and do not leak across layers',()=>{
  const shapes=[stroke([[2.3,2.3],[5.7,2.3]], [0,0,0], .5, 2.1),
                stroke([[7.3,7.3],[9.2,7.3]], [0,170,0], .4, 2.1)]
  assert.deepEqual(composite(shapes,16,16,1,[255,255,255]),literal(shapes,16,16,1,[255,255,255]))
})
