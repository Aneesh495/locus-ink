#!/usr/bin/env node
import {readFileSync} from 'node:fs'
import {evaluateCurve,splitCurve,derivativeControls,curveHull,curveChordBound,
  approximateCurve,encodeApproximation,replayApproximation,encloseCurveExtrema,encodeExtrema,replayExtrema,
  closedCurveMoments,compoundCurveMoments,affineCurveMoments} from './curve.js'

function main(){
  const [operation,...rest]=process.argv.slice(2)
  if(rest.length||!['evaluate','split','derivative','hull','bound','approximate','certificate','replay','extrema','extrema-certificate','extrema-replay','moments','compound-moments','affine-moments'].includes(operation))
    throw new RangeError('Expected one finite curve command')
  const input=readFileSync(0,'utf8')
  if(input.length>16*1024*1024)throw new RangeError('Mathematical input too large')
  if(operation==='replay'||operation==='extrema-replay'){
    const r=operation==='replay'?replayApproximation(input):replayExtrema(input)
    if(!r)throw new RangeError('Certificate did not verify')
    process.stdout.write(JSON.stringify(r)+'\n');return
  }
  const d=JSON.parse(input)
  const fields=operation==='compound-moments'?['contours']:
    operation==='moments'?['segments']:
    operation==='affine-moments'?['segments','transform']:['points']
  if(operation==='evaluate'||operation==='split')fields.push('t')
  if(['approximate','certificate','extrema','extrema-certificate'].includes(operation))fields.push('tolerance','maxNodes','maxDepth')
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).length!==fields.length||
     fields.some(k=>!Object.hasOwn(d,k)))throw new RangeError('Unexpected mathematical document fields')
  let result
  switch(operation){
    case 'evaluate':result=evaluateCurve(d.points,d.t);break
    case 'split':result=splitCurve(d.points,d.t);break
    case 'derivative':result=derivativeControls(d.points);break
    case 'hull':result=curveHull(d.points);break
    case 'bound':result=curveChordBound(d.points);break
    case 'moments':result=closedCurveMoments(d.segments);break
    case 'compound-moments':result=compoundCurveMoments(d.contours);break
    case 'affine-moments':result=affineCurveMoments(d.segments,d.transform);break
    case 'approximate':result=approximateCurve(d.points,d.tolerance,d.maxNodes,d.maxDepth);break
    case 'extrema':result=encloseCurveExtrema(d.points,d.tolerance,d.maxNodes,d.maxDepth);break
    case 'certificate':
    case 'extrema-certificate':{
      const generate=operation==='certificate'?encodeApproximation:encodeExtrema
      const text=generate(d.points,d.tolerance,d.maxNodes,d.maxDepth)
      if(text===null){process.stdout.write(JSON.stringify({status:'unknown'})+'\n');return}
      process.stdout.write(text);return
    }
  }
  process.stdout.write(JSON.stringify(result)+'\n')
}
try{main()}catch(e){
  if(!(e instanceof RangeError||e instanceof TypeError||e instanceof SyntaxError))throw e
  process.stderr.write('Mathematical input: '+e.message+'\n')
  process.exitCode=2
}
