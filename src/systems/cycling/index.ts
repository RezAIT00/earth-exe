import {
  DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere, Vector3,
} from 'three'
import type { Context, Frame, System } from '../../core/types'
import type { Site } from '../streets/layout'
import { bicycle } from './bicycle'
import { tau, wheel } from './builder'
import { parking, pose, finishes, type Parked } from './parking'
import { commuters } from './rider'
import { circuits, locate } from './routes'
import { surfaces } from './surface'

// Two instanced bicycle levels and one instanced human rig. Only the nearest
// level and rider enter the directional shadow pass, at most five draws total.
export default function cycling(ctx:Context):System {
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const low=ctx.mobile||ctx.tier==='low',group=new Group()
  group.name='Cycling'
  const streets=ctx.root.getObjectByName('streets')
  const racks=streets?.getObjectByName('streets/rack') as InstancedMesh|undefined
  const parked=parking(ctx,(streets?.userData.sites??[]) as Site[])
  const routes=circuits(ctx.city).map(route=>({route,stop:false,p:{...route.points[0]}}))
  const people=commuters(group,low,ctx.detail)
  const {paint,depth,conditions}=surfaces()
  const mat=new Matrix4(), tilt=new Matrix4(), frustum=new Frustum(), vp=new Matrix4()
  const sphere=new Sphere(new Vector3(),1.56)
  const camera=ctx.camera
  function batch(fine:boolean,max:number) {
    const geo=bicycle(fine)
    const drive=new InstancedBufferAttribute(new Float32Array(max*4),4).setUsage(DynamicDrawUsage)
    const lacquer=new InstancedBufferAttribute(new Float32Array(max*3),3).setUsage(DynamicDrawUsage)
    const mount=new InstancedBufferAttribute(new Float32Array(max*3),3).setUsage(DynamicDrawUsage)
    geo.setAttribute('drive',drive)
    geo.setAttribute('lacquer',lacquer)
    geo.setAttribute('mount',mount)
    const mesh=new InstancedMesh(geo,paint,max)
    mesh.name=fine?'cycling/near':'cycling/street'
    mesh.renderOrder=1
    mesh.count=0
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.castShadow=fine
    mesh.receiveShadow=true
    mesh.customDepthMaterial=depth
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    group.add(mesh)
    function flush() {
      mesh.visible=mesh.count>0
      if(!mesh.visible)return
      for(const attr of [mesh.instanceMatrix,drive,lacquer,mount]) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,attr.itemSize*mesh.count)
        attr.needsUpdate=true
      }
    }
    return {max,mesh,drive,lacquer,mount,flush}
  }
  const near=batch(true,low?1:4),mid=batch(false,low?5:11)
  const limit=low?58:89, detail=low?8:18
  const queue:Parked[]=[]
  const covered:Site[]=[]
  const position=camera.position
  ctx.root.add(group)
  function distance(x:number,y:number,z:number) {
    sphere.center.set(x,y+.71,z)
    const d=sphere.center.distanceToSquared(position)
    return d<=limit*limit && frustum.intersectsSphere(sphere) ? d : Infinity
  }
  function hasRack(b:Parked) {
    if(!racks||b.motion)return true
    if(!racks.visible||!streets?.visible)return false
    const data=racks.instanceMatrix.array
    for(let i=0;i<racks.count;i++) {
      if(Math.abs(data[16*i+12]-b.rack.x)<.02 && Math.abs(data[16*i+14]-b.rack.z)<.02)return true
    }
    return false
  }
  function pick(d:number) {
    if(d<detail*detail&&near.mesh.count<near.max)return near
    if(mid.mesh.count<mid.max)return mid
  }
  function update(f:Frame) {
    near.mesh.count=mid.mesh.count=0
    people.begin()
    group.visible=f.mode!=='globe'&&position.y<limit
    if(!group.visible)return
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    conditions.set(f.storm??0,Math.max(0,1-f.daylight*1.8))
    for(const rider of routes) {
      const {route,p}=rider
      if(rider.stop)continue
      locate(route,f.time,p)
      const d=distance(p.x,.025,p.z)
      if(!Number.isFinite(d))continue
      if(ctx.groundDamage?.(p.x,p.z)!==undefined||ctx.waterHeight(p.x,p.z)>.09)continue
      const target=pick(d)
      if(!target)continue
      const angle=(p.s/4.38*tau)%tau
      mat.makeRotationY(Math.atan2(p.dx,p.dz)).multiply(tilt.makeRotationZ(p.bank)).setPosition(p.x,.026,p.z)
      if(!people.add(mat,route.id,angle))continue
      const i=target.mesh.count++, color=finishes[(route.id*3+6)%finishes.length]
      target.mesh.setMatrixAt(i,mat)
      target.drive.setXYZW(i,(p.s/wheel)%tau,angle,2,0)
      target.lacquer.setXYZ(i,color.r,color.g,color.b)
      target.mount.setXYZ(i,0,0,0)
    }
    queue.length=covered.length=0
    for (const bike of parked.bikes) {
      if(bike.gone)continue
      if((bike.x-position.x)**2+(bike.z-position.z)**2>(limit+(bike.motion?41:1))**2)continue
      const at=bike.motion?pose(mat,bike,f.time,ctx).elements:bike.base.elements
      const d=distance(at[12],at[13],at[14])
      if(!Number.isFinite(d)||!hasRack(bike)||ctx.waterHeight(at[12],at[14])>at[13]+.7)continue
      bike.distance=d
      queue.push(bike)
    }
    queue.sort((a,b)=>a.distance-b.distance)
    for(const bike of queue) {
      const target=pick(bike.distance)
      if(!target)break
      const i=target.mesh.count++,c=bike.color
      target.mesh.setMatrixAt(i,pose(mat,bike,f.time,ctx))
      target.drive.setXYZW(i,bike.crank*1.39,bike.crank,bike.option,Math.min(.8,bike.damage*.29))
      target.lacquer.setXYZ(i,c.r,c.g,c.b)
      const {rack}=bike, dx=rack.x-bike.x, dz=rack.z-bike.z
      const cos=Math.cos(rack.yaw), sin=Math.sin(rack.yaw)
      const first=target===near&&!bike.motion&&!covered.includes(rack)
      if(first)covered.push(rack)
      target.mount.setXYZ(i,dx*cos-dz*sin,dx*sin+dz*cos,first?1:0)
    }
    near.flush();mid.flush();people.flush()
  }
  update(ctx.frame)
  return {
    update,
    onEvent(e) {
      if(e.kind==='ui'&&e.action==='reset') {
        parked.reset()
        for(const rider of routes)rider.stop=false
      }
      if(e.kind!=='hit')return
      parked.hit(e.hit)
      for(const rider of routes) {
        if(rider.stop)continue
        const {x,z}=locate(rider.route,ctx.frame.time,rider.p)
        const h=e.hit
        if(h.energy>.16 && (x-h.x)**2+(z-h.z)**2<h.radius*h.radius)rider.stop=true
      }
    },
    dispose(){
      group.removeFromParent()
      people.dispose()
      parked.dispose()
      for(const b of [near,mid]) { b.mesh.dispose(); b.mesh.geometry.dispose() }
      paint.dispose();depth.dispose()
      group.clear()
    },
  }
}
