import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { strict as assert } from 'node:assert'

export const names = ['man-in-t-shirt', 'woman-in-sweater', 'business-woman', 'hiker']
export async function readModel(slug) {
  const folder = 'artifacts/crowds/ref/'
  const file = folder + slug + '-rigged.glb'
  if (!existsSync(file)) {
    mkdirSync(folder, {recursive:true})
    const url = 'https://grab3d.com/dl/'+slug+'-rigged/'+slug+'-rigged.glb'
    const r = await fetch(url)
    if (!r.ok) throw Error(url+' '+r.status)
    writeFileSync(file, new Uint8Array(await r.arrayBuffer()))
  }
  const glb = readFileSync(file)
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  const size = glb.readUInt32LE(12)
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + size))
  const {nodes, bufferViews, accessors} = doc
  const armature = nodes.find(n=>n.name==='Armature')
  assert.equal(armature.extras.license, 'CC0-1.0')
  const blob = glb.subarray(28 + size)
  function view(i) {
    const v = bufferViews[i], start = v.byteOffset || 0
    return blob.subarray(start, start + v.byteLength)
  }
  function data(i) {
    const a=accessors[i], arity = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type]
    const v = bufferViews[a.bufferView], bytes = view(a.bufferView)
    const Data = {5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
    const input = new Data(bytes.buffer, bytes.byteOffset, bytes.byteLength / Data.BYTES_PER_ELEMENT)
    const result = new Data(a.count * arity)
    const inc = (v.byteStride || arity * Data.BYTES_PER_ELEMENT)/Data.BYTES_PER_ELEMENT
    const offset = (a.byteOffset || 0)/Data.BYTES_PER_ELEMENT
    for (let row=0; row<a.count; row++) for (let col=0; col<arity; col++) {
      result[row * arity + col] = input[offset + row * inc + col]
    }
    return result
  }
  const p = doc.meshes[0].primitives[0], geom = { index:data(p.indices) }
  for(const [k, v] of Object.entries(p.attributes)) geom[k] = data(v)
  const mat = doc.materials[p.material]
  const image = index=>view(doc.images[doc.textures[index].source].bufferView)
  const base = image(mat.pbrMetallicRoughness.baseColorTexture.index)
  const normal = image(mat.normalTexture.index)
  const skin=doc.skins[0], inv=data(skin.inverseBindMatrices)
  const bones = skin.joints.map((id,k)=>({id, name:nodes[id].name, inverse:new Matrix4().fromArray(inv, k*16)}))
  const clips = {}
  for(const a of doc.animations) {
    const channels = a.channels.map(c=>{
      const s=a.samplers[c.sampler]
      return { id:c.target.node, field:c.target.path, keys:data(s.input), values:data(s.output) }
    })
    clips[a.name]=channels
  }
  function transforms(name, t) {
    const pose = nodes.map(n=>({
      translation:new Vector3().fromArray(n.translation||[0,0,0]),
      rotation:new Quaternion().fromArray(n.rotation||[0,0,0,1]),
      scale:new Vector3().fromArray(n.scale||[1,1,1]),
    }))
    if(name) for(const {id,field,keys,values} of clips[name]) {
      const cur = t * keys.at(-1)
      let k=0
      while(k<keys.length-2 && keys[k+1]<cur) k++
      const f=(cur-keys[k]) / (keys[k+1]-keys[k])
      const value=pose[id][field]
      if(field==='rotation') value.fromArray(values,4*k).slerp(new Quaternion().fromArray(values,4*(k+1)),f)
      else value.fromArray(values,3*k).lerp(new Vector3().fromArray(values,3*(k+1)),f)
    }
    const world=[]
    function traverse(id,parent) {
      const {translation,rotation,scale}=pose[id]
      world[id]=new Matrix4().compose(translation,rotation,scale).premultiply(parent)
      for(const child of nodes[id].children||[]) traverse(child,world[id])
    }
    traverse(nodes.indexOf(armature),new Matrix4())
    const frames = bones.map(b=>world[b.id].clone().multiply(b.inverse))
    const points = Object.fromEntries(bones.map(b=>[b.name,new Vector3().setFromMatrixPosition(world[b.id])]))
    return {frames,points}
  }
  return {geom,bones,transforms,base,normal}
}
