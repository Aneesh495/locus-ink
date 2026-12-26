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
