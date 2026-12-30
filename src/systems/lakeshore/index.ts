import * as T from 'three'
import type { Context, System, Frame, SimEvent } from '../../core/types'
import { beachStrips } from './sites'
import { palette } from './materials'
import { beach } from './beach'
import { Motion } from './motion'
import { Builder } from './batch'
import { equipment } from './gear'
import { riprap } from './riprap'
import { timberwork } from './timber'
import { dunes } from './dunes'
import { surfaceCulling } from '../../core/surfaceCulling'
import { contactShade } from './contacts'

export default function create(ctx:Context):System {
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const low=ctx.mobile||ctx.tier==='low'
  const strips=beachStrips(ctx.city,low)
  if(!strips.length)return {dispose(){}}
  const root=new T.Group()
  root.name='Lakeshore'
  const mats=palette(ctx,low)
  const coast=beach(ctx,strips,mats,low)
  root.add(coast.sand,coast.wash)
  const motion=new Motion(ctx,strips)
  const furnishings=new Builder(low)
  equipment(furnishings,motion)
  const finish=mats.standard('fittings')
  const stone=mats.standard('stone')
  const rocks=riprap(motion,stone,low)
  root.add(...rocks.meshes)
  const timber=new Builder(low)
  timberwork(timber,motion)
  const grass=dunes(motion,timber,mats,low)
  root.add(grass.mesh)
  const batches=[furnishings.bake('beach equipment',finish),timber.bake('weathered timber',finish),
    contactShade(motion,low)]
  for(const batch of batches)root.add(batch.mesh)
  ctx.root.add(root)
  let dead=false,refresh=true
  const frustum=new T.Frustum(),view=new T.Matrix4()
  const coastCull=surfaceCulling(ctx.camera,[coast.sand.geometry],54,28)
  // The shoreline bends sharply. A single box encloses land well inland,
  // including most of the forest trails. Use short sections and also keep
  // thrown equipment visible until it lands.
  const zones=new Map<number,T.Box3>(),point=new T.Vector3()
  function include(x:number,z:number){
    const key=Math.floor(z/62)
    let zone=zones.get(key)
    if(!zone){zone=new T.Box3();zones.set(key,zone)}
    zone.expandByPoint(point.set(x,0,z))
  }
  for(const s of strips)for(const r of s.rows){include(r.west,r.z);include(r.east,r.z)}
  for(const b of motion.bodies)include(b.x,b.z)
  const bounds=Array.from(zones.values())
  for(const box of bounds)box.expandByVector(new T.Vector3(22,18,22))
  function update(frame:Frame){
    const camera=ctx.camera
    view.compose(camera.position,camera.quaternion,camera.scale).invert().premultiply(camera.projectionMatrix)
    frustum.setFromProjectionMatrix(view)
    root.visible=frame.mode!=='globe'&&(motion.active.length>0||bounds.some(box=>frustum.intersectsBox(box)))
    if(!root.visible)return
    coastCull()
    const u=mats.uniforms
    u.seconds.value=frame.time
    u.uStorm.value=frame.storm??0
    u.uDay.value=frame.daylight
    u.uSun.value.copy(frame.sun)
    u.uWind.value.copy(frame.wind).multiplyScalar(frame.reducedMotion?.18:1)
    motion.advance()
    for(const batch of batches)batch.update(ctx.camera.position)
    rocks.update(ctx.camera.position,refresh||motion.bodies.some(b=>b.dirty))
    grass.update(ctx.camera.position,refresh)
    refresh=false
    for(const b of motion.bodies)b.dirty=false
  }
  function onEvent(e:SimEvent){
    if(e.kind==='hit'){
      mats.strike(e.hit)
      motion.hit(e.hit)
      if(e.hit.type==='meteor'||(e.hit.type==='atomic'&&!e.hit.innerRadius))refresh=true
    }
    if(e.kind==='ui'&&e.action==='reset'){mats.reset();motion.reset();refresh=true}
  }
  update(ctx.frame)
  return {update,onEvent,dispose(){
    if(dead)return
    dead=true
    root.removeFromParent()
    for(const batch of batches)batch.dispose()
    finish.dispose()
    grass.dispose()
    rocks.dispose()
    stone.dispose()
    motion.dispose()
    coast.dispose()
    mats.dispose()
  }}
}
