import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {curveSourcePackage} from '../tools/package-curve-math.js'
const read=(b,a,z)=>b.subarray(a,z).toString('ascii').split('\0')[0]
test('standalone curve archive reproducible with independent tar and manifest verification',()=>{
  const a=curveSourcePackage(),b=curveSourcePackage()
  assert.deepEqual(a,b)
  const tar=gunzipSync(a)
  const files={}
  let offset=0
  while(tar[offset]!==0){
    const h=tar.subarray(offset,offset+512),name=read(h,0,100)
    const size=parseInt(read(h,124,136),8)
    assert.equal(parseInt(read(h,136,148),8),0)
    assert.equal(parseInt(read(h,108,116),8),0)
    assert.equal(parseInt(read(h,116,124),8),0)
    const checksum=Buffer.from(h);checksum.fill(32,148,156)
    assert.equal(parseInt(read(h,148,156),8),checksum.reduce((z,x)=>z+x,0))
    assert(name.startsWith('package/'))
    assert.equal(parseInt(read(h,100,108),8),name.endsWith('curve-cli.js')?0o755:0o644)
    assert(!(name.slice(8) in files))
    files[name.slice(8)]=tar.subarray(offset+512,offset+512+size)
    offset+=512+Math.ceil(size/512)*512
  }
  assert.deepEqual(Object.keys(files),Object.keys(files).sort())
  const manifest=JSON.parse(files['source-manifest.json']);delete files['source-manifest.json']
  const expected=Object.fromEntries(Object.entries(files).map(([p,b])=>[p,createHash('sha256').update(b).digest('hex')]))
  assert.deepEqual(manifest,expected)
  assert.deepEqual(Object.keys(files).sort(),['LICENSE','README.md','package.json','src/math/curve-cli.js','src/math/curve.js','test/curve-math.test.js'])
})
