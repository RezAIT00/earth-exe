import {
  DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, RepeatWrapping,
  LinearFilter, LinearMipmapLinearFilter, Matrix4,Mesh, Quaternion, Vector3,SRGBColorSpace, Texture, TextureLoader,
} from 'three'
import type {Context,System,Tier} from '../../core/types'
import type {Site} from '../streets/layout'
import type {Plant} from '../canopy/sites'
import type {PlantRenderer} from '../meadow/specimens'
import {ground} from '../meadow/trail'
import {treeMaterials} from './material'
import {branchlets} from './branchlets'
import {rng} from '../../core/math'
import {fallenBodies} from './fallen'
import {stems} from './natives'

type Planting=Site|Plant
type Kind='street'|'grove'
type Pose=(out:Matrix4,time:number)=>void
export interface TreeField {
  restart(type:Kind):void
  use(tree:Planting, distance:number, scorch:number):boolean
  move?(tree:Planting,scorch:number,until:number,pose:Pose):boolean
  remove?(tree:Planting):void
  scorch?(tree:Planting,value:number):void
  blocked?(x:number,y:number,z:number,radius:number):boolean
  groundShade?(x:number,z:number,span:number,paint:(x:number,z:number,r:number,channel:number,intensity?:number)=>void):void
}
export type Atlas={images:Texture[];width:number;tips?:ArrayBuffer;dispose():void}
const allowTips=()=>!(import.meta.env?.DEV&&new URLSearchParams(location.search).has('notips'))
const allowScans=()=>!(import.meta.env?.DEV&&new URLSearchParams(location.search).has('noscans'))
// A partial load still needs the independent procedural canopy at close range.
export function surveyReady(studio:Atlas|undefined,bank:boolean){
  return !!(bank&&studio?.tips&&studio.images[3]&&allowScans()&&allowTips())
}
export async function loadForest(tier:Tier):Promise<Atlas|undefined>{
  if(typeof document==='undefined')return
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('bigtrees'))tier='high'
  const loader=new TextureLoader()
  const images:Texture[]=[]
  const tips=fetch(import.meta.env.BASE_URL+'forest/branchlets.bin').then(async r=>{
    if(r.ok){const data=await r.arrayBuffer();if(data.byteLength===442368)return data}
  }).catch(()=>undefined)
  const ready=await Promise.allSettled(['color','data','sprays','branchlets'].map(async (type,i)=>{
    const name=i>=2?type:type+'-'+tier
    const tex=await loader.loadAsync(import.meta.env.BASE_URL+'forest/'+name+'.webp')
    if(type==='sprays')tex.wrapS=tex.wrapT=RepeatWrapping
    if(type==='branchlets')tex.colorSpace=SRGBColorSpace
    tex.name='Tree studio / '+type
    tex.flipY=false
    tex.magFilter=LinearFilter
    tex.minFilter=LinearMipmapLinearFilter
    tex.anisotropy=1
    tex.needsUpdate=true
    images[i]=tex
  }))
  const dispose=()=>images.forEach(tex=>tex.dispose())
  if(ready.slice(0,3).some(v=>v.status==='rejected')){
    console.warn('Using geometric tree fallbacks')
    dispose()
    return
  }
  return {images,width:tier==='high'?256:128,tips:images[3]?await tips:undefined,dispose}
}

interface Record {
  index:number;active:()=>boolean;enabled:boolean;detail:boolean;limit:number;kind:Kind
  base:number;motion?:{until:number; pose:Pose};colliders?:ReturnType<typeof fallenBodies>
}
const alive=()=>true

// The street and garden simulations own impact response. This survey holds
// a common root and orientation for the scans, shoots, distant views and
// shadows, including while falling. If the scans cannot be loaded, keep the
// geometric trees available within walking range.
export function woodland(ctx:Context,atlas:Atlas,timber?:PlantRenderer):System {
  const verge:Site[]=ctx.root.getObjectByName('streets')?.userData.sites??[]
  const plants:Plant[]=ctx.root.getObjectByName('canopy')?.userData.sites??[]
  const trees:Planting[]=[...verge.filter(x=>x.kind==='tree'),...plants]
  const n=trees.length,low=ctx.mobile||ctx.tier==='low'
  const allWood=allowScans()
  const geometry=new InstancedBufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  const stem=new InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(DynamicDrawUsage)
  const orientation=new InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(DynamicDrawUsage)
  geometry.setAttribute('orientation',orientation)
  const planting=new InstancedBufferAttribute(new Float32Array(n*4),4)
  const state=new InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(DynamicDrawUsage)
  geometry.setAttribute('stem',stem)
  geometry.setAttribute('planting',planting)
  geometry.setAttribute('state',state)
  geometry.instanceCount=n
  const {surface,distant,depth,airInTrees}=treeMaterials(atlas.images,atlas.width)
  const growth=atlas.tips&&allowTips()?
    branchlets(ctx,atlas.tips,atlas.images[3],airInTrees,timber):undefined
  const mesh=new Mesh(geometry,surface)
  mesh.customDepthMaterial=depth
  mesh.name='Woodland / crown survey'
  mesh.frustumCulled=false
  mesh.castShadow=mesh.receiveShadow=true
  mesh.renderOrder=2
  const skyline=new Mesh(geometry,distant)
  skyline.name='Woodland / distant survey'
  skyline.frustumCulled=false
  skyline.receiveShadow=true
  skyline.renderOrder=5
  const records=new Map<Planting,Record>()
  const airborne=new Set<Record>(),settled=new Set<Record>()
  const transform=new Matrix4(),turn=new Quaternion(),size=new Vector3(),contact=new Vector3()
  const bins=new Map<number,Record[]>(),touched=new Set<Record>()
  const key=(x:number,z:number)=>x*65536+z
  const promoted:{street:Record[];grove:Record[]}={street:[],grove:[]}
  for(let i=0;i<n;i++){
    const p=trees[i]
    const street='kind' in p
    const random=rng(Math.imul(p.seed,11939)^0x1a7e852)
    const h=street?p.height*10.46:p.height
    const radius=street?p.width*4.13:p.spread
    const native=!!(street&&p.native&&growth&&timber)
    const wood=native||!!(allWood&&growth&&timber)
    const spring=!street&&p.species===2
    const style=spring?2:random()<(street?.027:.014)?1:0
    const specimen=random()
    const species=native?(specimen<.45?0:specimen<.64?2:specimen<.854?3:4):spring?1:
      specimen<.18?0:specimen<.4?1:specimen<.54?2:specimen<.62?3:specimen<.735?4:5
    const w=radius*(species===3?2.32:2.13)
    stem.setXYZW(i,p.x,p.z,w,h)
    planting.setXYZW(i,p.yaw,species,random(),style)
    const active=ctx.props?.at(p.x,p.z).find(b=>b.top>2&&Math.abs(b.x-p.x)<.001&&Math.abs(b.z-p.z)<.001)?.present??alive
    const limit=wood?-1:(low?35:54)*(1+random()*.115)
    const base=native?ground(p.x,p.z)-.041:.107
    const item:Record={index:i,active,base,enabled:active(),detail:false,limit,kind:street?'street':'grove'}
    const id=key(Math.floor(p.x/64),Math.floor(p.z/64))
    const cell=bins.get(id)
    if(cell)cell.push(item)
    else bins.set(id,[item])
    records.set(p,item)
    state.setXYZW(i,Number(item.enabled),0,base,Number(wood))
    orientation.setXYZW(i,0,Math.sin(p.yaw*.5),0,Math.cos(p.yaw*.5))
  }
  let refresh=true,dirty=true,spun=false,needTips=true,lastTime=-1
  let lastX=Infinity,lastY=Infinity,lastZ=Infinity,lastFov=0,lastAspect=0
  const lastAngle=new Quaternion()
  ctx.root.add(mesh,skyline)
  function stage(r:Record) {
    const x=Number((r.enabled||!!r.motion)&&!r.detail)
    if(state.getX(r.index)!==x){state.setX(r.index,x);dirty=true}
  }
  function check(r:Record){
    const v=r.active()
    if(r.enabled!==v){r.enabled=v;stage(r)}
  }
  function burn(r:Record,value:number){
    const i=r.index
    if(state.getY(i)!==Math.fround(value)){state.setY(i,value);dirty=true}
  }
  function clearLog(r:Record){
    if(!r.colliders)return
    for(const shape of r.colliders)ctx.props?.remove(shape)
    r.colliders=undefined
  }
  function place(r:Record,now:number){
    const i=r.index
    r.motion!.pose(transform,now)
    transform.decompose(contact,turn,size)
    stem.setXY(i,contact.x,contact.z)
    state.setZ(i,contact.y-.047)
    orientation.setXYZW(i,turn.x,turn.y,turn.z,turn.w)
    if(ctx.props&&now>=r.motion!.until){
      clearLog(r)
      r.colliders=fallenBodies(ctx.props,planting.getY(i),contact,turn,stem.getZ(i),stem.getW(i))
    }
    spun=dirty=true
  }
  const atEye=new Vector3(),upright=new Vector3(0,1,0),local=new Vector3()
  ctx.treeField={
    // Camera-local skylight uses the active crown survey, including the
    // scan-only trees that never enter the older street instance batches.
    groundShade(left,north,width,paint){
      const margin=22
      const endX=Math.floor((left+width+margin)/64),endZ=Math.floor((north+width+margin)/64)
      for(let j=Math.floor((north-margin)/64);j<=endZ;j++)for(let k=Math.floor((left-margin)/64);k<=endX;k++){
        const cell=bins.get(key(k,j))
        if(!cell)continue
        for(const r of cell){
          const i=r.index
          if(state.getX(i)<.5)continue
          const x=stem.getX(i),z=stem.getY(i),h=stem.getW(i),diameter=stem.getZ(i)
          if(x<left-margin||z<north-margin||x>left+width+margin||z>north+width+margin)continue
          const rot=turn.fromBufferAttribute(orientation,i)
          contact.set(0,1,0).applyQuaternion(rot)
          const stand=Math.min(1,Math.max(0,contact.y*1.4))
          const foliage=1-Math.min(1,state.getY(i)*1.3)
          if(foliage>.02)paint(x+contact.x*h*.66,z+contact.z*h*.66,.567*diameter,1,foliage*(.79+.18*stand))
          paint(x,z,Math.max(.82,diameter*.144),2)
          if(stand<.8){
            const n=Math.ceil(h*.82)
            for(let m=1;m<n;m++)paint(x+contact.x*m,z+contact.z*m,Math.max(.8,diameter*.095),2,.815*(1-m/n))
          }
        }
      }
    },
    blocked(x,y,z,radius){
      if(!timber?.occupied||!Number.isFinite(x+y+z+radius))return false
      for(let i=0;i<n;i++){
        if(!state.getX(i)||!state.getW(i))continue
        const span=stem.getW(i),diameter=stem.getZ(i)
        const dx=x-stem.getX(i),dz=z-stem.getY(i)
        if(dx*dx+dz*dz>(span+diameter*.65+radius)**2)continue
        turn.fromBufferAttribute(orientation,i).conjugate()
        atEye.set(dx,y-state.getZ(i),dz).applyQuaternion(turn)
        if(atEye.y<-.15*span-radius||atEye.y>span+radius||
          atEye.x**2+atEye.z**2>(.6*diameter+radius)**2)continue
        const {scan,forms}=stems[planting.getY(i)]
        for(let j=0;j<forms.length;j++){
          const [angle,spread,rise]=forms[j]
          local.copy(atEye).applyAxisAngle(upright,-angle)
          const w=diameter*spread,h=span*rise
          if(!j&&timber.occupied('wood'+scan+'_0',local,w,h,radius))return true
          if(timber.occupied('branch'+scan+(j?'_1':'_0'),local,w,h,radius))return true
        }
      }
      return false
    },
    move(p,scorch,until,pose){
      const r=records.get(p)
      if(!r||r.limit>=0)return false
      r.motion={until,pose}
      airborne.add(r)
      burn(r,scorch)
      stage(r)
      lastTime=-1
      return true
    },
    remove(p){
      const r=records.get(p)
      if(!r)return
      clearLog(r)
      r.motion=undefined
      airborne.delete(r);settled.delete(r)
      r.enabled=false
      stage(r)
    },
    scorch(p,value){
      const r=records.get(p)
      if(r)burn(r,value)
    },
    restart(kind){
      const changed=promoted[kind]
      for(const item of changed){item.detail=false;stage(item)}
      changed.length=0
    },
    use(p,distance,scorch){
      const r=records.get(p)
      if(!r)return false
      burn(r,scorch)
      if(distance>r.limit)return true
      if(!r.detail){
        promoted[r.kind].push(r)
        r.detail=true
        stage(r)
      }
      return false
    },
  }
  return {
    onEvent(e){
      if(e.kind==='hit'){
        const {x,z,radius:r,type}=e.hit
        if(!Number.isFinite(x+z+r)||r<=0)return
        if(r>1800)refresh=true
        else for(let a=Math.floor((x-r)/64);a<=Math.floor((x+r)/64);a++){
          for(let b=Math.floor((z-r)/64);b<=Math.floor((z+r)/64);b++){
            const bin=bins.get(key(a,b))
            if(bin)for(const item of bin)touched.add(item)
          }
        }
        // A later impact can leave a resting trunk on a different bank.
        if(type==='meteor'||type==='atomic')for(const t of settled){
          const i=t.index
          if((stem.getX(i)-x)**2+(stem.getY(i)-z)**2<r*r)place(t,ctx.frame.time)
        }
      }
      if(e.kind==='ui'&&e.action==='reset'){
        refresh=dirty=spun=true
        airborne.clear();settled.clear();touched.clear()
        for(const [p,r] of records){
          const i=r.index
          clearLog(r)
          r.motion=undefined
          stem.setXY(i,p.x,p.z)
          orientation.setXYZW(i,0,Math.sin(p.yaw*.5),0,Math.cos(p.yaw*.5))
          state.setY(i,0);state.setZ(i,r.base)
          stage(r)
        }
      }
    },
    update(f){
      mesh.visible=skyline.visible=f.mode!=='globe'
      const wind=(f.reducedMotion?.1:1)*(1+(f.storm??0)*.47)
      airInTrees.value.set(f.wind.x*wind,f.wind.y*wind,f.time,f.daylight*(1-.75*(f.storm??0)))
      if(refresh){for(const r of records.values())check(r);refresh=false}
      else for(const r of touched)check(r)
      touched.clear()
      if(f.time!==lastTime){
        for(const r of airborne){
          place(r,f.time)
          if(f.time>=r.motion!.until){airborne.delete(r);settled.add(r)}
        }
        lastTime=f.time
      }
      if(spun){orientation.needsUpdate=stem.needsUpdate=true;spun=false}
      if(dirty){state.needsUpdate=true;dirty=false;needTips=true}
      if(growth){
        const c=ctx.camera,q=c.quaternion
        if(needTips||(lastX-c.position.x)**2+(lastY-c.position.y)**2+(lastZ-c.position.z)**2>1.44||
          1-Math.abs(q.dot(lastAngle))>.00035||lastAspect!==c.aspect||Math.abs(lastFov-c.fov)>.86){
          lastX=c.position.x;lastY=c.position.y;lastZ=c.position.z;lastFov=c.fov;lastAspect=c.aspect;lastAngle.copy(q)
          growth.begin()
          for(let i=0;i<n;i++)if(state.getX(i)&&(state.getY(i)<.3||state.getW(i)))growth.add(i,stem,planting,state,orientation)
          growth.end()
          needTips=false
        }
      }
    },
    dispose(){
      ctx.treeField=undefined
      ctx.root.remove(mesh,skyline)
      growth?.dispose()
      for(const t of settled)clearLog(t)
      records.clear();airborne.clear();settled.clear();touched.clear();bins.clear()
      geometry.dispose()
      surface.dispose();distant.dispose()
      depth.dispose()
      atlas.dispose()
    }
  }
}
