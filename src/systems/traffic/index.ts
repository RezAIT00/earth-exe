import {
  BufferGeometry, DynamicDrawUsage, Euler, Float32BufferAttribute, Frustum, Group,
  InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere,
} from 'three'
import type { Context, Frame, System } from '../../core/types'
import { clamp } from '../../core/math'
import { Traffic, fleet } from './simulation'
import type { Model } from './simulation'
import { materials } from './materials'
import { passenger } from './passenger'
import { commercial } from './commercial'

interface Batch {
  mesh:InstancedMesh
  model:Model
  coat:InstancedBufferAttribute
  motion:InstancedBufferAttribute
  ride?:InstancedBufferAttribute
}
const medium:Record<Model,Model>={
  sedan:'sedan',compact:'sedan',taxi:'taxi',suv:'suv',patrol:'suv',truck:'truck',ambulance:'truck',bus:'bus'
}
const attr=(count:number)=>new InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(DynamicDrawUsage)
function updateBuffer(a:InstancedBufferAttribute,n:number) {
  a.clearUpdateRanges()
  a.addUpdateRange(0,n*a.itemSize)
  a.needsUpdate=true
}

/** All visible vehicles share at most eight street, five middle and two aerial
 * mesh submissions. A single separate batch handles contact and light spill. */
export default function create(ctx:Context):System {
  const sim=new Traffic(ctx)
  if (!sim.cars.length) return {dispose(){}}
  const low=ctx.tier==='low' || ctx.mobile
  const nearLimit=low ? 4 : 9, midLimit=low ? 35 : 82
  const nearRadius=low ? 19 : 33, midRadius=low ? 84 : 144
  const group=new Group()
  group.name='Moving traffic'
  const kit=materials(ctx.city.map.id)
  const {shell,hero,contact,night,wet}=kit
  const batches:Batch[]=[]
  const lod:Record<Model,Batch>[]=[]
  for (const quality of [0,1,2] as const) {
    const lookup={} as Record<Model,Batch>
    lod.push(lookup)
    for (const m of Object.keys(fleet) as Model[]) {
      const model=quality===0?m:quality===1?medium[m]:(fleet[m].l>6?'truck':'sedan')
      if (lookup[model]) { lookup[m]=lookup[model]; continue }
      const count=quality===0?nearLimit:quality===1?midLimit:sim.cars.length
      const geometry=(fleet[model].l>6?commercial:passenger)(model,quality)
      const coat=attr(count), motion=attr(count)
      geometry.setAttribute('coat',coat)
      geometry.setAttribute('motion',motion)
      const ride=quality===0?attr(count):undefined
      if (ride) geometry.setAttribute('ride',ride)
      const mesh=new InstancedMesh(geometry,quality===0?hero:shell,count)
      mesh.name='Traffic '+model+' LOD '+quality
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      mesh.count=0
      mesh.receiveShadow=true
      if (quality===0) mesh.renderOrder=-4
      mesh.frustumCulled=false
      mesh.raycast=()=>{}
      group.add(mesh)
      const batch={mesh,model,coat,motion,ride}
      lookup[m]=lookup[model]=batch
      batches.push(batch)
    }
  }
  const road=new BufferGeometry()
  road.setAttribute('position',new Float32BufferAttribute([-1.13,0,2.04,1.13,0,2.04,1.13,0,-1.18,-1.13,0,-1.18],3))
  road.setIndex([0,1,2,0,2,3])
  const spill=attr(sim.cars.length)
  road.setAttribute('spill',spill)
  const patches=attr(sim.cars.length)
  road.setAttribute('patches',patches)
  // The streamed street meshes have slightly different wheelbases. Keep the
  // four tyre contact centres on the driveway under the visible axles, even
  // when a detailed mesh replaces the stock shell after the first frame.
  const parkingAxles=new WeakMap<BufferGeometry,{rear:number;front:number}>()
  function groundParking(mesh:InstancedMesh,pad:number,length:number,track:number){
    const geometry=mesh.geometry
    let pair=parkingAxles.get(geometry)
    if(!pair){
      const axle=geometry.getAttribute('axle')
      let rear=0,front=0
      for(let i=0;i<axle.count && !(rear && front);i++){
        if(axle.getX(i)>=0)continue // wheel pivots are below the body origin
        const z=axle.getY(i)/length
        if(z<0)rear=-z
        else if(z>0)front=z
      }
      pair={rear,front}
      parkingAxles.set(geometry,pair)
    }
    patches.setXYZW(pad,pair.rear,pair.front,track,track)
  }
  const pads=new InstancedMesh(road,contact,sim.cars.length)
  pads.name='Traffic contact'
  pads.renderOrder=-5
  pads.instanceMatrix.setUsage(DynamicDrawUsage)
  pads.count=0
  pads.frustumCulled=false
  pads.raycast=()=>{}
  group.add(pads)
  ctx.root.add(group)
  const volume=new Frustum(), view=new Matrix4(), matrix=new Matrix4(), sphere=new Sphere()
  const orient=new Euler(0,0,0,'YXZ')
  const order=new Int32Array(sim.cars.length)
  const distances=new Float64Array(sim.cars.length)
  const byDistance=(a:number,b:number)=>distances[a]-distances[b]
  let height=ctx.canvas?.height || 800
  function update(frame:Frame) {
    group.visible=frame.mode!=='globe'
    if (!group.visible) return
    const camera=ctx.camera, eye=camera.position
    wet.value=clamp(frame.storm??0,0,1)
    night.value=clamp((0.74-frame.daylight)*1.58+wet.value*.39,0,1)
    for (const b of batches) b.mesh.count=0
    pads.count=0
    camera.updateMatrixWorld()
    volume.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    let closeCount=0,farStart=order.length
    const focal=Math.max(460,height*.5*camera.projectionMatrix.elements[5])
    const limit=frame.mode==='street'?(low?365:610):Math.max(eye.y+315,Math.min(low?1380:2230,focal*(low?1.56:1.94)))
    for (let i=0;i<sim.cars.length;i++) {
      const car=sim.cars[i]
      if (car.lost) continue
      const {x,y,z,size}=car
      const dist=(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2
      const reach=(car.loose || size.l>6)?1.33:1
      if (dist>limit*limit*reach*reach) continue
      sphere.center.set(x,y,z)
      sphere.radius=size.l*0.68
      if (!volume.intersectsSphere(sphere)) continue
      const mid=midRadius*(car.lod===1?1.09:1)
      distances[i]=dist
      if(dist<mid*mid) order[closeCount++]=i
      else order[--farStart]=i
    }
    // Rank only the local set. Submit near vehicles back-to-front, including
    // their transparent glass, and never displace a close taxi by creation ID.
    if(closeCount>1)order.subarray(0,closeCount).sort(byDistance)
    for(let k=order.length-1;k>=0;k--){
      if(k<farStart && k>=closeCount) k=closeCount-1
      if(k<0)break
      const i=order[k],car=sim.cars[i],dist=distances[i]
      const {x,y,z,size}=car
      const near=nearRadius*(car.lod===0?1.11:1)
      car.lod=k<closeCount && k<nearLimit && dist<near*near?0:k<closeCount && k<midLimit?1:2
      const batch=lod[car.lod][car.model], index=batch.mesh.count++
      const proxy=fleet[batch.model]
      // Only sprung bodywork leans at street range. On impact the entire
      // assembly returns to the rigid pose computed by the debris solver.
      const grounded=!!batch.ride && !car.loose
      if (batch.ride) batch.ride.setXYZW(index,car.pitch,car.roll,car.steer,grounded?size.tire:0)
      matrix.makeRotationFromEuler(orient.set(grounded?0:car.pitch,car.yaw,grounded?0:car.roll,'YXZ'))
      const e=matrix.elements
      if (batch.model!==car.model) for (let k=0;k<3;k++) {
        e[k]*=size.w/proxy.w
        e[4+k]*=size.h/proxy.h
        e[8+k]*=size.l/proxy.l
      }
      matrix.setPosition(x,grounded?y-.022:y,z)
      batch.mesh.setMatrixAt(index,matrix)
      batch.coat.setXYZW(index,car.color.r,car.color.g,car.color.b,car.parked?-1:car.brake)
      const rescue=car.model==='patrol' || car.model==='ambulance'
      let beacon=0
      if (rescue) {
        const t=(frame.time*1.36+car.id*0.173)%1
        const light=frame.reducedMotion ? 0.25 : (t%0.25<0.148 ? 1 : 0.013)
        beacon=(t<0.5 ? 1 : -1)*light
      }
      const hazard=(car.loose || car.fear>0) && (frame.time*1.42+car.id*0.27)%1<0.49
      batch.motion.setXYZW(index,car.charred>0?-car.charred:car.wheel,car.damage,car.model==='taxi'?2:beacon,(hazard?1:0)+(car.id%4)/8)
      if (car.flooded || y>size.h*0.5+3.1 || y<0 || car.loose && ctx.groundDamage?.(x,z)!==undefined || dist>(low?440:790)**2) continue
      const pad=pads.count++, w=size.w,l=size.l
      const dx=car.dx,dz=car.dz
      // A parked car may sit on elevated paving. Detached cars still cast
      // their fading shadow at road level, independently of their flight.
      const padY=car.parked?y-size.h*.5+.011:.043
      matrix.set(dz*w,0,dx*l,x,0,1,0,padY,-dx*w,0,dz*l,z,0,0,0,1)
      pads.setMatrixAt(pad,matrix)
      spill.setXYZW(pad,car.parked?1:clamp(1-(y-size.h*0.5-0.055)/3,0,1),car.parked?0:1-car.damage,car.brake,beacon)
      const bus=car.model==='bus', truck=l>6 && !bus
      const rear=bus?3.225/l:truck?.28:car.model==='compact'||car.model==='suv'||car.model==='patrol'?.3185:.2975
      const front=bus?3.468/l:truck?.5-.939/l:car.model==='compact'?.3055:rear>.31?.309:.298
      const track=l>6?.455:.418
      if(padY>.16 && batch.ride)groundParking(batch.mesh,pad,l,track)
      else patches.setXYZW(pad,rear,front,track,truck?.395:track)
    }
    for (const {mesh,coat,motion,ride} of batches) {
      mesh.visible=mesh.count>0
      if (!mesh.visible) continue
      updateBuffer(mesh.instanceMatrix,mesh.count)
      updateBuffer(coat,mesh.count)
      updateBuffer(motion,mesh.count)
      if (ride) updateBuffer(ride,mesh.count)
    }
    pads.visible=pads.count>0
    if (pads.visible) {
      updateBuffer(pads.instanceMatrix,pads.count)
      updateBuffer(spill,pads.count)
      updateBuffer(patches,pads.count)
    }
  }
  update(ctx.frame)
  return {
    step:sim.step,
    onEvent:sim.onEvent,
    resize(_w,h,ratio){height=h*ratio},
    update,
    dispose() {
      group.removeFromParent()
      for (const {mesh} of batches) { mesh.geometry.dispose(); mesh.dispose() }
      road.dispose(); pads.dispose()
      kit.dispose()
      group.clear()
    }
  }
}
