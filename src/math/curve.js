/**
 * Standalone exact rational polynomial-curve mathematics over synthetic
 * coordinate tuples. No scene, media, floating point, or rendering imports.
 */
const ZERO = [0n, 1n]
const ONE = [1n, 1n]
const abs = n => n < 0n ? -n : n
function gcd(a, b) {
  a = abs(a); b = abs(b)
  while (b) [a, b] = [b, a % b]
  return a
}
function rat(n, d = 1n) {
  if (d === 0n) throw new RangeError('Zero rational denominator')
  if (d < 0n) { n = -n; d = -d }
  const g = gcd(n, d)
  return [n / g, d / g]
}
function parse(s) {
  if (typeof s !== 'string' || s.length > 128 || !/^-?(0|[1-9]\d*)(\/[1-9]\d*)?$/.test(s)) {
    throw new RangeError('Expected a bounded rational string')
  }
  const [n, d = '1'] = s.split('/')
  return rat(BigInt(n), BigInt(d))
}
const show = ([n,d]) => d === 1n ? String(n) : `${n}/${d}`
const plus = (a,b) => rat(a[0]*b[1]+b[0]*a[1],a[1]*b[1])
const minus = (a,b) => rat(a[0]*b[1]-b[0]*a[1],a[1]*b[1])
const times = (a,b) => rat(a[0]*b[0],a[1]*b[1])
const compare = (a,b) => a[0]*b[1] < b[0]*a[1] ? -1 : a[0]*b[1] > b[0]*a[1] ? 1 : 0
const absolute = a => [abs(a[0]),a[1]]
const showPoint = p => p.map(show)
const showNet = net => net.map(showPoint)
function netOf(points) {
  if (!Array.isArray(points) || !points.length || points.length > 13 ||
      points.some(p => !Array.isArray(p) || p.length !== 2)) {
    throw new RangeError('Expected 1..13 rational coordinate pairs')
  }
  return points.map(p => p.map(parse))
}
function unit(t) {
  const x = parse(t)
  if (compare(x,ZERO)<0 || compare(x,ONE)>0) throw new RangeError('Parameter outside [0,1]')
  return x
}
function interpolate(a,b,t) {
  return a.map((x,i)=>plus(times(minus(ONE,t),x),times(t,b[i])))
}
function casteljau(net,t) {
  const left=[net[0]], right=[net.at(-1)]
  let row=net
  while(row.length>1) {
    row=row.slice(0,-1).map((p,i)=>interpolate(p,row[i+1],t))
    left.push(row[0]);right.push(row.at(-1))
  }
  return {point:row[0],left,right:right.reverse()}
}
function hull(net) {
  return [0,1].map(i=>{
    let lo=net[0][i],hi=lo
    for(const p of net){
      if(compare(p[i],lo)<0)lo=p[i]
      if(compare(p[i],hi)>0)hi=p[i]
    }
    return [show(lo),show(hi)]
  })
}
export function evaluateCurve(points,t) {
  return showPoint(casteljau(netOf(points),unit(t)).point)
}
export function splitCurve(points,t) {
  const result=casteljau(netOf(points),unit(t))
  return {point:showPoint(result.point),left:showNet(result.left),right:showNet(result.right)}
}
export function derivativeControls(points) {
  const net=netOf(points),degree=BigInt(net.length-1)
  if(!degree)return [['0','0']]
  return showNet(net.slice(0,-1).map((p,i)=>p.map((x,j)=>times([degree,1n],minus(net[i+1][j],x)))))
}
export function curveHull(points) {
  return hull(netOf(points))
}

const HALF = [1n,2n]
function chordBound(net) {
  const n=net.length-1
  let max=ZERO
  if(n===0)return max
  for(let i=0;i<=n;i++){
    const chord=interpolate(net[0],net[n],rat(BigInt(i),BigInt(n)))
    for(let j=0;j<2;j++){
      const diff=absolute(minus(net[i][j],chord[j]))
      if(compare(diff,max)>0)max=diff
    }
  }
  return max
}
export function curveChordBound(points) {
  return show(chordBound(netOf(points)))
}
function settings(tolerance,maxNodes,maxDepth) {
  const tol=parse(tolerance)
  if(compare(tol,ZERO)<0 || !Number.isInteger(maxNodes) || maxNodes<1 || maxNodes>4095 ||
     !Number.isInteger(maxDepth) || maxDepth<0 || maxDepth>24) {
    throw new RangeError('Invalid finite approximation budget')
  }
  return tol
}
export function approximateCurve(points,tolerance,maxNodes=1023,maxDepth=16) {
  const net=netOf(points),tol=settings(tolerance,maxNodes,maxDepth)
  const queue=[{net,path:''}],leaves=[]
  let visited=0
  while(queue.length){
    if(visited===maxNodes)return {status:'unknown',visited}
    const entry=queue.pop()
    visited++
    const bound=chordBound(entry.net)
    if(compare(bound,tol)<=0){
      leaves.push({path:entry.path,from:showPoint(entry.net[0]),to:showPoint(entry.net.at(-1)),bound:show(bound)})
    }else{
      if(entry.path.length===maxDepth)return {status:'unknown',visited}
      const {left,right}=casteljau(entry.net,HALF)
      queue.push({net:right,path:entry.path+'1'},{net:left,path:entry.path+'0'})
    }
  }
  return {status:'complete',visited,leaves}
}
// Independent exact power-basis reconstruction of the Bernstein controls on
// a dyadic subinterval. No call to the subdivision or approximation generator.
function binomial(n,k){
  let z=1n
  for(let i=1;i<=k;i++)z=z*BigInt(n-i+1)/BigInt(i)
  return z
}
function powers(a,n){
  const r=[ONE]
  for(let i=1;i<=n;i++)r.push(times(r[i-1],a))
  return r
}
function powerCoefficients(net){
  const n=net.length-1
  return Array.from({length:n+1},(_,k)=>[0,1].map(j=>{
    let z=ZERO
    for(let i=0;i<=k;i++)
      z=plus(z,times([binomial(n,k)*binomial(k,i)*((k-i)%2?-1n:1n),1n],net[i][j]))
    return z
  }))
}
function restrictedNet(power,a,b){
  const n=power.length-1,ap=powers(a,n),dp=powers(minus(b,a),n)
  const local=Array.from({length:n+1},(_,k)=>[0,1].map(j=>{
    let z=ZERO
    for(let i=k;i<=n;i++)z=plus(z,times(times([binomial(i,k),1n],ap[i-k]),power[i][j]))
    return times(z,dp[k])
  }))
  return Array.from({length:n+1},(_,i)=>[0,1].map(j=>{
    let z=ZERO
    for(let k=0;k<=i;k++)z=plus(z,times(rat(binomial(i,k),binomial(n,k)),local[k][j]))
    return z
  }))
}
function dyadic(path){
  let n=0n
  for(const bit of path)n=2n*n+BigInt(bit)
  const d=1n<<BigInt(path.length)
  return [rat(n,d),rat(n+1n,d)]
}
export function verifyApproximation(points,tolerance,maxNodes,maxDepth,report){
  const net=netOf(points),tol=settings(tolerance,maxNodes,maxDepth)
  if(!report || report.status!=='complete' || !Array.isArray(report.leaves) ||
     !report.leaves.length || report.leaves.length>2048 ||
     report.visited!==2*report.leaves.length-1 || report.visited>maxNodes)return false
  const power=powerCoefficients(net)
  let previous=ZERO
  for(const leaf of report.leaves){
    if(!leaf || typeof leaf.path!=='string' || leaf.path.length>maxDepth || !/^[01]*$/.test(leaf.path))return false
    const [a,b]=dyadic(leaf.path)
    if(compare(a,previous)!==0)return false
    const local=restrictedNet(power,a,b)
    const bound=chordBound(local)
    if(compare(bound,tol)>0 || leaf.bound!==show(bound) ||
       !Array.isArray(leaf.from) || !Array.isArray(leaf.to) ||
       leaf.from.length!==2 || leaf.to.length!==2 ||
       leaf.from.some((s,i)=>s!==show(local[0][i])) ||
       leaf.to.some((s,i)=>s!==show(local.at(-1)[i])))return false
    previous=b
  }
  return compare(previous,ONE)===0
}

const MAX_ENVELOPE=16*1024*1024
export function encodeApproximation(points,tolerance,maxNodes=1023,maxDepth=16){
  const net=showNet(netOf(points)),tol=show(settings(tolerance,maxNodes,maxDepth))
  const report=approximateCurve(net,tol,maxNodes,maxDepth)
  if(report.status!=='complete')return null
  const text=JSON.stringify({version:1,points:net,tolerance:tol,maxNodes,maxDepth,report})
  return text.length<=MAX_ENVELOPE?text:null
}
export function replayApproximation(text){
  if(typeof text!=='string'||text.length>MAX_ENVELOPE)return null
  try{
    const d=JSON.parse(text)
    if(!d||d.version!==1||!d.report||!Array.isArray(d.report.leaves))return null
    const points=showNet(netOf(d.points)),tolerance=show(settings(d.tolerance,d.maxNodes,d.maxDepth))
    if(!verifyApproximation(points,tolerance,d.maxNodes,d.maxDepth,d.report))return null
    const report={status:'complete',visited:d.report.visited,leaves:d.report.leaves.map(l=>({
      path:l.path,from:l.from,to:l.to,bound:l.bound
    }))}
    const canonical=JSON.stringify({version:1,points,tolerance,maxNodes:d.maxNodes,maxDepth:d.maxDepth,report})
    return text===canonical?report:null
  }catch(e){
    if(e instanceof RangeError||e instanceof TypeError||e instanceof SyntaxError)return null
    throw e
  }
}
