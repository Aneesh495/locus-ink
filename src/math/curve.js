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
      Array.from(points).some(p => !Array.isArray(p) || p.length !== 2)) {
    throw new RangeError('Expected 1..13 rational coordinate pairs')
  }
  // Dense conversion makes missing coordinates explicit and subject to parsing.
  return Array.from(points,p => Array.from(p,parse))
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
       [0,1].some(i=>leaf.from[i]!==show(local[0][i])) ||
       [0,1].some(i=>leaf.to[i]!==show(local.at(-1)[i])))return false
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

function rangeSummary(entries){
  const output=[]
  for(let axis=0;axis<2;axis++){
    let outerMin=entries[0].net[0][axis],outerMax=outerMin
    let innerMin=outerMin,innerMax=outerMin
    for(const e of entries){
      for(const p of e.net){
        const x=p[axis]
        if(compare(x,outerMin)<0)outerMin=x
        if(compare(x,outerMax)>0)outerMax=x
      }
      for(const p of [e.net[0],e.net.at(-1)]){
        const x=p[axis]
        if(compare(x,innerMin)<0)innerMin=x
        if(compare(x,innerMax)>0)innerMax=x
      }
    }
    output.push([outerMin,innerMin,innerMax,outerMax])
  }
  return output
}
function rangeReport(bounds){
  return bounds.map(([outerMin,innerMin,innerMax,outerMax])=>({
    minimum:[show(outerMin),show(innerMin)],maximum:[show(innerMax),show(outerMax)]
  }))
}
function rangeGap(bounds){
  let gap=ZERO
  for(const [outerMin,innerMin,innerMax,outerMax] of bounds)
    for(const x of [minus(innerMin,outerMin),minus(outerMax,innerMax)])
      if(compare(x,gap)>0)gap=x
  return gap
}
export function encloseCurveExtrema(points,tolerance,maxNodes=1023,maxDepth=16){
  const tol=settings(tolerance,maxNodes,maxDepth),leaves=[{path:'',net:netOf(points)}]
  let visited=1
  for(;;){
    const bounds=rangeSummary(leaves)
    if(compare(rangeGap(bounds),tol)<=0)
      return {status:'complete',visited,paths:leaves.map(x=>x.path),axes:rangeReport(bounds)}
    // Split only a leaf whose control bounds can still improve an extremum
    // beyond the requested enclosure width. Ties follow parameter order.
    let candidate=-1,worst=ZERO
    for(let i=0;i<leaves.length;i++){
      const e=leaves[i]
      if(e.path.length===maxDepth)continue
      let score=ZERO
      for(const p of e.net)for(let j=0;j<2;j++){
        for(const x of [minus(bounds[j][1],p[j]),minus(p[j],bounds[j][2])])
          if(compare(x,score)>0)score=x
      }
      if(compare(score,worst)>0){candidate=i;worst=score}
    }
    if(candidate<0||compare(worst,tol)<=0||visited+2>maxNodes)return {status:'unknown',visited}
    const e=leaves[candidate],{left,right}=casteljau(e.net,HALF)
    leaves.splice(candidate,1,{path:e.path+'0',net:left},{path:e.path+'1',net:right})
    visited+=2
  }
}
export function verifyCurveExtrema(points,tolerance,maxNodes,maxDepth,report){
  const tol=settings(tolerance,maxNodes,maxDepth),power=powerCoefficients(netOf(points))
  if(!report||report.status!=='complete'||!Array.isArray(report.paths)||
     !report.paths.length||report.paths.length>2048||
     report.visited!==2*report.paths.length-1||report.visited>maxNodes)return false
  const leaves=[]
  let previous=ZERO
  for(const path of report.paths){
    if(typeof path!=='string'||path.length>maxDepth||!/^[01]*$/.test(path))return false
    const [a,b]=dyadic(path)
    if(compare(a,previous)!==0)return false
    leaves.push({path,net:restrictedNet(power,a,b)})
    previous=b
  }
  if(compare(previous,ONE)!==0)return false
  const bounds=rangeSummary(leaves)
  return compare(rangeGap(bounds),tol)<=0&&JSON.stringify(rangeReport(bounds))===JSON.stringify(report.axes)
}

export function encodeExtrema(points,tolerance,maxNodes=1023,maxDepth=16){
  const net=showNet(netOf(points)),tol=show(settings(tolerance,maxNodes,maxDepth))
  const report=encloseCurveExtrema(net,tol,maxNodes,maxDepth)
  if(report.status!=='complete')return null
  const text=JSON.stringify({version:1,kind:'extrema',points:net,tolerance:tol,maxNodes,maxDepth,report})
  return text.length<=MAX_ENVELOPE?text:null
}
export function replayExtrema(text){
  if(typeof text!=='string'||text.length>MAX_ENVELOPE)return null
  try{
    const d=JSON.parse(text)
    if(!d||d.version!==1||d.kind!=='extrema')return null
    const points=showNet(netOf(d.points)),tolerance=show(settings(d.tolerance,d.maxNodes,d.maxDepth))
    if(!verifyCurveExtrema(points,tolerance,d.maxNodes,d.maxDepth,d.report))return null
    const report={status:'complete',visited:d.report.visited,paths:d.report.paths,axes:d.report.axes}
    const canonical=JSON.stringify({version:1,kind:'extrema',points,tolerance,maxNodes:d.maxNodes,maxDepth:d.maxDepth,report})
    return canonical===text?report:null
  }catch(e){
    if(e instanceof RangeError||e instanceof TypeError||e instanceof SyntaxError)return null
    throw e
  }
}


// Product of scalar Bernstein polynomials in their combined degree.
// Keeping the Bernstein basis avoids converting a high-degree alternating
// control net into large, mutually cancelling power coefficients.
function bernsteinProduct(a,b){
  const n=a.length-1,m=b.length-1
  return Array.from({length:n+m+1},(_,k)=>{
    let result=ZERO
    for(let i=Math.max(0,k-m);i<=Math.min(n,k);i++){
      const j=k-i,weight=rat(binomial(n,i)*binomial(m,j),binomial(n+m,k))
      result=plus(result,times(weight,times(a[i],b[j])))
    }
    return result
  })
}
function bernsteinDerivative(controls){
  const degree=BigInt(controls.length-1)
  return degree===0n?[ZERO]:controls.slice(0,-1).map((x,i)=>times([degree,1n],minus(controls[i+1],x)))
}
function bernsteinIntegral(controls){
  return times(controls.reduce(plus,ZERO),rat(1n,BigInt(controls.length)))
}
const divide=(a,b)=>rat(a[0]*b[1],a[1]*b[0])

/**
 * Exact signed area and first coordinate moments of a closed sequence of
 * synthetic rational polynomial curves. These are signed winding integrals,
 * not the unsigned area of a rendered fill or a physical geometry claim.
 * The centroid is null when the signed area is zero.
 */
function closedCurveMomentValues(segments){
  if(!Array.isArray(segments)||segments.length<1||segments.length>32)
    throw new RangeError('Expected 1..32 closed curve segments')
  const nets=Array.from(segments,netOf)
  for(let i=0;i<nets.length;i++){
    const end=nets[i].at(-1),start=nets[(i+1)%nets.length][0]
    if([0,1].some(j=>compare(end[j],start[j])!==0))
      throw new RangeError('Closed curve segments must meet exactly')
  }
  let twiceArea=ZERO,twiceX=ZERO,twiceY=ZERO
  for(const net of nets){
    const x=net.map(p=>p[0]),y=net.map(p=>p[1])
    const dx=bernsteinDerivative(x),dy=bernsteinDerivative(y)
    twiceArea=plus(twiceArea,minus(bernsteinIntegral(bernsteinProduct(x,dy)),
                                     bernsteinIntegral(bernsteinProduct(y,dx))))
    twiceX=plus(twiceX,bernsteinIntegral(bernsteinProduct(bernsteinProduct(x,x),dy)))
    twiceY=minus(twiceY,bernsteinIntegral(bernsteinProduct(bernsteinProduct(y,y),dx)))
  }
  const area=times(HALF,twiceArea),mx=times(HALF,twiceX),my=times(HALF,twiceY)
  return [area,mx,my]
}
function momentReport([area,mx,my]){
  return {signedArea:show(area),signedFirstMoments:[show(mx),show(my)],
          centroid:compare(area,ZERO)===0?null:[show(divide(mx,area)),show(divide(my,area))]}
}
export function closedCurveMoments(segments){
  return momentReport(closedCurveMomentValues(segments))
}

/** Add signed winding moments over separately closed synthetic contours.
 * No simple-polygon or winding-rule fill-area assertion is made.
 */
export function compoundCurveMoments(contours){
  if(!Array.isArray(contours)||contours.length<1||contours.length>16)
    throw new RangeError('Expected 1..16 closed contours')
  let result=[ZERO,ZERO,ZERO],segments=0
  for(const contour of Array.from(contours)){
    if(!Array.isArray(contour)||(segments+=contour.length)>64)
      throw new RangeError('Too many compound curve segments')
    const moments=closedCurveMomentValues(contour)
    result=result.map((x,i)=>plus(x,moments[i]))
  }
  return momentReport(result)
}

/** Moment transform for x'=a*x+b*y+tx, y'=c*x+d*y+ty.
 * The determinant is signed, so reflections reverse winding and a singular
 * transform has zero signed mass and no centroid. No transformed control
 * net or renderer is constructed by this function.
 */
export function affineCurveMoments(segments,transform){
  if(!Array.isArray(transform)||transform.length!==6)
    throw new RangeError('Expected six rational affine coefficients')
  const [a,b,c,d,tx,ty]=Array.from(transform,parse)
  const [area,mx,my]=closedCurveMomentValues(segments)
  const determinant=minus(times(a,d),times(b,c))
  const newX=plus(plus(times(a,mx),times(b,my)),times(tx,area))
  const newY=plus(plus(times(c,mx),times(d,my)),times(ty,area))
  return momentReport([times(determinant,area),times(determinant,newX),times(determinant,newY)])
}
