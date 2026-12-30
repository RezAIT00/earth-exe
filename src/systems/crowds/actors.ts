import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DynamicDrawUsage, Group, HalfFloatType,
  InstancedBufferAttribute, InstancedMesh, LinearFilter, MeshDepthMaterial, MeshStandardMaterial,
  RGBAFormat, RGBADepthPacking, SRGBColorSpace, Texture, type Matrix4,
} from 'three'
import { readWalker } from './parts'
import { clamp, lerp } from '../../core/math'

// Compact, local CC0 derivatives. See docs/credits-crowds.txt and tools/crowds/pack.mjs.
export const cast = ['man-in-t-shirt', 'woman-in-sweater', 'business-woman', 'hiker']
export const outfits = [
  [0x9eacb8,0x314255,0x486d64,0x814538,0x282d36,0xb6bbb4,0x927e75,0x5c6582],
  [0xbf8036,0x973948,0x416681,0x967e73,0x60625c,0xc4b7a4,0x334d47,0x745677],
  [0x303440,0x414449,0x2a3546,0x4f4143,0x453544,0x66645c,0x344142,0x333035],
  [0x9d443d,0x505c45,0x2e485b,0x273138,0x94634b,0x547176,0x76423e,0x34425e],
].map(row=>row.map(hex=>new Color(hex)))
const shades = [.93, .53, 1.05, .28, .68, .88, .43, 1]
export const heights = [1.78, 1.65, 1.7, 1.80]
export const complexion = (style: number) => (style*7+(style>>5))&7

export function unpack(data: Uint8Array) {
  const buf = data.buffer, offset = data.byteOffset
  const [n, count] = new Uint32Array(buf,offset,2)
  if (count > 65535 || n % 3 || n * 2 + count * 21 + 8 !== data.length) throw Error('Invalid pedestrian geometry')
  const start = offset + 8 + n * 2
  const g = new BufferGeometry()
  const raw = new Int16Array(buf,start,count*3)
  const vertices = new Float32Array(raw.length)
  for (let i = 0; i < raw.length; i++) vertices[i] = raw[i] / 16384
  g.setIndex(new BufferAttribute(new Uint16Array(buf,offset+8,n),1))
  g.setAttribute('position',new BufferAttribute(vertices,3))
  g.setAttribute('uv',new BufferAttribute(new Uint16Array(buf,start+6*count,count*2),2,true))
  g.setAttribute('normal',new BufferAttribute(new Int8Array(buf,start+10*count,count*3),3,true))
  g.setAttribute('jointId',new BufferAttribute(new Uint8Array(buf,start+13*count,count*4),4))
  g.setAttribute('jointWeight',new BufferAttribute(new Uint8Array(buf,start+17*count,count*4),4,true))
  return g
}

// Pose rows 0..1 are opposing weight shifts, 2 is cover, 3..35 and 36..68
// are complete walk and run loops. Hardware filtering interpolates between
// frames in a clip, leaving the second read for smooth transitions.
export function action(out: Float32Array, i: number, phase: number, speed: number, bend: number, clock: number) {
  const walk = 3 + ((phase + 1.239) % 1) * 32
  const run = 36 + ((phase + 1.218) % 1) * 32
  const blend = clamp((speed - 1.65) / 1.58, 0, 1)
  const shift = .5 + .5 * Math.sin(clock * .91)
  if (bend > .015) {
    out[i] = speed > .75 ? walk : shift
    out[i+1] = 2
    out[i+2] = bend
  } else if (speed < .94) {
    out[i] = shift; out[i+1] = walk; out[i+2] = speed / .94
  } else {
    out[i] = blend === 1 ? run : walk
    out[i+1] = run
    out[i+2] = blend === 1 ? 0 : blend
  }
  out[i+3] = Math.sin(clock*.87) * (.068 + .085 * blend) * (1-bend)
}

const vertex = `
attribute vec4 jointId, jointWeight, passage, outfit;
uniform highp sampler2D cycleMap;
uniform vec2 costume;
varying vec4 vOutfit;
varying vec4 vTailor;
mat3x4 sampleJoint(float joint, float row) {
  vec2 p = vec2((joint*3.+.5)/72., (row+.5)/69.);
  return mat3x4(textureLod(cycleMap,p,0.),
                textureLod(cycleMap,p+vec2(1./72.,0.),0.),
                textureLod(cycleMap,p+vec2(2./72.,0.),0.));
}
mat3x4 transformJoint(float joint) {
  mat3x4 a = sampleJoint(joint,passage.x);
  if (passage.z > .001) a += (sampleJoint(joint,passage.y) - a) * passage.z;
  return a;
}
`
const skin = `
  mat3x4 human = transformJoint(jointId.x) * jointWeight.x;
  if (jointWeight.y > 0.) human += transformJoint(jointId.y) * jointWeight.y;
  if (jointWeight.z > 0.) human += transformJoint(jointId.z) * jointWeight.z;
  if (jointWeight.w > 0.) human += transformJoint(jointId.w) * jointWeight.w;
  float nod = passage.w * smoothstep(.812,.906,position.y / costume.x);
  mat2 glance = mat2(cos(nod),sin(nod),-sin(nod),cos(nod));
  vTailor = vec4(abs(position.x),position.y/costume.x,costume.y,position.z);
  vOutfit = outfit;
`
// Preserve woven details, printed seams and colour gradients from the original
// textures. Each atlas has its own garment boundary, including the hiker's pack.
const textile = `
  vec3 c = diffuseColor.rgb;
  float y = vTailor.y, x = vTailor.x, model = vTailor.z;
  float l = dot(c, vec3(.24,.65,.11));
  float warm = smoothstep(.008,.055,c.r-c.b);
  float variation = fract(dot(vOutfit,vec4(11.2,24.3,32.3,5.7)));
  float dye = 0., exposure = .12;
  if (model < .5) {
    dye = (1.-warm)*smoothstep(.474,.512,y)*(1.-smoothstep(.835,.862,y));
  } else if (model < 1.5) {
    dye = (1.-smoothstep(.054,.135,c.b/max(c.r,.008)))*smoothstep(.03,.09,c.g);
    dye *= 1.-smoothstep(.784,.806,y);
    exposure = .39;
  } else if (model < 2.5) {
    dye = (1.-smoothstep(.056,.24,l))*(1.-smoothstep(.8,.849,y));
    exposure = .037;
  } else {
    float coat = smoothstep(.431,.472,y)*(1.-smoothstep(.875,.89,y));
    dye = coat*(1.-smoothstep(.094,.201,c.g/max(c.r,.005)));
    float face = smoothstep(.837,.857,y)*(1.-smoothstep(.916,.943,y))*(1.-smoothstep(.067,.11,x));
    float hands = smoothstep(.22,.31,x)*(1.-smoothstep(.494,.55,y));
    c = mix(c,vec3(l*1.26,l*.94,l*.78),max(face,hands)*.59);
    float hair = smoothstep(.924,.963,y+.36*max(0.,-vTailor.w));
    c = mix(c,vec3(l*.64,l*.45,l*.32),hair*(.94-.66*variation));
    exposure = .139;
  }
  // Keep seam, wash and wear detail when shifting denim to grey or tan.
  float pants = smoothstep(.052,.106,y)*(1.-smoothstep(.424,.48,y))*(1.-smoothstep(.21,.28,x));
  vec3 wash = mix(vec3(.53,.57,.61),vec3(1.48,1.24,.98),variation);
  c = mix(c,l*wash,pants*(1.-smoothstep(.54,.97,variation)));
  float skinMask = (1.-dye)*smoothstep(.362,.46,y)*max(smoothstep(.8,.85,y),smoothstep(.26,.33,x));
  skinMask *= smoothstep(.005,.034,l);
  c *= mix(vec3(1.),vec3(vOutfit.a, pow(vOutfit.a,1.06),pow(vOutfit.a,1.09)),skinMask);
  diffuseColor.rgb = mix(c,vOutfit.rgb * min(2.75,l/exposure), dye);
`
export function skinMaterial(material: MeshStandardMaterial | MeshDepthMaterial, cycle: DataTexture, model: number) {
  material.onBeforeCompile = shader => {
    shader.uniforms.cycleMap = {value:cycle}
    shader.uniforms.costume = {value:[heights[model],model]}
    shader.vertexShader = vertex + shader.vertexShader
      .replace('void main() {','void main() {'+skin)
      .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        objectNormal.xz = glance * objectNormal.xz;
        objectNormal = normalize(vec4(objectNormal,0.) * human);`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        transformed.xz = glance * transformed.xz;
        transformed = vec4(transformed,1.) * human;`)
    if (material instanceof MeshStandardMaterial) {
      shader.fragmentShader = 'varying vec4 vOutfit; varying vec4 vTailor;\n' + shader.fragmentShader
        .replace('#include <map_fragment>','#include <map_fragment>\n'+textile)
    }
  }
  material.customProgramCacheKey = ()=>'crowds/tailored-v1'
}

async function imageTexture(data: Uint8Array, low: boolean, color: boolean) {
  const blob = new Blob([data as Uint8Array<ArrayBuffer>], {type:'image/webp'})
  const bitmap = await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none',
    ...(low ? {resizeWidth:576,resizeHeight:576,resizeQuality:'high' as const}: {})})
  const tex = new Texture(bitmap)
  if (color) tex.colorSpace = SRGBColorSpace
  tex.flipY = false
  tex.anisotropy = low ? 1 : 2
  tex.needsUpdate = true
  tex.addEventListener('dispose',()=>bitmap.close())
  return tex
}

function batch(g: BufferGeometry, capacity: number, mat: MeshStandardMaterial, depth: MeshDepthMaterial, name: string, castShadow: boolean) {
  const mesh = new InstancedMesh(g,mat,capacity)
  const passage = new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  const outfit = new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  g.setAttribute('passage',passage); g.setAttribute('outfit',outfit)
  mesh.name = name
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.raycast = () => {}
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.castShadow = castShadow
  mesh.customDepthMaterial = depth
  const buffers = [mesh.instanceMatrix,passage,outfit]
  function flush() {
    if (!mesh.count) return
    for (const a of buffers) {
      a.clearUpdateRanges()
      a.addUpdateRange(0,mesh.count*a.itemSize)
      a.needsUpdate = true
    }
  }
  return {mesh,passage,outfit,flush,capacity}
}

type Batch = ReturnType<typeof batch>
type Actor = { near?: Batch; street: Batch; soles: Float32Array; dispose():void }

function sampleSoles(out: Float32Array, soles: Float32Array, state: Float32Array, at: number) {
  const a = state[at], b = state[at+1], t = state[at+2]
  const i = Math.min(67, Math.floor(a)), j = Math.min(67, Math.floor(b))
  for (let k = 0; k < 6; k++) {
    const x = i*6+k, y = j*6+k
    out[k] = lerp(lerp(soles[x],soles[x+6],a-i),lerp(soles[y],soles[y+6],b-j),t)
  }
}

async function loadActor(model: number, low: boolean, signal: AbortSignal, stream?:import('../../core/detail').DetailStream): Promise<Actor> {
  const name = cast[model]
  const data = await readWalker(name,low,signal,stream)
  signal.throwIfAborted()
  const color = await imageTexture(data.color,low,true)
  let normal: Texture | null = null
  try {
    if (data.normal && !signal.aborted) normal = await imageTexture(data.normal,false,false)
    signal.throwIfAborted()
    const cycle = new DataTexture(new Uint16Array(data.poses.buffer,data.poses.byteOffset,69*288),72,69,RGBAFormat,HalfFloatType)
    cycle.minFilter = cycle.magFilter = LinearFilter
    cycle.needsUpdate = true
    const cloth = new MeshStandardMaterial({map:color,normalMap:normal,roughness:.79})
    cloth.normalScale.setScalar(.58)
    const depth = new MeshDepthMaterial({depthPacking:RGBADepthPacking})
    skinMaterial(cloth,cycle,model); skinMaterial(depth,cycle,model)
    const street = batch(unpack(data.mid),low?18:40,cloth,depth,'Walkers / '+name,!low)
    const near = !data.near?undefined:batch(unpack(data.near),9,cloth,depth,'Passers-by / '+name,true)
    const soles = new Float32Array(data.soles.buffer,data.soles.byteOffset,69*6)
    return {near,street,soles,dispose(){
      for (const b of [street,near]) if (b) {
        b.mesh.removeFromParent()
        b.mesh.geometry.dispose()
        b.mesh.dispose()
      }
      cycle.dispose(); color.dispose(); normal?.dispose(); cloth.dispose(); depth.dispose()
    }}
  } catch(error) {
    color.dispose(); normal?.dispose()
    throw error
  }
}

export function pedestrians(group: Group, low: boolean, stream?:import('../../core/detail').DetailStream) {
  const actors: Actor[] = []
  const batches: Batch[] = []
  const loading = new AbortController()
  if (typeof document !== 'undefined' && typeof createImageBitmap !== 'undefined') {
    for(let i=0;i<cast.length;i++) loadActor(i,low,loading.signal,stream).then(actor=>{
      if (loading.signal.aborted) {actor.dispose();return}
      actors[i] = actor
      for (const b of [actor.street,actor.near]) if (b) {
        batches.push(b)
        group.add(b.mesh)
      }
    }).catch(e=>{if(!loading.signal.aborted) console.warn('Crowd asset unavailable',e)})
  }
  let total = 0, detailed = 0
  return {
    begin() {
      total = detailed = 0
      for (const b of batches) b.mesh.count = 0
    },
    add(matrix: Matrix4, style: number, close: boolean, phase: number, speed: number, bend: number, time: number,
        contacts?: Float32Array) {
      const id = style%4, actor = actors[id]
      if (!actor || total >= (low?42:100)) return false
      const b = close && actor.near && detailed<12 && actor.near.mesh.count < actor.near.capacity ? actor.near : actor.street
      if (b.mesh.count >= b.capacity) return false
      if (b === actor.near) detailed++
      total++
      const slot = b.mesh.count++, tint = outfits[id][(style>>2)&7]
      b.mesh.setMatrixAt(slot,matrix)
      const state = b.passage.array as Float32Array
      action(state,slot*4,phase,speed,bend,time+style*2.41)
      if (contacts) sampleSoles(contacts,actor.soles,state,slot*4)
      b.outfit.setXYZW(slot,tint.r,tint.g,tint.b,shades[complexion(style)])
      return true
    },
    flush(){for (const b of batches) b.flush()},
    dispose(){
      loading.abort()
      for (const actor of actors) actor?.dispose()
      actors.length = batches.length = 0
    }
  }
}
