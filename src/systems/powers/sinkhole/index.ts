import { Frustum, Group, Matrix4, Mesh, Sphere, Vector3, type BufferGeometry } from 'three'
import type { Context, Disaster, Frame, System } from '../../../core/types'
import { saturate } from '../../../core/math'
import { collapse } from './collapse'
import { crown, excavation, fissures, shard } from './geometry'
import { scans, stone } from './surfaces'
import { opening } from './pulse'

function resources(low:boolean){
  const maps=scans(low),fragment=shard()
  return {maps,fragment,dispose(){maps.dispose();fragment.dispose()}}
}

function pit(ctx:Context,low:boolean,assets:ReturnType<typeof resources>,first:Disaster){
  const {material,state,neighbors}=stone(assets.maps,ctx.frame)
  const group=new Group()
  group.name='Sinkhole'
  group.visible=false
  ctx.root.add(group)
  const moving=collapse(assets.fragment,material,assets.maps.clouds,low)
  const batch=(name:string,geometry:BufferGeometry)=>{
    const mesh=new Mesh(geometry,material)
    mesh.name='Sinkhole | '+name
    mesh.receiveShadow=true
    mesh.raycast=()=>{}
    group.add(mesh)
    return mesh
  }
  const wall=batch('wall and bed',excavation(first.seed,first.radius,low))
  const rim=batch('snapped utilities and overhangs',crown(first.seed,first.radius,low))
  const cracks=batch('undermined street',fissures(ctx,first,low))
  group.position.set(first.x,0,first.z)
  group.add(moving.mesh,moving.haze.mesh)
  let seed=first.seed,size=first.radius,current:Disaster|undefined,age=-1
  let quiet=false
  function replace(mesh:Mesh,geometry:BufferGeometry){
    mesh.geometry.dispose()
    mesh.geometry=geometry
  }
  return {
    group,
    update(d:Disaster,holes:Disaster[],frame:Frame){
      if(current!==d){
        const rebuild=d.seed!==seed||d.radius!==size
        if(rebuild){
          seed=d.seed;size=d.radius
          replace(wall,excavation(seed,size,low))
          replace(rim,crown(seed,size,low))
        }
        if(rebuild||group.position.x!==d.x||group.position.z!==d.z)replace(cracks,fissures(ctx,d,low))
        moving.reset(d)
        group.position.set(d.x,0,d.z)
        current=d
        age=-1
      }
      const radius=opening(d)
      let count=0
      for(let i=0;i<holes.length;i++){
        const other=holes[i]
        if(d===other)continue
        const dx=other.x-d.x,dz=other.z-d.z,r=opening(other)
        const distance=Math.hypot(dx,dz)
        if(!r||distance>size*1.48+r)continue
        // A contained cut never reaches below the enclosing floor. Exact
        // duplicates would clip each other's entire lining, so keep the
        // newer one. Retain both records in case the older pit expires.
        if(radius>0&&distance+radius<=r&&(radius<r||i>holes.indexOf(d))){
          group.visible=false
          return
        }
        if(distance+r<=radius)continue
        neighbors[count++].set(dx,dz,r)
      }
      // Each retained hole has its own uniforms. Its neighbors can still
      // change after this event has left frame.disasters.
      state.set(radius,size,radius+size*.22*saturate(d.age/.46),count)
      moving.haze.light(frame)
      if(age===d.age&&quiet===frame.reducedMotion)return
      quiet=frame.reducedMotion
      age=d.age
      wall.visible=radius>0
      wall.scale.setScalar(radius/size)
      cracks.visible=age>0
      // Fixed utilities start below the uncut street. The outer pavement
      // tilts clear as the last few metres of supporting soil let go.
      rim.visible=radius>size*.78
      rim.position.y=-.31*saturate((1-radius/size)*7)
      moving.move(d,radius,frame)
    },
    dispose(){
      group.removeFromParent()
      moving.dispose()
      wall.geometry.dispose();rim.geometry.dispose();cracks.geometry.dispose()
      material.dispose()
    },
  }
}

export default function create(ctx:Context):System {
  const low=ctx.mobile||ctx.tier==='low'
  const holes:Disaster[]=[],slots=new Array<ReturnType<typeof pit>|undefined>(4)
  let assets:ReturnType<typeof resources>|undefined
  const cull=new Frustum(),transform=new Matrix4(),one=new Vector3(1,1,1),bound=new Sphere()
  return {
    onEvent(event){
      if(event.kind==='ui'&&event.action==='reset'){
        holes.length=0
        for(const slot of slots)if(slot)slot.group.visible=false
      }
      if(event.kind!=='start'||event.disaster.type!=='sinkhole')return
      // Evict at START, including the interval when opening() is zero.
      // Matching the terrain history here prevents a still-active fifth
      // disaster from resurrecting a hole the ground no longer cuts.
      if(holes.length===4){
        holes.shift()
        const oldest=slots.shift()
        if(oldest)oldest.group.visible=false
        slots.push(oldest)
      }
      holes.push(event.disaster)
    },
    update(frame){
      if(!holes.length)return
      const camera=ctx.camera
      transform.compose(camera.position,camera.quaternion,one).invert().premultiply(camera.projectionMatrix)
      cull.setFromProjectionMatrix(transform)
      for(let i=0;i<holes.length;i++){
        const d=holes[i]
        bound.center.set(d.x,0,d.z)
        bound.radius=d.radius*1.55
        const visible=frame.mode!=='globe'&&cull.intersectsSphere(bound)
        if(!visible){
          const hidden=slots[i]
          if(hidden)hidden.group.visible=false
          continue
        }
        assets??=resources(low)
        const slot=slots[i]??=pit(ctx,low,assets,d)
        slot.group.visible=true
        slot.update(d,holes,frame)
      }
    },
    dispose(){
      for(const slot of slots)slot?.dispose()
      slots.length=holes.length=0
      assets?.dispose()
      assets=undefined
    },
  }
}
