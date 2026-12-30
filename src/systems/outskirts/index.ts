import {
  BufferAttribute, BufferGeometry, Group, Mesh, type ShaderMaterial
} from 'three'
import type { Context, Frame, System } from '../../core/types'
import { skylineMaterial, lighting } from './material'
import { coast, fetchCoast, type Coast } from './coast'

const LOW=16, DETAIL=32, SHEAR=64, CUSTOM=128
const SECTORS=8
export interface OutskirtsData {
  readonly id:string
  readonly records:DataView
  readonly count:number
  readonly shoreline?:Coast
}

function recordEnd(view:DataView,p:number,n:number,flags:number){
  return p+10+(flags&SHEAR?4:0)+4*n+(flags&CUSTOM?3*(n-2):0)
}

/** A missing or outdated bake leaves the conventional horizon intact. */
export async function fetchOutskirts(id:string,signal:AbortSignal):Promise<OutskirtsData|undefined>{
  if(signal.aborted || !['nyc','chicago','sf','evanston'].includes(id))return
  try {
    const shore=fetchCoast(id,signal)
    const res=await fetch((import.meta.env?.BASE_URL??'/')+'outskirts/'+id+'.bin',{signal})
    if(!res.ok || signal.aborted)return
    const raw=new Uint8Array(await res.arrayBuffer())
    if(signal.aborted || raw.length<8 || raw.length>2_000_000)return
    const v=new DataView(raw.buffer,raw.byteOffset,raw.byteLength)
    if(v.getUint32(0)!==0x4f534b31)return // 'OSK1'
    const count=v.getUint32(4,true)
    if(!count || count>30000)return
    let p=8
    for(let i=0;i<count;i++){
      const n=v.getUint8(p),flags=v.getUint8(p+1)
      const kind=flags&15
      if(n<3 || n>=128 || (n>4 && !(flags&CUSTOM)) || kind>14 ||
         (kind>=13 && (id!=='evanston'||n!==4||flags&(SHEAR|CUSTOM))) ||
         v.getUint8(p+5)>=SECTORS || v.getInt16(p+6,true)>=v.getInt16(p+8,true))return
      p=recordEnd(v,p,n,flags)
      if(flags&CUSTOM)for(let k=p-3*(n-2);k<p;k++)if(v.getUint8(k)>=n)return
    }
    if(p===v.byteLength && !signal.aborted){
      const shoreline=await shore
      if(!signal.aborted)return {id,records:v,count,shoreline}
    }
  }catch{ /* missing archive or aborted during a city switch */ }
}

type Batch={
  mesh:Mesh<BufferGeometry,ShaderMaterial>
  main:number
  total:number
}

// Each ring uses a closed strip of alternating lower/upper vertices.
// Cap triangles share the upper row, with the surface normal recovered from
// position derivatives. Window station follows the perimeter in metres.
function build(v:DataView,offsets:number[],mat:ShaderMaterial):Batch{
  let vertices=0,indices=0
  for(const p of offsets){
    const n=v.getUint8(p)
    const pitched=(v.getUint8(p+1)&15)>=13
    vertices+=2*(n+1)+(pitched?2:0)
    indices+=3*(3*n-2)+(pitched?12:0)
  }
  const xyz=new Float32Array(3*vertices)
  const face=new Float32Array(2*vertices)
  const props=new Uint8Array(4*vertices)
  const triangles=vertices<65536?new Uint16Array(indices):new Uint32Array(indices)
  let next=0,cursor=0,main=0
  for(const p of offsets){
    const n=v.getUint8(p), flags=v.getUint8(p+1)
    const seed=v.getUint8(p+2),day=v.getUint8(p+3),dusk=v.getUint8(p+4)
    const base=v.getInt16(p+6,true)*.25, roof=v.getInt16(p+8,true)*.25
    const shearX=flags&SHEAR ? v.getInt16(p+10,true)*.25 : 0
    const shearZ=flags&SHEAR ? v.getInt16(p+12,true)*.25 : 0
    const start=p+10+(flags&SHEAR?4:0), first=next
    let x0=0,z0=0,station=0
    for(let j=0;j<=n;j++){
      const q=start+(j===n?0:4*j)
      const x=v.getInt16(q,true)*.25,z=v.getInt16(q+2,true)*.25
      if(j){
        station+=Math.sqrt((x-x0)**2+(z-z0)**2)
        triangles[cursor++]=next-2; triangles[cursor++]=next-1; triangles[cursor++]=next
        triangles[cursor++]=next; triangles[cursor++]=next-1; triangles[cursor++]=next+1
      }
      x0=x;z0=z
      for(let top=0;top<=1;top++,next++){
        xyz[next*3]=x+shearX*top
        xyz[next*3+1]=top?roof:base
        xyz[next*3+2]=z+shearZ*top
        face[next*2]=station
        face[next*2+1]=top
        props[next*4]=flags&15;props[next*4+1]=seed
        props[next*4+2]=day;props[next*4+3]=dusk
      }
    }
    if((flags&15)>=13){
      // The bake puts the narrow ends first and third. Set the two ridge
      // endpoints back from those edges on a hip roof, flush on a gable.
      const a=first+1,b=a+2,c=a+4,d=a+6,r=next
      const width=Math.hypot(xyz[3*a]-xyz[3*b],xyz[3*a+2]-xyz[3*b+2])
      const length=Math.hypot(xyz[3*c]-xyz[3*b],xyz[3*c+2]-xyz[3*b+2])
      const inset=(flags&15)===13?Math.min(.398,width*.425/length):.004
      const rise=Math.min(4.65,width*(.183+.011*(seed%9)))
      for(let end=0;end<2;end++,next++){
        const t=end?1-inset:inset
        for(let j=0;j<=2;j+=2){
          xyz[next*3+j]=((xyz[3*a+j]+xyz[3*b+j])*(1-t)+(xyz[3*c+j]+xyz[3*d+j])*t)*.5
        }
        xyz[next*3+1]=roof+rise
        face[next*2]=width*.5+(width+length)*end
        face[next*2+1]=1+rise/Math.max(roof,1)
        props.copyWithin(next*4,a*4,a*4+4)
      }
      triangles[cursor++]=a;triangles[cursor++]=r;triangles[cursor++]=b
      triangles[cursor++]=b;triangles[cursor++]=r;triangles[cursor++]=r+1
      triangles[cursor++]=b;triangles[cursor++]=r+1;triangles[cursor++]=c
      triangles[cursor++]=c;triangles[cursor++]=r+1;triangles[cursor++]=d
      triangles[cursor++]=d;triangles[cursor++]=r+1;triangles[cursor++]=r
      triangles[cursor++]=d;triangles[cursor++]=r;triangles[cursor++]=a
    }else if(flags&CUSTOM){
      for(let q=start+4*n,k=0;k<3*(n-2);k++)triangles[cursor++]=first+1+2*v.getUint8(q+k)
    }else{
      triangles[cursor++]=first+1;triangles[cursor++]=first+5;triangles[cursor++]=first+3
      if(n===4){
        triangles[cursor++]=first+5;triangles[cursor++]=first+1;triangles[cursor++]=first+7
      }
    }
    if(!(flags&DETAIL))main=cursor
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(xyz,3))
  geometry.setAttribute('aFace',new BufferAttribute(face,2))
  geometry.setAttribute('aProfile',new BufferAttribute(props,4))
  geometry.setIndex(new BufferAttribute(triangles,1))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  const mesh=new Mesh(geometry,mat)
  mesh.name='Skyline sector'
  mesh.matrixAutoUpdate=false
  mesh.renderOrder=4 // allow nearer opaque buildings to reject these fragments
  return {mesh,main,total:cursor}
}

/** Distant static scenery only. No simulation lots or hit targets are added. */
export function outskirts(ctx:Context,data:OutskirtsData|undefined):System{
  if(!data || data.id!==ctx.city.map.id)return {dispose(){}}
  const low=ctx.mobile || ctx.tier==='low'
  const sectors:number[][]=Array.from({length:SECTORS},()=>[])
  const v=data.records
  for(let i=0,p=8;i<data.count;i++){
    const n=v.getUint8(p),flags=v.getUint8(p+1)
    if(!low || flags&LOW)sectors[v.getUint8(p+5)].push(p)
    p=recordEnd(v,p,n,flags)
  }
  const mat=skylineMaterial(low,data.id==='sf',data.id==='evanston')
  const shore=data.shoreline?coast(ctx,data.shoreline,mat):undefined
  const root=new Group()
  root.name='Outer skyline'
  const batches=sectors.filter(o=>o.length).map(o=>build(v,o,mat))
  for(const item of batches)root.add(item.mesh)
  ctx.root.add(root)
  let disposed=false
  function update(frame:Frame){
    if(disposed)return
    lighting(mat,ctx,frame)
    shore?.update?.(frame)
    for(const {mesh,main,total} of batches){
      if(main===total)continue
      const geom=mesh.geometry
      // Keep the skyline intact across LOD transitions. The trailing
      // triangles are solely sub-pixel HVAC and lift enclosures.
      const d=geom.boundingBox!.distanceToPoint(ctx.camera.position)
      const reach=3300/Math.max(.5,Math.tan(ctx.camera.fov*Math.PI/360)*2.1)
      geom.setDrawRange(0,d<reach?total:main)
    }
  }
  update(ctx.frame)
  return {update,dispose(){
    if(disposed)return
    disposed=true
    root.removeFromParent()
    shore?.dispose()
    for(const {mesh} of batches)mesh.geometry.dispose()
    root.clear()
    mat.dispose()
  }}
}
