import test from 'node:test'
import assert from 'node:assert/strict'
import {directedBoundaryDistance, metrics} from '../tools/metrics.js'

function literal(a,b,w,h,stats={probes:0}){
  let sum=0
  for(const [x,y] of a){
    let best=Math.hypot(w,h)**2
    for(const [u,v] of b){
      stats.probes++
      best=Math.min(best,(x-u)**2+(y-v)**2)
      if(best===0)break
    }
    sum+=Math.sqrt(best)
  }
  return sum/Math.max(1,a.length)
}
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
function points(w,h,selected){return Array.from({length:w*h},(_,i)=>[i%w,Math.floor(i/w)]).filter(([x,y])=>selected(x,y))}

test('exact adaptive directed distance matches literal nearest boundary on thin, sparse and dense masks',()=>{
  let checks=0,transformed=0
  for(const [w,h] of [[1,1],[1,61],[61,1],[2,37],[17,43],[32,32],[80,9]])for(let seed=0;seed<24;seed++){
    const a=points(w,h,(x,y)=>(x*11+y*17+seed)%13<(seed%11))
    const b=points(w,h,(x,y)=>(x*7+y*5+seed*3)%11<((seed+4)%10))
    for(const [u,v] of [[a,b],[b,a]]){
      const stats={}
      assert.equal(directedBoundaryDistance(u,v,w,h,stats),literal(u,v,w,h))
      if(stats.method==="distance-transform")transformed++
      checks++
    }
  }
  assert.equal(checks,336)
  assert.ok(transformed>0)
})

test('dense exact distance transform replaces repeated nearest scans, sparse path stays literal',()=>{
  const w=80,h=80
  const a=points(w,h,(x,y)=>(x+y)%2===0),b=points(w,h,(x,y)=>(x+y)%2===1)
  const oldStats={probes:0},newStats={}
  const expected=literal(a,b,w,h,oldStats)
  assert.equal(directedBoundaryDistance(a,b,w,h,newStats),expected)
  assert.equal(expected,1)
  assert.equal(oldStats.probes,10_240_000)
  assert.equal(newStats.gridCells,6400)
  assert.equal(newStats.method,"distance-transform")

  const old=[],next=[]
  for(let trial=0;trial<5;trial++){
    const measure=(fn,values)=>{const start=performance.now();assert.equal(fn(),expected);values.push(performance.now()-start)}
    if(trial%2===0){
      measure(()=>literal(a,b,w,h),old);measure(()=>directedBoundaryDistance(a,b,w,h),next)
    }else{
      measure(()=>directedBoundaryDistance(a,b,w,h),next);measure(()=>literal(a,b,w,h),old)
    }
  }
  const sparseA=[[0,0],[2,3],[7,4]],sparseB=[[4,4],[2,2]],sparseOld={probes:0},sparseNew={}
  assert.equal(directedBoundaryDistance(sparseA,sparseB,w,h,sparseNew),literal(sparseA,sparseB,w,h,sparseOld))
  assert.equal(sparseNew.method,"literal");assert.equal(sparseNew.probes,sparseOld.probes)
  console.log(`Boundary native Node dense: ${oldStats.probes} literal probes vs ${newStats.gridCells} grid cells; median milliseconds ${median(old)} -> ${median(next)}; sparse ${sparseNew.probes} unchanged probes`)
  const image=which=>({width:w,height:h,pixels:Uint8Array.from(Array.from({length:w*h},(_,i)=>which(i%w,Math.floor(i/w))?[0,0,0]:[255,255,255]).flat())})
  const result=metrics(image((x,y)=>(x+y)%2===0),image((x,y)=>(x+y)%2===1),[255,255,255],[255,255,255])
  assert.equal(result.boundaryPx,1)
  assert.equal(result.iou,0)
})
