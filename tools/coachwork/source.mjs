// Offline importer. Only the three pinned public-domain GLBs are ever read.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { Box3, BufferAttribute, MeshBasicMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export const sources={
  sedan:['family-sedan','0f5f333d67d76db1d4d39d3e19a21313206a32b81573691d378fb5698cfb7671'],
  suv:['suv','f18997c19ba8220f0870456eda66c788b48db29b221113ee75fc57dc56771e41'],
  compact:['hatchback','cda4c23764d292b6feb2e33e386da1cfdff3e2dee831eebb071d7b5c9f1f4009']
}
const cache=resolve('artifacts/coachwork')
mkdirSync(cache,{recursive:true})
const libs=resolve('node_modules/three/examples/jsm/libs/basis')
copyFileSync(libs+'/basis_transcoder.js',cache+'/transcoder.cjs')
const basis=await createRequire(import.meta.url)(cache+'/transcoder.cjs')({
  wasmBinary:readFileSync(libs+'/basis_transcoder.wasm')
})
basis.initializeBasis()
function occlusion(glb) {
  const length=glb.readUInt32LE(12)
  const json=JSON.parse(glb.toString('utf8',20,20+length))
  const image=json.images.find(x=>x.name==='body_ao')
  const view=json.bufferViews[image.bufferView], offset=28+length+view.byteOffset
  const file=new basis.KTX2File(new Uint8Array(glb.buffer,glb.byteOffset+offset,view.byteLength))
  const width=file.getWidth(), height=file.getHeight(), pixels=new Uint8Array(width*height*4)
  try{
    if(!file.startTranscoding() || !file.transcodeImage(pixels,0,0,0,13,0,-1,-1))throw Error('Cannot read occlusion')
  } finally {file.close();file.delete()}
  // Bake ambient visibility onto the original surface before throwing away UV islands.
  return (u,v)=>{
    const x=Math.max(0,Math.min(width-1,Math.floor(u*width)))
    const y=Math.max(0,Math.min(height-1,Math.floor(v*height)))
    return pixels[(y*width+x)*4]/255
  }
}

export async function readModel(model) {
  const [slug,checksum]=sources[model], path=cache+'/'+model+'.glb'
  const glb=existsSync(path)?readFileSync(path):Buffer.from(await (await fetch('https://tevy.dev/models/'+slug+'/v1/lod0.glb')).arrayBuffer())
  if(createHash('sha256').update(glb).digest('hex')!==checksum)throw Error('Unexpected GLB for '+slug)
  if(!existsSync(path))writeFileSync(path,glb)
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(parser=>({
    name:'coachwork-offline-import',
    async loadMaterial(index){
      const mat=new MeshBasicMaterial()
      mat.name=parser.json.materials[index].name
      return mat
    }
  }))
  const {scene,parser}=await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'')
  scene.updateMatrixWorld(true)
  const parts=[]
  scene.traverse(obj=>{
    if(!obj.isMesh)return
    let node=obj, axle
    while(node) {
      if(/^wheel_[FR][LR]$/.test(node.name))axle=node.getWorldPosition(new Vector3())
      node=node.parent
    }
    const geometry=obj.geometry.clone()
    for (const key of ['position','normal']) {
      const a=geometry.getAttribute(key)
      const array=new Float32Array(a.count*3)
      const point=new Vector3()
      for(let i=0;i<a.count;i++) point.fromBufferAttribute(a,i).toArray(array,3*i)
      geometry.setAttribute(key,new BufferAttribute(array,3))
    }
    geometry.applyMatrix4(obj.matrixWorld)
    const name=parser.json.nodes[parser.associations.get(obj).nodes??parser.associations.get(obj.parent)?.nodes]?.name??obj.name
    parts.push({name,axle,mat:obj.material.name,geometry})
  })
  if(process.env.DETAILS){
    const v=p=>p.toArray().map(n=>n.toFixed(3)).join(' ')
    for(const {name,mat,geometry:g} of parts){
      const b=new Box3().setFromBufferAttribute(g.attributes.position)
      console.log(model,name,mat,g.index.count/3,v(b.min),v(b.max))
    }
  }
  return {parts,occlusion:occlusion(glb)}
}
