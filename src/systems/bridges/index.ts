import { Group, Raycaster, Vector3, type Intersection, type Mesh } from 'three'
import type { Context, System } from '../../core/types'
import { Batch } from './model'
import { surfaceKit, strands } from './material'
import {towerBridge,towerDeck} from './thames'
import { crossings, grade, river,towerCrossing } from './sites'
import { suspension, type SuspensionModel } from './span'
import { bascule } from './river'
import {bahar,baharDeck,hasBahar} from './bahar'
import {hasSkyway,skyway} from './skyway'
import { deckTraffic } from './traffic'
import type { Member } from './motion'

export { prepareBridges, bridgeWaterMask } from './sites'

export default function createBridges(ctx:Context):System {
  const id=ctx.city.map.id
  const sites=crossings[id]||[]
  const thames=towerCrossing(ctx.city.map)
  const market=hasBahar(ctx.city)
  const grove=hasSkyway(ctx.city)
  if(!sites.length&&!thames&&!market&&!grove&&id!=='chicago')return {dispose(){}}
  const low=ctx.tier==='low'||ctx.mobile
  const kit=surfaceKit(low)
  const root=new Group()
  root.name='River crossings'
  ctx.root.add(root)
  const structures:Mesh[]=[],details:Mesh[]=[],members:Member[]=[],spans:SuspensionModel[]=[]
  const wireKit=strands(kit.dark)
  const wires:Mesh[]=[]
  const body=new Batch(),fine=new Batch(),wire=new Batch()
  const flush=()=>{
    if(!fine.count)return
    const mesh=fine.build('Railings, gussets and hardware',kit.material)
    mesh.castShadow=false
    mesh.visible=false
    root.add(mesh)
    details.push(mesh)
  }
  const complete=(label:string)=>{
    flush()
    if(!body.count)return
    const mesh=body.build(label,kit.material)
    mesh.userData.harborReflection=true
    root.add(mesh)
    structures.push(mesh)
  }
  for(const site of sites){
    const span=suspension(body,fine,site,low,flush,wire)
    const stays=wire.build('Suspenders and diagonal stays',wireKit.material)
    stays.castShadow=stays.receiveShadow=false
    stays.renderOrder=2
    root.add(stays)
    wires.push(stays)
    spans.push(span)
    members.push(...span.towers,...span.members)
    complete(site.style==='brooklyn'?'Brooklyn Bridge':site.style==='manhattan'?'Manhattan Bridge':'Bay Bridge | west crossing')
  }
  let detach:(()=>void)|undefined
  if(thames){
    const span=towerBridge(body,fine,thames,low)
    spans.push(span)
    members.push(...span.towers,...span.members)
    complete('Tower Bridge')
    detach=towerDeck(ctx,span)
  }
  if(id==='chicago'){
    for(let i=0;i<river.length;i++){
      members.push(...bascule(body,fine,river[i],low))
      flush()
      if(i===1 || i===7 || i===9 || i===13 || i===river.length-1)complete('Chicago River | bascule bridges')
    }
  }
  if(market){
    const arches=bahar(body,fine,low)
    members.push(...arches)
    detach=baharDeck(ctx,arches)
    complete('Souk Al Bahar Bridge')
  }
  const garden=grove?skyway(ctx,body,fine,low):undefined
  if(garden){
    members.push(...garden.sections)
    detach=garden.detach
    complete('OCBC Skyway')
    // A bay reflection should not have to draw this inland pedestrian deck.
    structures.at(-1)!.userData.harborReflection=false
  }
  if(!detach&&(sites.length||id==='chicago')){
    // Keep the walk and impact heights on the same physical deck as the
    // drawbridge leaves and suspended road sections. Gaps expose the river.
    const prior=ctx.walkSurface
    const landing=(x:number,z:number)=>{
      for(const {site:b,members:panels} of spans){
        const w=Math.abs((z-b.z)*b.dx-(x-b.x)*b.dz)
        if(w>b.width*.5)continue
        const s=(x-b.x)*b.dx+(z-b.z)*b.dz
        if(s<b.start||s>b.end)continue
        for(const part of panels)if(Math.abs(s-part.station)<=part.length*.5+.0001&&part.failed)return prior?.(x,z)
        return grade(b,s)+.025
      }
      if(id==='chicago')for(const part of members){
        const b=part.axis
        const w=Math.abs((z-b.z)*b.dx-(x-b.x)*b.dz)
        if(w>part.width*.5||part.failed)continue
        if(Math.abs((x-b.x)*b.dx+(z-b.z)*b.dz-part.station)>part.length*.5)continue
        const sidewalk=part.width>26?3:2.3
        return w>part.width*.5-sidewalk?.242:.075
      }
      return prior?.(x,z)
    }
    ctx.walkSurface=landing
    detach=()=>{if(ctx.walkSurface===landing)ctx.walkSurface=prior}
  }
  const cars=spans.length?deckTraffic(root,spans,low,kit.dark):undefined
  // Keep the ground system's crater-aware surface. A ray that passes through
  // a pointed arch or between individual cables continues toward the shore.
  const prior=ctx.city.impactSurface
  const caster=new Raycaster(),hits:Intersection[]=[]
  const pick:NonNullable<typeof prior>=(ray,max)=>{
    let nearest=prior?.(ray,max)
    caster.ray.copy(ray)
    caster.far=Math.min(max,nearest??max)
    for(const mesh of structures){
      if(!ray.intersectsBox(mesh.geometry.boundingBox!))continue
      mesh.raycast(caster,hits)
      for(const hit of hits)if(hit.distance<caster.far)nearest=caster.far=hit.distance
      hits.length=0
    }
    return nearest
  }
  ctx.city.impactSurface=pick
  const closest=new Vector3()
  let splashAfter=0
  return {
    update(f) {
      kit.dark.value=Math.max(1-f.daylight,(f.storm??0)*.38)
      kit.wet.value=f.storm??0
      kit.clock.value=f.time
      wireKit.height.value=ctx.canvas.height||720
      for(const mesh of details){
        const box=mesh.geometry.boundingBox!
        box.clampPoint(ctx.camera.position,closest)
        const range=mesh.visible?242:212
        mesh.visible=closest.distanceToSquared(ctx.camera.position)<range*range
      }
      for(const part of members)if(part.failed)part.update(f.time)
      cars?.update(f.time,ctx.camera.position)
    },
    step(dt){
      const now=ctx.frame.time
      for(const part of members)if(part.failed&&part.entersWater(now)&&now>=splashAfter&&ctx.city.waterAt(part.x,part.z)){
        // Coalesce simultaneous girder impacts into one audible splash.
        splashAfter=now+.123
        const size=part.kind==='tower'?43:part.kind==='span'?18:10
        ctx.emit({kind:'plunge',x:part.x,y:-1.8,z:part.z,size,force:size/28,
          seed:Math.imul(Math.floor(part.x*73+part.z*136),397),tick:Math.round(now/dt)})
      }
    },
    onEvent(e) {
      if(e.kind==='ui'&&e.action==='reset'){
        splashAfter=0
        for(const part of members)part.reset()
      }
      garden?.release(e)
      if(e.kind!=='hit')return
      const t=ctx.frame.time
      for(const part of members)part.hit(e.hit,t)
      for(const span of spans)for(const tower of span.towers){
        if(!tower.failed)continue
        for(const part of span.members){
          const dist=Math.abs(part.station-tower.station)
          const reach=span.site.style==='tower'?(tower.y<20?73:100):200
          if(dist<reach)part.breakAt(t+.18+dist*.006,e.hit.seed)
        }
      }
    },
    dispose() {
      if(ctx.city.impactSurface===pick)ctx.city.impactSurface=prior
      detach?.()
      root.removeFromParent()
      for(const mesh of [...structures,...details,...wires])mesh.geometry.dispose()
      wireKit.material.dispose()
      cars?.dispose()
      kit.dispose()
      members.length=structures.length=details.length=spans.length=0
    },
  }
}
