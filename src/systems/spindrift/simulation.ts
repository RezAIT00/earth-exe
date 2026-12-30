import { clamp, rng } from '../../core/math'
import type { Context, Disaster, Section, SimEvent, XZ } from '../../core/types'
import { sweep, type Jet, type Source } from './contacts'

export interface Burst extends Jet {
  start:number; life:number; score:number
}
interface Falling {
  s:Section; plan:XZ[]; width:number; seed:number; previous:number
}
interface Drop {
  jet:Jet; start:number; vx:number; vy:number; vz:number
}

// The same closed form as the sheet shader. A packet approaches wind speed
// exponentially under drag, with terminal vertical speed -g / drag.
export const drag=.31
export const gravity=9.81
export const radial=(source:Source)=>source==='vehicle'||source==='slab'||source==='return'

export function simulation(ctx:Context, low:boolean) {
  const capacity=low?28:72
  const bursts:Burst[]=[], drops:Drop[]=[]
  const fronts=new Map<Disaster,ReturnType<typeof sweep>>()
  const falling=new Map<Section,Falling>()
  const splashed=new Set<Section>()
  const frame=ctx.frame
  let tick=0

  function launch(j:Jet) {
    const now=frame.time
    if(j.up<2 || !Number.isFinite(j.x+j.y+j.z+j.up+j.width+j.out+j.slide)) return
    const life=clamp(.34+j.up*(j.source==='shore'?.058:.093),.74,5.25)
    const score=j.up*Math.sqrt(j.width)*(j.source==='meteor'?1.6:1)
    let slot=bursts.length
    if(slot>=capacity) {
      let weakest=score
      for(let i=0; i<bursts.length; i++) {
        const b=bursts[i], t=(now-b.start)/b.life
        const importance=b.score*Math.max(0,1-t*t)
        if(importance<weakest) {weakest=importance; slot=i}
      }
      if(slot>=capacity) return
    }
    bursts[slot]={...j,start:now,life,score}
    if(j.source==='return') return
    // A few massive clumps survive atomisation. Keep their ballistic paths
    // after the visible mist has evaporated. No recursive chains of splashes.
    const count=(low?1:2)+(j.source==='meteor'?3:0)
    const random=rng(j.seed+219)
    for(let i=0;i<count && drops.length<capacity*4;i++) {
      const a=radial(j.source)?random()*Math.PI*2:Math.atan2(j.nz,j.nx)
      const dx=Math.cos(a), dz=Math.sin(a)
      const out=j.out*(.7+.78*random()), side=j.slide+(random()-.5)*.42*j.up
      drops.push({jet:j,start:now,vx:dx*out-dz*side,vz:dz*out+dx*side,vy:j.up*(.44+.58*random())})
    }
  }
  function wet(x:number,z:number,h:number) {
    return h>.18 || ctx.city.waterAt(x,z)
  }
  function splash(source:'vehicle'|'slab'|'return',x:number,y:number,z:number,up:number,width:number,seed:number) {
    if(source==='slab') {
      // Transfer hits, the falling corner and the eventual settlement may
      // all report the same impact. Coalesce them before spending GPU slots.
      for(const b of bursts) if(b.source==='slab' && frame.time-b.start<.7 &&
        (x-b.x)**2+(z-b.z)**2<(.9*(width+b.width))**2) return
    }
    const a=rng(seed)()*Math.PI*2
    launch({source,x,y,z,up,width,seed,nx:Math.cos(a),nz:Math.sin(a),out:up*.66,slide:0})
  }
  function fallout() {
    let n=0
    for(const d of drops) {
      const j=d.jet, t=frame.time-d.start
      if(t>12) continue
      const k=(1-Math.exp(-drag*t))/drag
      const down=gravity*k-d.vy*(1-drag*k)
      if(down>0) {
        const y=j.y+d.vy*k-gravity*(t-k)/drag
        const x=j.x+d.vx*k+frame.wind.x*(t-k), z=j.z+d.vz*k+frame.wind.y*(t-k)
        const h=ctx.waterHeight(x,z)
        if(y<=Math.max(h,0) && (y<=h || !ctx.city.waterAt(x,z))) {
          if(y<=h && down>3 && h-y<3.6 && wet(x,z,h) && !ctx.city.at(x,z,h+.2))
            splash('return',x,h,z,clamp(down*.39,2.8,12),clamp(j.width*.17,.6,4.2),j.seed^Math.floor(d.vy*137))
          continue
        }
      }
      drops[n++]=d
    }
    drops.length=n
  }

  function slabs() {
    for(const [s,f] of falling) {
      if(s.phase!=='falling') {falling.delete(s);continue}
      // The matrix maps the slab's original world footprint into the pose
      // produced by fracture. Sample the underside even during a full flip.
      const m=s.matrix.elements, base=m[5]<0?s.y1:s.y0
      let lowest=Infinity, x=0, z=0
      for(const point of f.plan) {
        const y=m[1]*point[0]+m[5]*base+m[9]*point[1]+m[13]
        if(y<lowest) {lowest=y;x=point[0];z=point[1]}
      }
      const speed=(f.previous-lowest)*20
      f.previous=lowest
      if(lowest>145 || speed<2.5) continue
      const px=m[0]*x+m[4]*base+m[8]*z+m[12], pz=m[2]*x+m[6]*base+m[10]*z+m[14]
      const level=ctx.waterHeight(px,pz)
      if(lowest>level+.28 || lowest<level-5 || !wet(px,pz,level)) continue
      splash('slab',px,level,pz,clamp(speed*.82,8,41),f.width,f.seed)
      falling.delete(s)
      splashed.add(s)
    }
  }
  function meteor(x:number,y:number,z:number,radius:number,energy:number,seed:number) {
    // The existing water pass owns the central crown and pressure wave.
    // Eject a few off-axis sheets from the perimeter of the cavity instead.
    const random=rng(seed), count=low?5:9
    const start=random()*Math.PI*2
    for(let i=0;i<count;i++) {
      const a=start+(i+random()*.78)*Math.PI*2/count, nx=Math.cos(a),nz=Math.sin(a)
      const r=radius*(.16+.128*random())
      const px=x+nx*r,pz=z+nz*r
      if(y<=.18 && !ctx.city.waterAt(px,pz)) continue
      const speed=clamp(Math.sqrt(gravity*radius*energy)*(.59+.55*random()),15,93)
      launch({source:'meteor',x:px,y,z:pz,nx,nz,width:radius*(.07+.085*random()),
        up:speed,out:speed*(.91+1.27*random()),slide:(random()-.5)*.48*speed,seed:seed^Math.imul(i+1,13669)})
    }
  }
  function reset() {
    tick=bursts.length=drops.length=0
    falling.clear();splashed.clear();fronts.clear()
  }
  function onEvent(e:SimEvent) {
    if(e.kind==='ui' && e.action==='reset') reset()
    if(e.kind==='break' && falling.size<capacity*2 && e.b.w*e.b.d>32) {
      splashed.delete(e.s)
      falling.set(e.s,{s:e.s,plan:e.s.plan??e.b.outline,width:clamp(e.b.d*.59,3,28),
        seed:e.seed,previous:-Infinity})
    }
    if(e.kind==='settle'||e.kind==='vehicle') {
      const car=e.kind==='vehicle'
      if(!car) {
        falling.delete(e.s)
        if(splashed.delete(e.s)) return
      }
      if(e.force<.25) return
      const h=ctx.waterHeight(e.x,e.z)
      if(!wet(e.x,e.z,h) || e.y>h+(car?2.7:3.4) || e.y<h-(car?2:5)) return
      splash(car?'vehicle':'slab',e.x,h,e.z,car?5+7*e.force:9+17*e.force,
        car?1.45+e.force:clamp(e.b.d*.59,3,28),e.seed)
    }
    if(e.kind==='hit') {
      const {type,x,y,z,energy,seed}=e.hit
      const blast=type==='atomic'&&!e.hit.innerRadius
      const radius=blast?Math.min(330,e.hit.reach??e.hit.radius):e.hit.radius
      if((!blast && type!=='meteor' && type!=='collapse') || energy<=0 || radius<=0) return
      const h=ctx.waterHeight(x,z)
      if(!wet(x,z,h) || y>h+Math.max(3,radius*.07)) return
      if(type==='meteor'||blast) meteor(x,h,z,radius,energy,seed)
      else if(y>=h-3 && energy>.2 && radius<=30)
        splash('slab',x,h,z,7+19*energy,clamp(radius*.73,3,22),seed)
    }
  }
  function step(dt:number) {
    if(dt<=0 || frame.paused) return
    let n=0
    for(const b of bursts) if(frame.time-b.start<b.life) bursts[n++]=b
    bursts.length=n
    for(const w of fronts.keys()) if(!frame.disasters.includes(w)) fronts.delete(w)
    for(const w of frame.disasters) if(w.type==='wave') {
      if(Math.round(w.age*60)%3) continue
      let check=fronts.get(w)
      if(!check) {check=sweep(ctx.city,w,low);fronts.set(w,check)}
      check(ctx,launch)
    }
    if(!falling.size && !drops.length) tick=0
    else if(++tick%3===0) {
      if(falling.size) slabs()
      if(drops.length) fallout()
    }
  }
  return {capacity,bursts,step,onEvent,reset}
}
