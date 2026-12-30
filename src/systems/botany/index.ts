import * as T from 'three'
import {inWood} from '../meadow/trail'
import type { Context, System } from '../../core/types'
import { saturate } from '../../core/math'
import { Garden, CELL, key, type Site } from './layout'
import { bracken, fence, grass, groundcover, guard, planter, shrub } from './models'
import { Disturbance, materials } from './weather'

interface Tile {items:Site[]; stamp:number}
type Batch={mesh:T.InstancedMesh;capacity:number}
const green=(s:Site)=>s.kind==='shrub'||s.kind==='fern'||s.kind==='grass'||s.kind==='bloom'||s.kind==='carpet'

/**
 * Map-driven planting with bounded world tiles and camera-local draw batches.
 * Runs independently of the main trees. If the streets pass is present it can
 * also dress visible curb grates and leave clear space around nearby fixtures.
 */
export default function create(ctx:Context):System {
  const low=ctx.tier==='low'||ctx.mobile
  const garden=new Garden(ctx.city),damage=new Disturbance(ctx.city.map.radius)
  const group=new T.Group()
  group.name='Botany'
  ctx.root.add(group)
  const paint=materials(low), batches:Batch[]=[]
  const tileCache=new Map<number,Tile>()
  const buckets:Site[][]=Array.from({length:76},()=>[])
  const far=low?132:202, near=low?7.5:13, mid=low?31:52
  const camera=ctx.camera, last=new T.Vector3(), lastAim=new T.Quaternion()
  const matrix=new T.Matrix4(), scale=new T.Vector3(), color=new T.Color()
  const vp=new T.Matrix4(), tilt=new T.Matrix4(), frustum=new T.Frustum(), sphere=new T.Sphere()
  let stamp=0,dirty=true,aspect=0,fov=0,disposed=false
  function batch(name:string,geometry:T.BufferGeometry,high:number,lite:number,shadow=false,foot=false):Batch {
    const capacity=low?lite:high
    const mesh=new T.InstancedMesh(geometry,foot?paint.contact:paint.mat,capacity)
    mesh.name='botany/'+name
    mesh.frustumCulled=false
    mesh.count=0
    mesh.visible=false
    mesh.receiveShadow=!foot
    mesh.castShadow=shadow&&!low
    if(mesh.castShadow)mesh.customDepthMaterial=paint.depth
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    if(!foot)mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
    group.add(mesh)
    const b={mesh,capacity}
    batches.push(b)
    return b
  }
  const shrubs=[batch('shoots',shrub(0),38,11,true),batch('shrubs',shrub(1),380,150),batch('shrub mass',shrub(2),2100,810)]
  const grasses=[batch('sedge',grass(0),62,20,true),batch('banks',grass(1),470,161),batch('meadow',grass(2),1260,560)]
  const ferns=[batch('bracken',bracken(true),32,11),batch('fern',bracken(false),153,48)]
  const flowers=[batch('blossom',grass(0,true),24,8),batch('perennials',grass(1,true),161,64)]
  const rail=batch('hoops',fence(),42,16)
  const pots=batch('stoneware',planter(),23,9,true)
  const guards=batch('tree guards',guard(),14,5)
  const turf=batch('groundcover',groundcover(),246,68)
  const feet=batch('ambient shade',new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),1640,560,false,true)

  // The optional street contact batch contains public draw transforms. Reading
  // only the active prefix avoids recomputing a second citywide furniture layout.
  let fixtures:T.InstancedMesh|undefined
  const guardsBySlot:Site[]=[]
  function sidewalk() {
    fixtures=ctx.root.getObjectByName('streets/feet') as T.InstancedMesh|undefined
    const tag=fixtures?.geometry.getAttribute('junction')
    if(!fixtures||!tag)return
    const data=fixtures.instanceMatrix.array
    let n=0
    for(let i=0;i<fixtures.count;i++){
      if(tag.getX(i)<.5) continue
      const o=i*16,x=data[o+12],z=data[o+14]
      const dist=Math.hypot(x-last.x,z-last.z,last.y)
      if(dist>(low?32:53)) continue
      const seed=(Math.imul(Math.round(x*17),150377)^Math.imul(Math.round(z*11),320701))>>>0
      const yaw=Math.atan2(-data[o+2],data[o])
      if(seed%13===0 || !garden.guardFits(x,z,yaw))continue
      const site=guardsBySlot[n]??={x,z,kind:'guard',seed,yaw:0,radius:1,height:1}
      site.x=x;site.z=z;site.yaw=yaw;site.seed=seed
      buckets[Math.floor(dist/3)].push(site)
      ++n
    }
  }
  function obstructed(s:Site) {
    if(!fixtures||s.kind==='guard')return false
    const data=fixtures.instanceMatrix.array
    const reach=s.kind==='rail'?s.radius*.5:s.radius
    for(let i=0;i<fixtures.count;i++){
      const o=16*i,dx=s.x-data[o+12],dz=s.z-data[o+14]
      if(Math.abs(dx)>4 || Math.abs(dz)>4)continue
      const width=Math.hypot(data[o],data[o+2])
      const pad=width>5.5?.48:width*.48
      if(dx*dx+dz*dz<(pad+reach+.11)**2)return true
    }
    return false
  }
  function choose(s:Site,d:number):Batch | undefined {
    const k=s.kind
    if(k==='carpet')return d<near*1.36?turf:undefined
    if(k==='rail')return d<(low?32:59)?rail:undefined
    if(k==='planter'||k==='island')return d<(low?40:78)?pots:undefined
    if(k==='guard')return guards
    const pick=k==='shrub'?shrubs:k==='fern'?ferns:k==='bloom'?flowers:grasses
    if(d<near && pick[0].mesh.count<pick[0].capacity)return pick[0]
    if(d<mid && pick[1].mesh.count<pick[1].capacity)return pick[1]
    if(d>far*.62 && k!=='shrub')return
    return (k==='shrub'?shrubs:grasses)[2]
  }

  function place(s:Site) {
    const d=Math.sqrt((s.x-last.x)**2+(s.z-last.z)**2+(last.y-.5)**2)
    const variance=(s.seed%997)/997
    const view=d*(.88+variance*.24)
    const b=choose(s,view)
    if(!b||b.mesh.count>=b.capacity)return
    const plant=green(s)
    if(!plant && obstructed(s))return
    const slot=damage.id(s.x,s.z)
    const crush=saturate(damage.pressure[slot]/255*(1.31-.39*variance))
    const soot=damage.soot[slot]/255
    if(crush>.9 && plant || soot>.94 || ctx.groundDamage?.(s.x,s.z)!==undefined)return
    const phase=((s.seed>>>12)%139)/139, salt=((s.seed>>>5)%773)/773
    const flat=1-crush*(plant?.91:.33)
    const span=s.kind==='rail'?s.radius/2.26:s.kind==='island'?1.29:plant?s.radius:1
    const cross=s.kind==='rail'?1:span
    matrix.makeRotationY(s.yaw)
    if(!plant && crush>.35)matrix.multiply(tilt.makeRotationZ((crush-.35)*(salt>.5?1.8:-1.8)))
    matrix.scale(scale.set(span,s.height*flat,cross))
    matrix.setPosition(s.x,.16,s.z)
    const i=b.mesh.count++
    b.mesh.setMatrixAt(i,matrix)
    if(plant){
      const l=.66+.56*salt
      color.setRGB((1.04+.52*phase)*l,(.83+.14*variance)*l,(.97-.32*phase)*l)
      if(s.kind==='shrub'){
        const bronze=saturate((Math.sin(s.x*.32+s.z*.11)+Math.cos(s.z*.42)+.42*salt-1.49)*1.7)
        color.r*=1+1.19*bronze
        color.g*=1-.51*bronze
        color.b*=1-.39*bronze
      }
      if(s.kind==='carpet')color.multiplyScalar(1.19)
    } else color.setRGB(.86+.19*variance,.85+.18*salt,.84+.18*phase)
    if(crush>0){
      color.r*=1-.37*crush
      color.g*=1-.67*crush
      color.b*=1-.53*crush
    }
    color.multiplyScalar(1-.87*soot)
    b.mesh.setColorAt(i,color)
    if(b===turf)return
    if(plant && view<near*1.25 && turf.mesh.count<turf.capacity){
      const j=turf.mesh.count++
      matrix.makeRotationY(s.yaw+.43).scale(scale.set(span,(.082+.064*salt)*flat,span))
      turf.mesh.setMatrixAt(j,matrix.setPosition(s.x,.162,s.z))
      turf.mesh.setColorAt(j,color.setRGB(1.04,1.18,1.04).multiplyScalar(1-.85*soot))
    }
    if(d<(low?59:98) && feet.mesh.count<feet.capacity){
      const size=s.kind==='rail'?.51:s.kind==='guard'?1.74:s.kind==='planter'?1.42:s.kind==='island'?1.93:s.radius*2.27
      const length=s.kind==='rail'?s.radius*1.34:size
      matrix.makeRotationY(s.yaw).scale(scale.set(length,1,size))
      matrix.setPosition(s.x,.166,s.z)
      feet.mesh.setMatrixAt(feet.mesh.count++,matrix)
    }
  }

  function rebuild(){
    ++stamp
    dirty=false
    last.copy(camera.position)
    lastAim.copy(camera.quaternion)
    aspect=camera.aspect;fov=camera.fov
    camera.updateWorldMatrix(true,false)
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const a of buckets)a.length=0
    for(const b of batches)b.mesh.count=0
    const altitude=(last.y-.5)**2
    if(altitude<far*far){
      sidewalk()
      const radius=Math.sqrt(far*far-altitude)
      const x1=Math.floor((last.x-radius)/CELL),x2=Math.floor((last.x+radius)/CELL)
      const z1=Math.floor((last.z-radius)/CELL),z2=Math.floor((last.z+radius)/CELL)
      for(let i=x1;i<=x2;i++) for(let j=z1;j<=z2;j++){
        const x=(i+.5)*CELL,z=(j+.5)*CELL
        const dist=Math.sqrt((x-last.x)**2+(z-last.z)**2+altitude)
        if(dist>far+18) continue
        sphere.center.set(x,.64,z)
        sphere.radius=21+.13*dist
        if(dist>32&&!frustum.intersectsSphere(sphere)) continue
        const id=key(i,j)
        let tile=tileCache.get(id)
        if(!tile){
          tile={items:garden.tile(i,j),stamp}
          tileCache.set(id,tile)
        }
        tile.stamp=stamp
        for(const s of tile.items){
          if(ctx.localWood&&green(s)&&inWood(s.x,s.z))continue
          const d=Math.sqrt((s.x-last.x)**2+(s.z-last.z)**2+altitude)
          if(d>far*(.81+.19*(s.seed%149)/149)) continue
          if(d>13){
            sphere.center.set(s.x,.7,s.z)
            sphere.radius=4.1+.112*d
            if(!frustum.intersectsSphere(sphere))continue
          }
          buckets[Math.floor(d/3)].push(s)
        }
      }
      for(const a of buckets)for(const s of a)place(s)
    }
    // A fixed working set plus one recent view, even when teleporting.
    if(tileCache.size>(low?147:314))for(const [k,tile] of tileCache)if(tile.stamp!==stamp)tileCache.delete(k)
    for(const {mesh} of batches){
      mesh.visible=mesh.count>0
      if(!mesh.count)continue
      for(const buffer of [mesh.instanceMatrix,mesh.instanceColor]){
        if(!buffer)continue
        buffer.clearUpdateRanges()
        buffer.addUpdateRange(0,mesh.count*buffer.itemSize)
        buffer.needsUpdate=true
      }
    }
  }
  return {
    update(frame){
      if(disposed)return
      group.visible=frame.mode!=='globe'
      if(!group.visible)return
      paint.update(frame)
      if(dirty || last.distanceToSquared(camera.position)>Math.max(1.4,camera.position.y*.052)**2 ||
         1-Math.abs(camera.quaternion.dot(lastAim))>.00037 || aspect!==camera.aspect || fov!==camera.fov)rebuild()
    },
    onEvent(event){
      if(event.kind==='ui' && event.action==='reset'){
        damage.reset();paint.reset();dirty=true
      } else if(event.kind==='hit'){
        const h=event.hit
        damage.hit(h)
        paint.blast(h,ctx.frame.time)
        if(last.y<far && Math.hypot(h.x-last.x,h.z-last.z)<h.radius+far)dirty=true
      }
    },
    dispose(){
      if(disposed)return
      disposed=true
      group.removeFromParent()
      for(const {mesh} of batches){mesh.geometry.dispose();mesh.dispose()}
      group.clear();paint.dispose();garden.dispose();tileCache.clear()
    }
  }
}
