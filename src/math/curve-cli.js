#!/usr/bin/env node
import {readFileSync} from 'node:fs'
import {evaluateCurve,splitCurve,derivativeControls,curveHull,curveChordBound,
  approximateCurve,encodeApproximation,replayApproximation} from './curve.js'

function main(){
  const [operation,...rest]=process.argv.slice(2)
  if(rest.length||!['evaluate','split','derivative','hull','bound','approximate','certificate','replay'].includes(operation))
    throw new RangeError('Expected one finite curve command')
  const input=readFileSync(0,'utf8')
  if(input.length>16*1024*1024)throw new RangeError('Mathematical input too large')
  if(operation==='replay'){
    const r=replayApproximation(input)
    if(!r)throw new RangeError('Certificate did not verify')
    process.stdout.write(JSON.stringify(r)+'\n');return
  }
  const d=JSON.parse(input)
  const fields=['points']
  if(operation==='evaluate'||operation==='split')fields.push('t')
  if(operation==='approximate'||operation==='certificate')fields.push('tolerance','maxNodes','maxDepth')
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).length!==fields.length||
     fields.some(k=>!Object.hasOwn(d,k)))throw new RangeError('Unexpected mathematical document fields')
  let result
  switch(operation){
    case 'evaluate':result=evaluateCurve(d.points,d.t);break
    case 'split':result=splitCurve(d.points,d.t);break
    case 'derivative':result=derivativeControls(d.points);break
    case 'hull':result=curveHull(d.points);break
    case 'bound':result=curveChordBound(d.points);break
    case 'approximate':result=approximateCurve(d.points,d.tolerance,d.maxNodes,d.maxDepth);break
    case 'certificate':{
      const text=encodeApproximation(d.points,d.tolerance,d.maxNodes,d.maxDepth)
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
