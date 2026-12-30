import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group,
  Mesh, MeshLambertMaterial, PlaneGeometry, ShaderMaterial, SRGBColorSpace,
  Texture, TextureLoader
} from 'three'
import { woodland } from './crowns'
import { sprigs } from './sprays'
import type { Context, System } from '../../core/types'

export interface Coast {
  view:DataView
  triangles:number
  trees:number
}

export async function fetchCoast(id:string,signal:AbortSignal):Promise<Coast|undefined>{
  if(signal.aborted || !['nyc','evanston','sf','chicago'].includes(id))return
  try{
    const base=(import.meta.env?.BASE_URL??'/')+'outskirts/'
    const response=await fetch(base+id+'.coast',{signal})
    if(!response.ok || signal.aborted)return
    const raw=new Uint8Array(await response.arrayBuffer())
    if(signal.aborted || raw.length<12 || raw.length>850000)return
    const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength)
    if(view.getUint32(0)!==0x4f534331)return // OSC1
    const triangles=view.getUint32(4,true),trees=view.getUint32(8,true)
    if(triangles>16000 || trees>32000 || 12+27*triangles+trees*8!==raw.byteLength)return
    return {view,triangles,trees}
  }catch{ /* Optional detail. A failed fetch must not hide the skyline. */ }
}

// Mipmapped opacity alone cannot represent narrow finger piers at low
// angles. The apron and dark exposed tide line use the actual water edge.
function bankGeometry(data:Coast){
  const v=data.view
  const positions=new Float32Array(9*data.triangles)
  const colors=new Uint8Array(positions.length)
  const color=new Color()
  for(let i=0,p=12;i<positions.length;i+=3,p+=9){
    positions[i]=v.getInt16(p,true)*.25
    positions[i+1]=v.getInt16(p+2,true)*.25
    positions[i+2]=v.getInt16(p+4,true)*.25
    color.setRGB(v.getUint8(p+6)/255,v.getUint8(p+7)/255,v.getUint8(p+8)/255,SRGBColorSpace)
    colors[i]=Math.round(255*color.r)
    colors[i+1]=Math.round(255*color.g)
    colors[i+2]=Math.round(255*color.b)
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(positions,3))
  geometry.setAttribute('color',new BufferAttribute(colors,3,true))
  geometry.computeVertexNormals()
  return geometry
}

function localTexture(name:string){
  const texture=typeof document==='undefined'?new Texture():
    new TextureLoader().load((import.meta.env?.BASE_URL??'/')+'outskirts/'+name+'.webp')
  texture.colorSpace=SRGBColorSpace
  return texture
}

export function coast(ctx:Context,data:Coast,sky:ShaderMaterial):System{
  const group=new Group()
  group.name='Outer waterfront'
  const banks=data.triangles?new Mesh(bankGeometry(data),
    new MeshLambertMaterial({vertexColors:true,side:DoubleSide})):undefined
  if(banks){
    banks.name='Shoreline and retaining walls'
    banks.matrixAutoUpdate=false
    group.add(banks)
  }
  const low=ctx.mobile||ctx.tier==='low'
  const grove=woodland(data,low,ctx.city.map.id==='sf',sky)
  // A higher-resolution aerial strip is useful only immediately beyond
  // the playable boundary. Its central cutout leaves the survey untouched.
  const near=ctx.city.map.id==='evanston'
    ? new Mesh(new PlaneGeometry(4280,4280).rotateX(-Math.PI*.5),
        new MeshLambertMaterial({map:localTexture(low?'evanston-edge-low':'evanston-edge'),alphaTest:.5,color:0xe3dfdc}))
    : undefined
  if(near){
    near.name='Residential ground beyond the district'
    near.material.map!.anisotropy=4
    near.position.y=-.14
    near.updateMatrix()
    near.matrixAutoUpdate=false
    near.raycast=()=>{}
    group.add(near)
  }
  const shoots=sprigs(grove.mesh.geometry,low,ctx.city.map.radius,sky)
  group.add(grove.mesh,shoots.mesh)
  ctx.root.add(group)
  return {update(){shoots.update(ctx.camera)},dispose(){
    group.removeFromParent()
    banks?.geometry.dispose()
    banks?.material.dispose()
    if(near){
      near.material.map!.dispose()
      near.material.dispose()
      near.geometry.dispose()
    }
    shoots.dispose()
    grove.dispose()
  }}
}

