import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateCurve,splitCurve,derivativeControls,curveHull} from '../src/math/curve.js'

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
