import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

const ROOT=fileURLToPath(new URL('../',import.meta.url))
const hash=b=>createHash('sha256').update(b).digest('hex')
function header(name,data,mode){
  const b=Buffer.alloc(512)
  const str=(offset,width,s)=>{if(Buffer.byteLength(s)>width)throw new RangeError('tar field too long');b.write(s,offset,width,'ascii')}
  const oct=(offset,width,n)=>str(offset,width,n.toString(8).padStart(width-1,'0')+'\0')
  str(0,100,'package/'+name);oct(100,8,mode);oct(108,8,0);oct(116,8,0)
  oct(124,12,data.length);oct(136,12,0)
  b.fill(32,148,156);str(156,1,'0');str(257,6,'ustar\0');str(263,2,'00')
  const checksum=b.reduce((z,x)=>z+x,0)
  str(148,8,checksum.toString(8).padStart(6,'0')+'\0 ')
  return b
}
function crc32(data){
  let crc=0xffffffff
  for(const byte of data){
    crc^=byte
    for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  return (crc^0xffffffff)>>>0
}
function storedGzip(data){
  const chunks=[Buffer.from([31,139,8,0,0,0,0,0,0,255])]
  for(let offset=0;offset<Math.max(1,data.length);offset+=65535){
    const payload=data.subarray(offset,offset+65535),h=Buffer.alloc(5)
    h[0]=Number(offset+payload.length===data.length)
    h.writeUInt16LE(payload.length,1);h.writeUInt16LE(65535-payload.length,3)
    chunks.push(h,payload)
  }
  const end=Buffer.alloc(8);end.writeUInt32LE(crc32(data),0);end.writeUInt32LE(data.length>>>0,4)
  return Buffer.concat([...chunks,end])
}
export function curveSourcePackage(){
  const files=new Map([
    ['LICENSE','LICENSE'],['README.md','docs/curve-mathematics.md'],
    ['src/math/curve.js','src/math/curve.js'],['src/math/curve-cli.js','src/math/curve-cli.js'],
    ['test/curve-math.test.js','test/curve-math.test.js']
  ].map(([dest,src])=>[dest,readFileSync(resolve(ROOT,src))]))
  files.set('package.json',Buffer.from(JSON.stringify({
    name:'locus-curve-mathematics',version:'0.1.0',type:'module',license:'MIT',
    description:'Standalone finite synthetic rational polynomial curve mathematics',
    engines:{node:'>=24 <25'},bin:{'locus-curve-math':'src/math/curve-cli.js'},
    scripts:{test:'node --test'},exports:'./src/math/curve.js'
  },null,2)+'\n'))
  const manifest=Object.fromEntries([...files].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([p,b])=>[p,hash(b)]))
  files.set('source-manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'))
  const chunks=[]
  for(const [name,data] of [...files].sort(([a],[b])=>a<b?-1:a>b?1:0)){
    chunks.push(header(name,data,name.endsWith('curve-cli.js')?0o755:0o644), data, Buffer.alloc((512-data.length%512)%512))
  }
  chunks.push(Buffer.alloc(1024))
  return storedGzip(Buffer.concat(chunks))
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.length!==3)throw new RangeError('Give one output archive path')
  const bytes=curveSourcePackage()
  writeFileSync(process.argv[2],bytes)
  process.stdout.write(hash(bytes)+'\n')
}
