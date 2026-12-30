import {
  Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Vector3,
  type TypedArray, type BufferGeometry,
} from 'three'
import type { Context, Hit, System } from '../../core/types'
import { DetailKit } from '../homes/builder'
import { homeSites } from '../homes/layout'
import { fence } from './joinery'
import { post, smoothBarrel } from './post'
import { coating } from './material'
import { ground, isPanel, planBoundaries, span, type Piece, type Kind } from './plan'

const tile=56
const cell=(x:number)=>Math.floor(x/tile)
const key=(i:number,j:number)=>i*4096+j
const sign=(k:Kind)=>k==='mail'||k==='standard'||k==='marker'||k==='collect'

interface Batch {
  mesh:InstancedMesh
  lot:InstancedBufferAttribute
  far:BufferGeometry
  fine:BufferGeometry
}
interface Item {
  p:Piece
  batch:Batch
  pigment:Color
  cos:number;sin:number
  sx:number;sy:number
  strain:number;fall?:Fall
}
interface Fall {
  start:number; angle:number; dx:number; dz:number; lift:number; twist:number
}

function strike(item:Item,h:Hit,time:number){
  const {p}=item
  if(item.fall)return false
  const dx=p.x-h.x,dz=p.z-h.z
  const up=h.type==='meteor'||h.type==='collapse'||h.type==='lightning'?Math.max(0,h.y-p.height)*.32:0
  const distance=Math.sqrt(dx*dx+dz*dz+up*up)
  if(distance>=h.radius||distance<(h.innerRadius??0))return false
  const heat=h.type==='burn'
  const solid=p.kind==='pier'||p.kind==='collect'
  const wood=p.kind==='newel'||p.kind==='mail'||p.kind==='marker'||p.kind==='gate'||(isPanel(p.kind)&&p.kind!=='wrought')
  if(heat&&!wood)return false
  const decay=h.type==='lightning'?3.8:1.36
  const energy=h.energy*Math.pow(1-distance/(h.reach??h.radius),decay)
  const r=(p.seed&65535)/65536
  item.strain+=energy*(heat?.28:h.type==='quake'?.73:1)
  if(item.strain<(solid?.92:wood?.286:.45)*(.76+r*.62))return false
  const wind=h.type==='wave'||h.type==='tornado'
  const pull=h.type==='singularity'?-1:1
  const ux=wind?h.dx??0:pull*dx,uz=wind?h.dz??0:pull*dz
  const inv=1/Math.max(.01,Math.hypot(ux,uz))
  const dir=ux*item.sin+uz*item.cos>=0?1:-1
  const throwRange=solid?.14:heat?.04:Math.min(3.2,.32+energy*(1+r)+(wind?1.8:0))
  item.fall={
    start:time+r*.11+distance*.0015,angle:dir*(Math.PI*.5-.025-r*.077),
    dx:ux*inv*throwRange,dz:uz*inv*throwRange,
    lift:throwRange*(h.type==='tornado'?.91:.34),twist:(r-.5)*throwRange*.55,
  }
  return true
}

// Yaw followed by a fall about the foot of the panel. Evaluate from the
// simulation clock so a paused or replayed world keeps identical positions.
function pose(out:TypedArray,i:number,item:Item,time:number,ctx:Context) {
  const {p,sx,sy,fall}=item
  let x=p.x,z=p.z,y=ground,s=item.sin,c=item.cos,tilt=0
  if(fall){
    const t=Math.min(1,Math.max(0,(time-fall.start)/(.61+fall.lift*.43)))
    const travel=t*(2-t)
    x+=fall.dx*travel;z+=fall.dz*travel
    s=Math.sin(p.yaw+fall.twist*travel);c=Math.cos(p.yaw+fall.twist*travel)
    const a=Math.min(1,t/.82)
    tilt=fall.angle*(a*a*(2-a)-.08*Math.sin(Math.PI*Math.max(0,t-.82)/.18))
    const base=ctx.groundDamage?.(x,z)??ground
    y=base+Math.sin(t*Math.PI)*fall.lift+Math.abs(Math.sin(tilt))*p.depth*.482
  }
  const u=Math.sin(tilt),v=Math.cos(tilt)
  out[i]=c*sx;out[i+1]=0;out[i+2]=-s*sx;out[i+3]=0
  out[i+4]=s*u*sy;out[i+5]=v*sy;out[i+6]=c*u*sy;out[i+7]=0
  out[i+8]=s*v;out[i+9]=-u;out[i+10]=c*v;out[i+11]=0
  out[i+12]=x;out[i+13]=y;out[i+14]=z;out[i+15]=1
}

export default function boundaries(ctx:Context):System{
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const yards=planBoundaries(ctx.city,homeSites(ctx.city))
  if(!yards.length)return {dispose(){}}
  const low=ctx.tier==='low'||ctx.mobile
  const kit=new DetailKit(),surface=coating(low)
  const root=new Group()
  root.name='Garden boundaries'
  ctx.root.add(root)
  const counts=new Map<Kind,number>(),batches=new Map<Kind,Batch>()
  const cells=new Map<number,Item[]>(),life={active:true}
  for(const yard of yards)for(const p of yard.pieces)counts.set(p.kind,(counts.get(p.kind)??0)+1)
  for(const [kind,n] of counts){
    const lot=new InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(DynamicDrawUsage)
    function model(fine:boolean){
      if(sign(kind))post(kit,kind,fine)
      else fence(kit,kind,fine)
      const geometry=kit.build()
      if(sign(kind))smoothBarrel(geometry,kind)
      geometry.deleteAttribute('partIndex')
      geometry.deleteAttribute('seed')
      geometry.setAttribute('boundaryLot',lot)
      return geometry
    }
    const far=model(false),fine=low||kind==='iron'?far:model(true)
    const mesh=new InstancedMesh(far,surface.material,n)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.visible=false
    mesh.castShadow=mesh.receiveShadow=true
    mesh.name='Garden / '+kind
    mesh.count=0
    root.add(mesh)
    batches.set(kind,{mesh,lot,far,fine})
  }
  for(const yard of yards)for(const p of yard.pieces){
    const batch=batches.get(p.kind)!
    const panel=isPanel(p.kind)||p.kind==='gate'
    const item:Item={p,batch,cos:Math.cos(p.yaw),sin:Math.sin(p.yaw),
      pigment:new Color(p.tint),sx:panel?p.length/span:1,sy:sign(p.kind)?1:p.height,strain:0}
    const k=key(cell(p.x),cell(p.z))
    let entries=cells.get(k)
    if(!entries)cells.set(k,entries=[])
    entries.push(item)
    // A row of touching panels covers the posts too. Do not add a second
    // walk collider at every joint or a single solid across the open path.
    if(panel||p.kind==='pier'||sign(p.kind)){
      ctx.props?.put(p.x,p.z,p.yaw,p.length,p.depth,ground+p.height,()=>life.active&&!item.fall)
    }
  }
  const eye=new Vector3(),view=new Vector3(),look=new Vector3()
  let dirty=true,dynamicUntil=-1,lastTime=-1,lastFov=-1
  return {
    update(f){
      surface.rain.value=f.storm??0
      const camera=ctx.camera,pos=camera.position
      camera.getWorldDirection(look)
      const fov=Math.atan(Math.tan(camera.fov*Math.PI/360)*Math.hypot(1,camera.aspect))
      if(!dirty&&eye.distanceToSquared(pos)<2.25&&view.dot(look)>.998&&fov===lastFov
        &&(lastTime===f.time||lastTime>=dynamicUntil))return
      eye.copy(pos);view.copy(look);lastTime=f.time;lastFov=fov;dirty=false
      // Pad the view cone for turning and nearby off-screen shadow casters.
      const aperture=Math.cos(fov+.22)
      const fine=!low&&eye.y<22
      const range=low?86:fine?115:164
      const far2=range*range
      for(const b of batches.values()){
        b.mesh.count=0
        b.mesh.geometry=fine?b.fine:b.far
      }
      if(eye.y<range+2){
        for(let i=cell(eye.x-range);i<=cell(eye.x+range);i++)for(let j=cell(eye.z-range);j<=cell(eye.z+range);j++){
          const items=cells.get(key(i,j))
          if(!items)continue
          for(const item of items){
            const {p,pigment,batch}=item
            const dx=p.x-eye.x,dz=p.z-eye.z,dy=.84-eye.y
            const r2=dx*dx+dz*dz+dy*dy
            if(r2>far2)continue
            if(r2>24*24&&dx*view.x+dz*view.z+dy*view.y<Math.sqrt(r2)*aperture)continue
            const index=batch.mesh.count++
            pose(batch.mesh.instanceMatrix.array,index*16,item,f.time,ctx)
            batch.lot.setXYZW(index,pigment.r,pigment.g,pigment.b,p.number+((p.seed>>>12)&1023)/1024)
          }
        }
      }
      for(const {mesh,lot} of batches.values()){
        mesh.visible=mesh.count!==0
        if(!mesh.visible)continue
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(0,mesh.count*16)
        lot.clearUpdateRanges();lot.addUpdateRange(0,mesh.count*4)
        mesh.instanceMatrix.needsUpdate=lot.needsUpdate=true
      }
    },
    onEvent(e){
      if(e.kind==='ui'&&e.action==='reset'){
        for(const items of cells.values())for(const item of items){item.strain=0;item.fall=undefined}
        dirty=true;dynamicUntil=-1
      }
      if(e.kind!=='hit')return
      const h=e.hit,t=ctx.frame.time,r=h.radius
      for(let i=cell(h.x-r);i<=cell(h.x+r);i++)for(let j=cell(h.z-r);j<=cell(h.z+r);j++){
        const items=cells.get(key(i,j))
        if(!items)continue
        for(const item of items)if(strike(item,h,t)){
          dirty=true;dynamicUntil=Math.max(dynamicUntil,t+2.54)
        }
      }
    },
    dispose(){
      life.active=false
      root.removeFromParent()
      for(const {mesh,far,fine} of batches.values()){
        mesh.dispose()
        far.dispose()
        if(far!==fine)fine.dispose()
      }
      cells.clear();batches.clear()
      surface.dispose()
    },
  }
}
