// Meshopt removes subpixel branches and preserves the normal and UV seams
// needed to shade individual leaves at walking distance.
import {MeshoptSimplifier as simplifier} from 'meshoptimizer/simplifier'
import fs from 'node:fs'
await simplifier.ready
const dir='artifacts/forest/bundle/'
const manifest=JSON.parse(fs.readFileSync(dir+'manifest.json'))
// A stripped tree needs a readable silhouette even across the park. Use
// the registered limb geometry, with the same root as its detailed scan.
for(const m of manifest.filter(p=>/^(wood|branch)\d_1$/.test(p.name))){
 manifest.push({...m,source:m.name,name:m.name.slice(0,-1)+'2',target:m.name.startsWith('wood')?224:304})
}
const chunks=[],ranges=[]
const append=(...parts)=>chunks.push(...parts.map(p=>Buffer.from(p.buffer,p.byteOffset,p.byteLength)))
for(const {tile,name,target,source=name} of manifest){
 const idxFile=fs.readFileSync(dir+source+'.i')
 const vertices=fs.readFileSync(dir+source+'.v')
 const v=new Float32Array(vertices.buffer,vertices.byteOffset,vertices.byteLength/4)
 const i=new Uint32Array(idxFile.buffer,idxFile.byteOffset,idxFile.byteLength/4)
 const woody=name.startsWith('branch')||name.endsWith('_2')
 const [idx,error]=i.length>3*target?simplifier.simplifyWithAttributes(i,v,8,v,8,
    [0,0,0,0.028,0.028,0.028,woody?0:0.23,woody?0:0.23],null,target*3,.38,['Prune','Permissive']):[i,0]
 const [remap,n]=simplifier.compactMesh(idx)
 const xyz=new Int16Array(n*3),norm=new Int8Array(n*4),uv=new Uint16Array(n*2)
 if(n>65535)throw Error('split '+name)
 let scale=0
 for(let j=0;j<v.length;j+=8)scale=Math.max(scale,Math.abs(v[j]),Math.abs(v[j+1]),Math.abs(v[j+2]))
 for(let j=0;j<remap.length;j++){
   const k=remap[j]
   if(k===0xffffffff)continue
   const p=8*j
   for(let a=0;a<3;a++){
     xyz[k*3+a]=Math.round(v[p+a]*32767/scale)
     norm[k*4+a]=Math.round(v[p+a+3]*127)
   }
   uv[k*2]=Math.round(Math.max(0,Math.min(1,v[p+6]))*65535)
   uv[k*2+1]=Math.round(Math.max(0,Math.min(1,v[p+7]))*65535)
 }
 console.log(name,n,idx.length/3,Math.round(100*error)/100)
 ranges.push({name,tile,n,scale,index:idx.length})
 append(xyz,norm,uv,Uint16Array.from(idx))
}
const index=Buffer.from(JSON.stringify(ranges))
const header=Buffer.alloc(4)
header.writeUInt32LE(index.length)
const output=Buffer.concat([header,index,Buffer.alloc(index.length%2),...chunks])
fs.writeFileSync('public/wood/specimens.bin',output)
console.log('Byte count',output.length)
