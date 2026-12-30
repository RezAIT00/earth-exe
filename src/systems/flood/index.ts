import type { Context, Disaster, SimEvent, System } from '../../core/types'
import { clamp } from '../../core/math'
import { impactDuration } from '../water/surface'
import { discharge, rupture } from '../powers/geyser/pulse'
import { FloodField } from './solver'
import { surface } from './surface'
import { Terrain } from './terrain'

interface Ring {x:number;z:number;size:number;start:number;duration:number}

// Install after water and before traffic. The crest, harbour and splash geometry
// retain their own analytic height contract. Everyone querying Context sees
// the highest free surface, including residual water long after a disaster.
export default function flood(ctx:Context):System {
  const low=ctx.mobile || ctx.tier==='low'
  const grid=new Terrain(ctx.city,low)
  const display=surface(ctx,grid,low)
  const previous=ctx.waterHeight
  const rings:Ring[]=[]
  const interval=low?6:4
  const lastSample=new WeakMap<Disaster,number>()
  const vents:Disaster[]=[]
  let field:FloodField|undefined
  let ticks=0,wallTicks=0,dirtyBed=false,disposed=false

  function height(x:number,z:number) {
    const sea=previous.call(ctx,x,z)
    return field?.count ? display.sample(x,z,(ticks+1)/interval,sea) : sea
  }
  const priorFlow=ctx.floodFlow
  function flow(x:number,z:number,out:{x:number;z:number}) {
    out.x=out.z=0
    return field?.count ? field.flow(x,z,out) : 0
  }
  ctx.floodFlow=flow
  ctx.waterHeight=height

  function reset() {
    field=undefined
    ticks=wallTicks=rings.length=0
    dirtyBed=false
    vents.length=0
    grid.refreshWalls()
    grid.refreshBed(undefined)
    display.reset()
  }

  function onEvent(e:SimEvent) {
    if (disposed) return
    if (e.kind==='ui' && e.action==='reset') {reset();return}
    if(e.kind==='hit'&&e.hit.type==='quake')dirtyBed=true
    if(e.kind==='start'&&(e.disaster.type==='sinkhole'||e.disaster.type==='volcano')){
      // A new slot can evict a distant, persistent landform.
      dirtyBed=true
      if(e.disaster.type==='volcano')vents.push(e.disaster)
    }
    if (e.kind==='hit' && (e.hit.type==='meteor'||(e.hit.type==='atomic'&&!e.hit.innerRadius))) {
      const {x,y,z,energy}=e.hit
      const radius=e.hit.reach??e.hit.radius
      dirtyBed=true
      const size=clamp(radius*.63,25,208)
      if (ctx.city.waterAt(x,z) && y<=previous.call(ctx,x,z)+Math.max(4,size*.11)) {
        if (rings.length>=8) rings.shift()
        rings.push({x,z,size,start:ctx.frame.time,duration:impactDuration(size)})
      }
      if (field?.count && y<height(x,z)+size*.18) field.kick(x,z,size,Math.min(18,energy*5))
    } else if(e.kind==='plunge'){
      if(rings.length>=8)rings.shift()
      rings.push({x:e.x,z:e.z,size:e.size,start:ctx.frame.time,duration:impactDuration(e.size)})
      if(field?.count)field.kick(e.x,e.z,e.size,e.force*6)
    } else if ((e.kind==='settle' || e.kind==='vehicle') && field?.count && e.force>.2) {
      if(e.y>height(e.x,e.z)+3) return
      const size=e.kind==='vehicle'?grid.spacing*1.7:clamp(.63*Math.sqrt(e.b.w*e.b.d),10,55)
      field.kick(e.x,e.z,size,Math.min(12,e.force*(e.kind==='vehicle'?2:5)))
    }
  }

  function step(dt:number) {
    if (disposed || dt<=0 || ctx.frame.paused) return
    const {disasters,time}=ctx.frame
    // Expired vents are kept for the most recent three sites. Remove an
    // older cone from the bed even if the water returns much later.
    while(vents.length>3 && vents[0].age>=vents[0].duration){
      dirtyBed=true
      vents.shift()
    }
    if (!field?.count && !rings.length && !disasters.some(d=>d.type==='wave'||d.type==='geyser')){
      // A cone or pit may finish growing between two quite separate surges.
      if(!dirtyBed&&disasters.some(d=>d.type==='sinkhole'||d.type==='volcano'))dirtyBed=true
      return
    }
    if (++ticks<interval) return
    ticks=0
    if (!field) field=new FloodField(grid)
    if(dirtyBed)grid.refreshBed(ctx.groundDamage)
    for(const d of disasters){
      if(d.type!=='sinkhole'&&d.type!=='volcano')continue
      const end=d.type==='sinkhole'?370/60:15.52
      const at=lastSample.get(d)??-1
      if(dirtyBed)lastSample.set(d,d.age)
      else if(at<end && (d.age>=end || d.age-at>=(low?.24:.17))){
        grid.refreshArea(ctx.groundDamage,d.ox,d.oz,d.radius*(d.type==='sinkhole'?1:1.18))
        lastSample.set(d,d.age)
      }
    }
    dirtyBed=false
    if (wallTicks<=0) {
      if (grid.refreshWalls()) display.walls()
      wallTicks=low?4:5
    }
    wallTicks--
    for (const d of disasters){
      if (d.type==='wave')field.surge(d)
      if (d.type==='geyser'){
        const flow=discharge(d.age-rupture/60)
        if(flow>0)field.jet(d.x,d.z,d.radius,flow*d.strength,dt*interval)
      }
    }
    for (let j=rings.length-1;j>=0;j--) {
      const r=rings[j], t=(time-r.start)/r.duration
      if (t>=1 || .088*r.size*(1-t)**2<1.9) rings.splice(j,1)
      else field.overtopping(r.x,r.z,r.size,t)
    }
    if (field.count) {
      field.step(dt*interval)
      display.capture(field)
    }
  }

  return {
    step,onEvent,
    update(frame) {if (!disposed) display.update(frame,(ticks+1)/interval)},
    dispose() {
      if (disposed) return
      disposed=true
      if (ctx.waterHeight===height) ctx.waterHeight=previous
      if (ctx.floodFlow===flow) ctx.floodFlow=priorFlow
      field=undefined
      rings.length=0
      display.dispose()
    }
  }
}
