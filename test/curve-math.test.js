import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateCurve,splitCurve,derivativeControls,curveHull,curveChordBound,approximateCurve,verifyApproximation,encodeApproximation,replayApproximation,encloseCurveExtrema,verifyCurveExtrema,encodeExtrema,replayExtrema,closedCurveMoments,compoundCurveMoments,affineCurveMoments} from '../src/math/curve.js'

function choose(n,k) {
  let z=1n
  for(let i=1;i<=k;i++)z=z*BigInt(n-i+1)/BigInt(i)
  return z
}
function equalRatio(actual,n,d) {
  const [a,b='1']=actual.split('/')
  assert.equal(BigInt(a)*d,n*BigInt(b))
}
test('direct Bernstein sum matches de Casteljau for all small integer nets',()=>{
  const alphabet=[-2,-1,0,1,2],ts=[[0n,1n],[1n,4n],[1n,2n],[2n,3n],[1n,1n]]
  let controls=0
  for(let n=1;n<=4;n++){
    for(let word=0;word<5**n;word++){
      const xs=Array.from({length:n},(_,i)=>alphabet[Math.floor(word/5**i)%5])
      const points=xs.map((x,i)=>[String(x),String(xs[n-i-1])])
      for(const [a,b] of ts){
        const actual=evaluateCurve(points,`${a}/${b}`)
        for(let j=0;j<2;j++){
          const sum=points.reduce((z,p,i)=>z+BigInt(p[j])*choose(n-1,i)*a**BigInt(i)*(b-a)**BigInt(n-1-i),0n)
          equalRatio(actual[j],sum,b**BigInt(n-1))
        }
        controls++
      }
    }
  }
  assert.equal(controls,3900)
})
test('subdivision remaps the original polynomial exactly and joins continuously',()=>{
  const points=[['-3/5','2'],['7/3','-11/7'],['4','2/3'],['8/9','5']]
  const split=splitCurve(points,'1/3')
  assert.deepEqual(split.left[0],points[0]);assert.deepEqual(split.right.at(-1),points.at(-1))
  assert.deepEqual(split.left.at(-1),split.point);assert.deepEqual(split.right[0],split.point)
  for(let i=0;i<=8;i++){
    assert.deepEqual(evaluateCurve(split.left,`${i}/8`),evaluateCurve(points,`${i}/24`))
    assert.deepEqual(evaluateCurve(split.right,`${i}/8`),evaluateCurve(points,`${8+2*i}/24`))
  }
  assert.deepEqual(splitCurve(points,'0').left,Array(4).fill(points[0]))
  assert.deepEqual(splitCurve(points,'1').right,Array(4).fill(points.at(-1)))
})
test('exact derivative, convex hull, singleton and invalid mathematical domains',()=>{
  assert.deepEqual(derivativeControls([['0','0'],['1/3','2'],['1','-1']]),[['2/3','4'],['4/3','-6']])
  assert.deepEqual(derivativeControls([['1','1']]),[['0','0']])
  assert.deepEqual(curveHull([['-3/5','2'],['7/3','-11/7'],['4','2/3'],['8/9','5']]),[['-3/5','4'],['-11/7','5']])
  assert.deepEqual(evaluateCurve([['2/4','-0']],'1/2'),['1/2','0'])
  assert.throws(()=>evaluateCurve([['0','1']],'2'))
  assert.throws(()=>evaluateCurve([['1/0','1']],'0'))
  assert.throws(()=>evaluateCurve([['0',1]],'0'))
  assert.throws(()=>evaluateCurve([],'0'))
  assert.throws(()=>evaluateCurve(Array(14).fill(['0','0']),'0'))
})


test('exact chord bound and adaptive independent replay on synthetic rational curves',()=>{
  const straight=[['0','0'],['1','1'],['2','2']]
  assert.equal(curveChordBound(straight),'0')
  assert.deepEqual(approximateCurve(straight,'0',1,0),{status:'complete',visited:1,leaves:[{path:'',from:['0','0'],to:['2','2'],bound:'0'}]})
  const bent=[['0','0'],['1','2'],['2','0']]
  assert.equal(curveChordBound(bent),'2')
  const exact=approximateCurve(bent,'1/2',3,1)
  assert.equal(exact.status,'complete')
  assert.equal(exact.visited,3)
  assert.deepEqual(exact.leaves.map(x=>x.bound),['1/2','1/2'])
  assert(verifyApproximation(bent,'1/2',3,1,exact))
  assert.deepEqual(approximateCurve(bent,'1/2',2,1),{status:'unknown',visited:2})
  assert.deepEqual(approximateCurve(bent,'1/2',3,0),{status:'unknown',visited:1})
  const falseBound=structuredClone(exact);falseBound.leaves[0].bound='0'
  assert(!verifyApproximation(bent,'1/2',3,1,falseBound))
  const wrongPoint=structuredClone(exact);wrongPoint.leaves[0].to=['0','0']
  assert(!verifyApproximation(bent,'1/2',3,1,wrongPoint))
  const absent=structuredClone(exact);absent.leaves.pop();absent.visited=1
  assert(!verifyApproximation(bent,'1/2',3,1,absent))
  const wrongOrder=structuredClone(exact);wrongOrder.leaves.reverse()
  assert(!verifyApproximation(bent,'1/2',3,1,wrongOrder))
  assert(!verifyApproximation(bent,'1/3',3,1,exact))
})
test('exhaustive integer control nets agree with independent power-basis replay',()=>{
  for(let n=1;n<=4;n++)for(let word=0;word<3**n;word++){
    const points=Array.from({length:n},(_,i)=>[String(i),String(Math.floor(word/3**i)%3-1)])
    const cert=approximateCurve(points,'1/8',511,10)
    assert.equal(cert.status,'complete')
    assert(verifyApproximation(points,'1/8',511,10,cert))
    assert.equal(approximateCurve(points,'1/8',cert.visited,10).status,'complete')
    if(cert.visited>1)assert.equal(approximateCurve(points,'1/8',cert.visited-1,10).status,'unknown')
  }
})


test('canonical detached envelopes independently replay or reject changed claims',()=>{
  const points=[['0','0'],['1','2'],['2','0']]
  const encoded=encodeApproximation(points,'2/4',3,1)
  assert.equal(encoded,encodeApproximation(points,'1/2',3,1))
  assert.deepEqual(replayApproximation(encoded),approximateCurve(points,'1/2',3,1))
  assert.equal(encodeApproximation(points,'1/2',2,1),null)
  assert.equal(replayApproximation(encoded+' '),null)
  for(const mutate of [
    d=>{d.version=2},d=>{d.report.visited++},d=>{d.report.leaves[0].bound='0'},
    d=>{d.points[1][1]='3'},d=>{d.extra=true},d=>{d.report.leaves[0].extra=true}
  ]){
    const d=JSON.parse(encoded);mutate(d);assert.equal(replayApproximation(JSON.stringify(d)),null)
  }
})
test('standalone command replays canonical bytes through subprocess',async()=>{
  const {spawnSync}=await import('node:child_process')
  const {fileURLToPath}=await import('node:url')
  const cli=fileURLToPath(new URL('../src/math/curve-cli.js',import.meta.url))
  const call=(op,doc)=>spawnSync(process.execPath,[cli,op],{input:typeof doc==='string'?doc:JSON.stringify(doc),encoding:'utf8'})
  const points=[['0','0'],['1','2'],['2','0']]
  const d={points,tolerance:'1/2',maxNodes:3,maxDepth:1}
  assert.deepEqual(JSON.parse(call('evaluate',{points,t:'1/2'}).stdout),['1','1'])
  assert.equal(JSON.parse(call('bound',{points}).stdout),'2')
  const cert=call('certificate',d)
  assert.equal(cert.status,0);assert.equal(cert.stdout,encodeApproximation(points,'1/2',3,1))
  const r=call('replay',cert.stdout)
  assert.equal(r.status,0);assert.deepEqual(JSON.parse(r.stdout),approximateCurve(points,'1/2',3,1))
  const bad=call('replay',cert.stdout+' ')
  assert.equal(bad.status,2);assert.equal(bad.stdout,'');assert(bad.stderr)
  assert.deepEqual(JSON.parse(call('certificate',{...d,maxNodes:2}).stdout),{status:'unknown'})
  assert.equal(call('evaluate',{points}).status,2)
})


test('degree-twelve exact scaling and explicit one-fewer boundary',()=>{
  const points=Array.from({length:13},(_,i)=>[String(i),String(i%2===0?20:-20)])
  const cert=approximateCurve(points,'1/256',4095,24)
  assert.equal(cert.status,'complete')
  assert(cert.leaves.length>16)
  assert(verifyApproximation(points,'1/256',4095,24,cert))
  assert.equal(approximateCurve(points,'1/256',cert.visited-1,24).status,'unknown')
  // Check point at t=1/2 independently: alternating Bernstein ordinates cancel.
  assert.deepEqual(evaluateCurve(points,'1/2'),['6','0'])
  assert.deepEqual(replayApproximation(encodeApproximation(points,'1/256',4095,24)),cert)
})


test('focused exact global range envelopes distinguish hull from attained values',()=>{
  const p=[['0','0'],['1','2'],['2','0']]
  assert.deepEqual(curveHull(p),[['0','2'],['0','2']])
  const cert=encloseCurveExtrema(p,'0',3,1)
  assert.deepEqual(cert,{status:'complete',visited:3,paths:['0','1'],axes:[
    {minimum:['0','0'],maximum:['2','2']},{minimum:['0','0'],maximum:['1','1']}
  ]})
  assert(verifyCurveExtrema(p,'0',3,1,cert))
  const falseReport=structuredClone(cert);falseReport.axes[1].maximum=['2','2']
  assert(!verifyCurveExtrema(p,'0',3,1,falseReport))
  assert(!verifyCurveExtrema(p,'0',3,1,{...cert,paths:['0','0']}))
  assert.deepEqual(encloseCurveExtrema(p,'0',2,1),{status:'unknown',visited:1})
  assert.deepEqual(encloseCurveExtrema(p,'0',3,0),{status:'unknown',visited:1})
})
test('refined finite extrema brackets contain independent dyadic samples',()=>{
  for(let word=0;word<81;word++){
    const p=Array.from({length:4},(_,i)=>[String(i),String(Math.floor(word/3**i)%3-1)])
    const r=encloseCurveExtrema(p,'1/32',511,10)
    assert.equal(r.status,'complete')
    assert(verifyCurveExtrema(p,'1/32',511,10,r))
    const ratio=s=>{const [n,d='1']=s.split('/');return [BigInt(n),BigInt(d)]}
    const le=(a,b)=>{a=ratio(a);b=ratio(b);return a[0]*b[1]<=b[0]*a[1]}
    for(let k=0;k<=32;k++){
      const point=evaluateCurve(p,`${k}/32`)
      for(let j=0;j<2;j++){
        assert(le(r.axes[j].minimum[0],point[j]))
        assert(le(point[j],r.axes[j].maximum[1]))
      }
    }
  }
})


test('detached extrema envelopes and CLI replay use exact canonical bytes',async()=>{
  const p=[['0','0'],['1','2'],['2','0']],d={points:p,tolerance:'0',maxNodes:3,maxDepth:1}
  const text=encodeExtrema(p,'0',3,1)
  assert.deepEqual(replayExtrema(text),encloseCurveExtrema(p,'0',3,1))
  assert.equal(replayExtrema(text+' '),null)
  const falseClaim=JSON.parse(text);falseClaim.report.axes[1].maximum=['2','2']
  assert.equal(replayExtrema(JSON.stringify(falseClaim)),null)
  const {spawnSync}=await import('node:child_process')
  const {fileURLToPath}=await import('node:url')
  const cli=fileURLToPath(new URL('../src/math/curve-cli.js',import.meta.url))
  const a=spawnSync(process.execPath,[cli,'extrema-certificate'],{input:JSON.stringify(d),encoding:'utf8'})
  assert.equal(a.status,0);assert.equal(a.stdout,text)
  const b=spawnSync(process.execPath,[cli,'extrema-replay'],{input:a.stdout,encoding:'utf8'})
  assert.equal(b.status,0);assert.deepEqual(JSON.parse(b.stdout),replayExtrema(text))
})


test('detached exact curve endpoints require both coordinates',()=>{
  const points=[['0','0'],['1','2'],['2','0']]
  const proof=approximateCurve(points,'1/2',3,1)
  assert(verifyApproximation(points,'1/2',3,1,proof))
  for(const endpoint of ['from','to'])for(const axis of [0,1]){
    const changed=structuredClone(proof)
    delete changed.leaves[0][endpoint][axis]
    assert.equal(changed.leaves[0][endpoint].length,2)
    assert(!verifyApproximation(points,'1/2',3,1,changed))
  }
})


test('exact curve input rejects missing coordinate and control rows',()=>{
  const bad=[Array(1), [Array(2)], [['1',,'x'].slice(0,2)], [[,'2']]]
  for(const points of bad){
    assert.throws(()=>evaluateCurve(points,'0'),RangeError)
    assert.throws(()=>splitCurve(points,'1/2'),RangeError)
    assert.throws(()=>derivativeControls(points),RangeError)
    assert.throws(()=>curveHull(points),RangeError)
  }
  assert.deepEqual(evaluateCurve([['1','2']],'0'),['1','2'])
})


// Independent direct power-polynomial oracle for integer control nets. Its
// integration uses a common factorial denominator, not Bernstein products.
function powerAxis(net,axis){
  const n=net.length-1
  return Array.from({length:n+1},(_,k)=>{
    let sum=0n
    for(let i=0;i<=k;i++)
      sum+=choose(n,k)*choose(k,i)*((k-i)%2?-1n:1n)*BigInt(net[i][axis])
    return sum
  })
}
function powerProduct(a,b){
  const out=Array(a.length+b.length-1).fill(0n)
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)out[i+j]+=a[i]*b[j]
  return out
}
function powerDerivative(p){
  return p.length===1?[0n]:p.slice(1).map((x,i)=>x*BigInt(i+1))
}
const AREA_DEN=Array.from({length:36},(_,i)=>BigInt(i+1)).reduce((a,b)=>a*b,1n)
function powerIntegralNumerator(p){
  return p.reduce((sum,x,i)=>sum+x*(AREA_DEN/BigInt(i+1)),0n)
}
function literalClosedMoments(segments){
  let a=0n,mx=0n,my=0n
  for(const net of segments){
    const x=powerAxis(net,0),y=powerAxis(net,1),dx=powerDerivative(x),dy=powerDerivative(y)
    a+=powerIntegralNumerator(powerProduct(x,dy))-powerIntegralNumerator(powerProduct(y,dx))
    mx+=powerIntegralNumerator(powerProduct(powerProduct(x,x),dy))
    my-=powerIntegralNumerator(powerProduct(powerProduct(y,y),dx))
  }
  return {a,mx,my,den:2n*AREA_DEN}
}

test('signed closed curve moments match independent 729 power polynomial controls',()=>{
  let controls=0
  for(let x=-4;x<=4;x++)for(let y=-4;y<=4;y++)for(let z=-4;z<=4;z++){
    const arc=[['0','0'],[String(x),String(y)],[String(z),String(x)],['2','0']]
    const segments=[arc,[['2','0'],['0','0']]]
    const expected=literalClosedMoments(segments),actual=closedCurveMoments(segments)
    equalRatio(actual.signedArea,expected.a,expected.den)
    equalRatio(actual.signedFirstMoments[0],expected.mx,expected.den)
    equalRatio(actual.signedFirstMoments[1],expected.my,expected.den)
    if(expected.a===0n)assert.equal(actual.centroid,null)
    else{
      equalRatio(actual.centroid[0],expected.mx,expected.a)
      equalRatio(actual.centroid[1],expected.my,expected.a)
    }
    const split=splitCurve(arc,'1/3')
    assert.deepEqual(closedCurveMoments([split.left,split.right,segments[1]]),actual)
    controls++
  }
  assert.equal(controls,729)
})
test('signed area respects orientation, exact closure, and zero signed mass',()=>{
  const p=[['0','0'],['3','0'],['3','2'],['0','2']]
  const ring=p.map((x,i)=>[x,p[(i+1)%p.length]])
  assert.deepEqual(closedCurveMoments(ring),
    {signedArea:'6',signedFirstMoments:['9','6'],centroid:['3/2','1']})
  assert.deepEqual(closedCurveMoments(ring.slice().reverse().map(s=>s.slice().reverse())),
    {signedArea:'-6',signedFirstMoments:['-9','-6'],centroid:['3/2','1']})
  const arch=[[['0','0'],['1/2','1/2'],['1','0']],[['1','0'],['0','0']]]
  assert.deepEqual(closedCurveMoments(arch),
    {signedArea:'-1/6',signedFirstMoments:['-1/12','-1/60'],centroid:['1/2','1/10']})
  assert.deepEqual(closedCurveMoments([[['2','3']]]),
    {signedArea:'0',signedFirstMoments:['0','0'],centroid:null})
  assert.throws(()=>closedCurveMoments([[['0','0'],['1','1']]]),RangeError)
  assert.throws(()=>closedCurveMoments(Array(1)),RangeError)
  assert.throws(()=>closedCurveMoments(Array(33).fill([['0','0']])),RangeError)
})


test('compound signed moments distinguish holes and cancellations from unsigned fills',()=>{
  const ring=points=>points.map((x,i)=>[x,points[(i+1)%points.length]])
  const outside=ring([['0','0'],['4','0'],['4','4'],['0','4']])
  const hole=ring([['1','1'],['1','2'],['2','2'],['2','1']])
  assert.deepEqual(compoundCurveMoments([outside,hole]),
    {signedArea:'15',signedFirstMoments:['61/2','61/2'],centroid:['61/30','61/30']})
  const reversed=outside.slice().reverse().map(s=>s.slice().reverse())
  assert.deepEqual(compoundCurveMoments([outside,reversed]),
    {signedArea:'0',signedFirstMoments:['0','0'],centroid:null})
  assert.throws(()=>compoundCurveMoments([]),RangeError)
  assert.throws(()=>compoundCurveMoments(Array(17).fill(outside)),RangeError)
  assert.throws(()=>compoundCurveMoments([Array(32).fill([['0','0']]),
    Array(32).fill([['0','0']]),[[['0','0']]]]),RangeError)
})
test('exact affine moment identities equal direct transformed controls for 448 cases',()=>{
  const transforms=[[1,0,0,1,3,-2],[0,-1,1,0,0,0],[-1,0,0,1,4,0],
    [2,1,0,3,-2,1],[1,2,2,1,0,0],[1,1,1,1,2,-3],[0,0,0,0,1,2]]
  let cases=0
  for(let x=-2;x<=1;x++)for(let y=-2;y<=1;y++)for(let z=-2;z<=1;z++){
    const arc=[['0','0'],[String(x),String(y)],[String(z),String(x)],['2','0']]
    const shape=[arc,[['2','0'],['0','0']]]
    for(const [a,b,c,d,tx,ty] of transforms){
      const direct=shape.map(net=>net.map(([x,y])=>
        [String(a*Number(x)+b*Number(y)+tx),String(c*Number(x)+d*Number(y)+ty)]))
      assert.deepEqual(affineCurveMoments(shape,[a,b,c,d,tx,ty].map(String)),closedCurveMoments(direct))
      cases++
    }
  }
  assert.equal(cases,448)
  const p=[['0','0'],['3','0'],['3','2'],['0','2']]
  const ring=p.map((x,i)=>[x,p[(i+1)%p.length]])
  assert.deepEqual(affineCurveMoments(ring,['1/2','0','0','1/3','2/3','-1/4']),
    {signedArea:'1',signedFirstMoments:['17/12','1/12'],centroid:['17/12','1/12']})
  assert.throws(()=>affineCurveMoments(ring,['1','0','0','1']),RangeError)
  assert.throws(()=>affineCurveMoments(ring,['1','0','0','1','0','1/0']),RangeError)
})


test('degree-twelve synthetic outline has exact independent moments and subdivision',()=>{
  const arc=Array.from({length:13},(_,i)=>[String(i),String(i%2===0?i%3:-(i%3))])
  const close=[arc.at(-1),arc[0]],shape=[arc,close]
  const expected=literalClosedMoments(shape),actual=closedCurveMoments(shape)
  equalRatio(actual.signedArea,expected.a,expected.den)
  equalRatio(actual.signedFirstMoments[0],expected.mx,expected.den)
  equalRatio(actual.signedFirstMoments[1],expected.my,expected.den)
  const split=splitCurve(arc,'3/7')
  assert.deepEqual(closedCurveMoments([split.left,split.right,close]),actual)
})

test('closed outline commands run exact native CLI and reject malformed inputs',async()=>{
  const {spawnSync}=await import('node:child_process')
  const {fileURLToPath}=await import('node:url')
  const cli=fileURLToPath(new URL('../src/math/curve-cli.js',import.meta.url))
  const call=(operation,document)=>spawnSync(process.execPath,[cli,operation],
    {input:JSON.stringify(document),encoding:'utf8'})
  const shape=[[['0','0'],['1/2','1/2'],['1','0']],[['1','0'],['0','0']]]
  const reverse=shape.slice().reverse().map(s=>s.slice().reverse())
  const direct=call('moments',{segments:shape})
  assert.equal(direct.status,0)
  assert.deepEqual(JSON.parse(direct.stdout),
    {signedArea:'-1/6',signedFirstMoments:['-1/12','-1/60'],centroid:['1/2','1/10']})
  const compound=call('compound-moments',{contours:[shape,reverse]})
  assert.equal(compound.status,0)
  assert.deepEqual(JSON.parse(compound.stdout),
    {signedArea:'0',signedFirstMoments:['0','0'],centroid:null})
  const transform=['-1','0','0','1','1','0']
  const affine=call('affine-moments',{segments:shape,transform})
  assert.equal(affine.status,0)
  assert.deepEqual(JSON.parse(affine.stdout),
    {signedArea:'1/6',signedFirstMoments:['1/12','1/60'],centroid:['1/2','1/10']})
  for(const [op,input] of [['moments',{segments:[shape[0]]}],
    ['compound-moments',{contours:[]}],['affine-moments',{segments:shape,transform:['1']}],
    ['moments',{segments:shape,points:[]}],['moments',{points:shape}]]){
    const invalid=call(op,input)
    assert.equal(invalid.status,2)
    assert.equal(invalid.stdout,'')
    assert.match(invalid.stderr,/Mathematical input:/)
  }
})
