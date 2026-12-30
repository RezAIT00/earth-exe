import { Color } from 'three'
import { clamp, hash, rng } from '../../core/math'
import type { Context, Disaster, Hit, SimEvent } from '../../core/types'
import {parking, type Berth} from './parking'
import { buildLanes, red } from './network'
import type { Lane } from './network'

export const fleet = {
  sedan:     { w:1.86, h:1.47, l:4.81, tire:0.33, mass:1.00 },
  compact:   { w:1.80, h:1.52, l:4.18, tire:0.32, mass:0.84 },
  suv:       { w:1.98, h:1.77, l:4.96, tire:0.38, mass:1.23 },
  taxi:      { w:1.89, h:1.58, l:4.82, tire:0.34, mass:1.06 },
  patrol:    { w:2.00, h:1.78, l:5.06, tire:0.38, mass:1.25 },
  truck:     { w:2.44, h:3.38, l:7.43, tire:0.44, mass:1.77 },
  ambulance: { w:2.33, h:2.87, l:6.46, tire:0.41, mass:1.58 },
  bus:       { w:2.52, h:3.18, l:11.8, tire:0.49, mass:2.42 },
}
export type Model = keyof typeof fleet
const paints = [0xe7e6e0,0x1e2229,0xa8b1b7,0x444950,0xe4e7e7,0x26292f,0xb6babf,0x304561,
  0x6c787d,0x1f303f,0xa4212c,0x873332,0x38535b,0xc4b7a5,0x365780,0xe6e2db,0x212737,0x545e65].map(x=>new Color(x))
const cab = new Color(0xffb313), ivory = new Color(0xebeee9), cream = new Color(0xede8d8)
const asphalt = 0.032
const cell = 28
const HALF_PI = Math.PI*0.5
const roundAngle = (angle:number)=>Math.round(angle/HALF_PI)*HALF_PI
const bucket = (x:number,z:number)=>((x*73856093)^(z*19349663)) & 8191

export class Vehicle {
  lane!:Lane
  next?:Lane
  // s continues through the cubic intersection connector after lane.length.
  s=0; arc=0; arm=0; turn=0
  x=0; y=0; z=0; dx=0; dz=0
  yaw=0; pitch=0; roll=0
  pitchRate=0; rollRate=0; steer=0
  speed=0; goal=0; brake=0; wheel=0; clearance=Infinity
  fear=0; dangerX=0; dangerZ=0; hold=0; stalled=0
  loose=false; sleeping=false; lost=false; flooded=false
  vx=0; vy=0; vz=0; spin=0; tumble=0; flip=0
  charred=0; damage=0; lastCrash=-10; cooldown=0; contactAt=0
  bucketNext=-1
  lod=2
  readonly size
  get parked(){return this.cruise===0&&!this.loose}
  constructor(readonly id:number, readonly model:Model, readonly color:Color, readonly cruise:number) {
    this.size=fleet[model]
  }
}

export class Traffic {
  readonly lanes:Lane[]
  readonly cars:Vehicle[]=[]
  private readonly spawn:Lane[]=[]
  private readonly berths:Berth[]
  private readonly heads = new Int32Array(8192)
  private readonly seed:number
  private random:()=>number
  private tick=0
  private tokens=4
  private seconds=0
  private wave=false
  private readonly current={x:0,z:0}
  constructor(private ctx:Context) {
    this.seed=hash('Traffic/'+ctx.city.map.id)
    this.random=rng(this.seed)
    this.lanes = buildLanes(ctx.city)
    this.berths=parking(ctx.city,this.lanes,ctx.props).slice(0,ctx.mobile||ctx.tier==='low'?156:515)
    for (const lane of this.lanes) {
      // Approximate length weighting without a rejection loop on tiny OSM links.
      if (lane.length<8) continue
      for (let n=0;n<Math.min(256,lane.length/22);n++) this.spawn.push(lane)
    }
    this.reset()
    for(const c of this.cars)if(c.parked){
      const id=c.id
      ctx.props?.put(c.x,c.z,c.yaw,c.size.w,c.size.l,c.size.h,()=>!!this.cars[id]?.parked)
    }
  }

  private reset() {
    this.cars.length=0
    this.heads.fill(-1)
    this.tick=this.seconds=0
    this.tokens=4
    this.random=rng(this.seed)
    for (const l of this.lanes) if (l.end) {
      l.end.owner=-1
      l.end.until=0
    }
    const map=this.ctx.city.map
    const cap = this.ctx.tier==='low' || this.ctx.mobile ? 1000 : 2500
    const km = this.lanes.reduce((sum,l)=>sum+(l.width<5.4?l.length*0.45:l.length),0)/1000
    const neighborhood=map.id==='evanston'
    const target = Math.min(cap-this.berths.length,Math.ceil(km*(neighborhood?6.5:24)))
    const nyc=map.id==='nyc' || Math.abs(map.lat-40.71)+Math.abs(map.lon+74.01)<0.1
    for (let i=0;i<target && this.spawn.length;i++) {
      const u=this.random(), p=this.random()
      const model:Model = neighborhood ?
        u<.004?'bus':u<.018?'truck':u<.021?'ambulance':u<.028?'patrol':u<.031?'taxi':u<.51?'suv':u<.675?'compact':'sedan'
        : u<0.026 ? 'bus' : u<0.088 ? 'truck' : u<0.100 ? 'ambulance' : u<0.127 ? 'patrol' :
        u<(nyc ? 0.31 : 0.182) ? 'taxi' : u<0.54 ? 'suv' : u<0.665 ? 'compact' : 'sedan'
      const color = model==='taxi' ? cab : model==='patrol' || model==='ambulance' || model==='bus' ? ivory :
        model==='truck' && p<0.55 ? cream : paints[Math.floor(this.random()*paints.length)]
      const car = new Vehicle(this.cars.length,model,color,(0.78+this.random()*0.32)*(model==='bus'?0.8:1))
      if (!this.place(car,true)) continue
      this.cars.push(car)
      this.insert(car)
    }
    for(const lot of this.berths){
      const car=new Vehicle(this.cars.length,lot.model,paints[Math.floor(lot.paint*paints.length)],0)
      car.x=lot.x;car.y=(lot.surface??asphalt)+car.size.h*.5;car.z=lot.z
      car.dx=lot.dx;car.dz=lot.dz;car.yaw=Math.atan2(lot.dx,lot.dz)
      car.s=lot.s;car.lane=lot.lane;car.wheel=lot.paint*5
      this.cars.push(car)
      this.insert(car)
    }
  }

  private insert(c:Vehicle) {
    const k=bucket(Math.floor(c.x/cell),Math.floor(c.z/cell))
    c.bucketNext=this.heads[k]
    this.heads[k]=c.id
  }
  private reindex() {
    this.heads.fill(-1)
    for (let i=0;i<this.cars.length;i++) if (!this.cars[i].lost) this.insert(this.cars[i])
  }
  private room(x:number,z:number,c:Vehicle) {
    for (let a=Math.floor((x-14)/cell);a<=Math.floor((x+14)/cell);a++) {
      for (let b=Math.floor((z-14)/cell);b<=Math.floor((z+14)/cell);b++) {
        for (let j=this.heads[bucket(a,b)];j>=0;) {
          const o=this.cars[j]
          if (o!==c && !o.lost && (x-o.x)**2+(z-o.z)**2 < (2+(o.size.l+c.size.l)*0.5)**2) return false
          j=o.bucketNext
        }
      }
    }
    return true
  }
  private place(c:Vehicle,initial:boolean) {
    for (let k=0;k<(initial?14:5);k++) {
      const lane = this.spawn[Math.floor(this.random()*this.spawn.length)]
      if (lane.length<c.size.l+2 || (c.size.w>2.2 && lane.width<7)) continue
      const pad = c.size.l*0.5+0.6
      const s=pad+this.random()*(lane.length-2*pad)
      const x=lane.x+s*lane.dx, z=lane.z+s*lane.dz
      const eye=this.ctx.camera.position
      if (!initial && (eye.x-x)**2+(eye.z-z)**2<150**2) continue
      if (!this.room(x,z,c) || !initial && (this.ctx.groundDamage?.(x,z)!==undefined || this.ctx.waterHeight(x,z)>.28)) continue
      c.x=x; c.z=z; c.y=asphalt+c.size.h*0.5
      c.dx=lane.dx; c.dz=lane.dz; c.yaw=Math.atan2(c.dx,c.dz)
      c.charred=0
      c.pitch=c.roll=c.vx=c.vy=c.vz=c.spin=c.flip=c.tumble=c.damage=c.cooldown=0
      c.pitchRate=c.rollRate=c.steer=0
      c.loose=c.lost=c.sleeping=c.flooded=false
      c.contactAt=0
      c.s=s; c.lane=lane
      c.fear=c.stalled=c.hold=c.brake=0
      c.clearance=Infinity
      this.choose(c)
      c.speed=c.goal=Math.min(lane.limit*c.cruise,Math.sqrt(Math.max(0,lane.length-s-pad)*7))
      return true
    }
    return false
  }

  private choose(c:Vehicle) {
    const l=c.lane, j=l.end
    let best=-Infinity
    c.next=undefined
    c.turn=c.arc=c.arm=0
    if (!j) return
    for (let i=0;i<j.exits.length;i++) {
      const next=j.exits[i]
      const dot=l.dx*next.dx+l.dz*next.dz
      if (dot< -0.76 && (j.arms>1 || c.size.l>5.5 || l.width<6)) continue
      if (next.width<7 && c.size.w>2.2 || !next.end && next.length<c.size.l) continue
      const bend = Math.abs(l.dx*next.dz-l.dz*next.dx)
      let score = this.random()*2.7+dot*1.8 - Math.abs(next.rank-l.rank)*2.4
      if (c.size.l>6) score+=dot*0.7
      if (c.fear>0) {
        const awayX=j.x-c.dangerX, awayZ=j.z-c.dangerZ
        score+=4*(awayX*next.dx+awayZ*next.dz)/Math.max(3,Math.sqrt(awayX*awayX+awayZ*awayZ))
      }
      if (score<=best) continue
      const x=l.x+l.dx*l.length, z=l.z+l.dz*l.length
      const chord=Math.hypot(x-next.x,z-next.z)
      const arm=dot< -0.76 ? chord*0.69 : chord*(0.33+bend*0.065)
      // Test the rounded corner itself, which falls outside the straight swept strip.
      if (dot<0.97 || chord>5) {
        let blocked=false
        const samples=Math.max(3,Math.ceil(chord*0.76))
        for (let i=1;i<samples;i++) {
          const t=i/samples, u=1-t, f=t*t*(3-2*t), g=3*u*t*arm
          const px=x+(next.x-x)*f+g*(u*l.dx-t*next.dx)
          const pz=z+(next.z-z)*f+g*(u*l.dz-t*next.dz)
          const sideX=(l.dz*u+next.dz*t)*c.size.w*0.49
          const sideZ=(l.dx*u+next.dx*t)*c.size.w*0.49
          if (this.ctx.city.at(px,pz,1) || this.ctx.city.at(px+sideX,pz-sideZ,1) ||
              this.ctx.city.at(px-sideX,pz+sideZ,1)) { blocked=true; break }
        }
        if (blocked) continue
      }
      best=score
      c.next=next
      c.arm=arm
      c.arc=Math.max(0.01,chord*(dot< -0.76?1.59:1+0.113*bend*bend))
      c.turn=dot
    }
  }

  private plan(c:Vehicle) {
    const l=c.lane, rem=l.length-c.s, half=c.size.l*0.5
    let goal=l.limit*c.cruise
    if (c.fear>0) {
      const toward=(c.dangerX-c.x)*c.dx+(c.dangerZ-c.z)*c.dz
      goal*=toward>0 ? 0.56 : 1.34
    }
    let stop=!c.next
    const node=l.end
    // Reserve the conflict area up to the far-side stop line. A driver already
    // committed to the intersection finishes the turn on a changing light.
    if (c.next && node && node.arms>2 && rem<half+3+c.speed*0.33+c.speed*c.speed/8) {
      const booked=node.until>this.seconds
      const ours=booked && node.owner===c.id
      stop=!ours && rem>0 && (booked || l.length>=half+1.25 && c.fear<=0 && red(l,this.seconds))
      if (!stop && (!booked || ours)) {
        node.owner=c.id
        node.until=this.seconds+0.54+Math.min(2.2,(Math.max(0,rem+c.arc)+half)/Math.max(4,c.speed))
      }
    }
    c.clearance=stop?Math.max(0,rem-half-0.25):Infinity
    if (stop) goal=Math.min(goal,Math.sqrt(Math.max(0,rem-half-0.9)*8.4))
    else if (rem<10 && c.turn<0.86) goal=Math.min(goal,(c.turn<0?2.5:4.9)+Math.max(0,rem)*0.55)
    // A lane survives for routing when its pavement is destroyed. Stop at
    // the farthest safe bumper position even with no vehicle in front.
    if(this.ctx.groundDamage) {
      const ahead=Math.max(7,half+4+c.speed*.58+c.speed*c.speed/11)
      for(let d=half+.4;d<=ahead;d+=2.45){
        if(this.ctx.groundDamage(c.x+c.dx*d,c.z+c.dz*d)===undefined)continue
        const gap=Math.max(0,d-half-1.35)
        c.clearance=Math.min(c.clearance,gap)
        goal=Math.min(goal,Math.sqrt(gap*10),gap*1.4)
        break
      }
    }
    // Narrow phase in the driver's frame. Ignore adjacent lanes, including
    // oncoming traffic, and queue behind crossing traffic until clear.
    const span=15+c.speed*1.35
    const ax=c.x+0.5*c.dx*span, az=c.z+0.5*c.dz*span
    const r=span*0.5+5
    for (let a=Math.floor((ax-r)/cell);a<=Math.floor((ax+r)/cell);a++) {
      for (let b=Math.floor((az-r)/cell);b<=Math.floor((az+r)/cell);b++) {
        for (let i=this.heads[bucket(a,b)];i>=0;) {
          const o=this.cars[i]
          i=o.bucketNext
          if (o===c || o.lost || o.y>3.6) continue
          const x=o.x-c.x,z=o.z-c.z
          const facing=o.dx*c.dx+o.dz*c.dz
          const ahead=x*c.dx+z*c.dz, side=Math.abs(x*c.dz-z*c.dx)
          // Two independently mapped lanes sometimes converge nearly parallel
          // before they join. Watch the physical separation as well as heading.
          if (ahead>0.01 && x*x+z*z<36 && side<2.13) {
            const sep=Math.sqrt(x*x+z*z)
            c.clearance=Math.min(c.clearance,Math.max(0,(sep-2.16)*(facing<0.5?0.48:1)))
          }
          if (ahead<=0.05 || ahead>span || side>(c.size.w+o.size.w)*0.46) continue
          if (!o.loose && Math.abs(facing)<0.55 && ahead>6 && (o.speed<0.3 || c.s>l.length)) continue
          const gap=ahead-half-0.5*(Math.abs(facing)*o.size.l+(1-Math.abs(facing))*o.size.w)-1.1
          const leader=o.loose?0:Math.max(0,o.speed*facing)
          // Short map links can put the next car closer than the seven-tick
          // reaction interval. Keep a hard bumper limit for unexpected merges.
          if (side<(c.size.w+o.size.w)*0.49) {
            c.clearance=Math.min(c.clearance,Math.max(0,gap+0.93)+leader*0.085)
          }
          goal=Math.min(goal,Math.max(0,gap*1.48),Math.sqrt(Math.max(0,leader*leader+7*(gap-c.speed*0.53))))
        }
      }
    }
    c.goal=goal
  }

  private drive(c:Vehicle,dt:number) {
    const before=c.speed,dx0=c.dx,dz0=c.dz
    if ((this.tick+c.id)%7===0 || c.clearance<0.3 && c.speed>0.5) this.plan(c)
    const desired=c.hold>0 ? 0 : c.goal
    c.brake=desired<c.speed-0.45 || desired<0.4 ? 1 : Math.max(0,c.brake-dt*3.5)
    c.speed+=clamp(desired-c.speed, -dt*(c.hold>0?10:7.9), dt*(c.fear>0?5:2.65))
    if (c.speed*dt>c.clearance) { c.speed=c.clearance/dt; c.brake=1 }
    c.clearance=Math.max(0,c.clearance-c.speed*dt)
    c.stalled=c.speed<0.14 ? c.stalled+dt : 0
    c.s+=dt*c.speed
    c.wheel=(c.wheel+dt*c.speed/c.size.tire)%(Math.PI*2)
    let l=c.lane
    if (c.s>=l.length+c.arc && c.next) {
      c.s-=l.length+c.arc
      c.lane=l=c.next
      this.choose(c)
      this.plan(c)
    }
    if (c.s>l.length && c.next) {
      const t=Math.min(1,(c.s-l.length)/c.arc), u=1-t
      const a=l.x+l.dx*l.length, b=l.z+l.dz*l.length
      const n=c.next, ex=n.x-a, ez=n.z-b
      const f=t*t*(3-2*t), g=3*u*t*c.arm
      c.x=a+ex*f+g*(u*l.dx-t*n.dx)
      c.z=b+ez*f+g*(u*l.dz-t*n.dz)
      const p=c.arm*u*(1-3*t), q=c.arm*t*(3*t-2)
      const dx=2*t*u*ex+p*l.dx+q*n.dx, dz=2*t*u*ez+p*l.dz+q*n.dz
      const m=1/Math.max(0.00001,Math.sqrt(dx*dx+dz*dz))
      c.dx=dx*m; c.dz=dz*m
      c.yaw=Math.atan2(dx,dz)
    } else {
      if (!c.next && c.s>l.length-c.size.l*0.5) {
        c.s=Math.max(0,l.length-c.size.l*0.5)
        c.speed=0
      }
      c.x=l.x+l.dx*c.s; c.z=l.z+l.dz*c.s
      if (c.dx!==l.dx || c.dz!==l.dz) c.yaw=Math.atan2(l.dx,l.dz)
      c.dx=l.dx; c.dz=l.dz
    }
    // Damped pitch and roll from longitudinal and lateral acceleration.
    // The signed sine of the heading change is continuous across +/- pi.
    const yawRate=(dz0*c.dx-dx0*c.dz)/dt
    const heavy=c.size.l>6
    const targetPitch=clamp((before-c.speed)/dt,-5,8)*(heavy?.00115:.0025)
    const targetRoll=clamp(yawRate*c.speed,-5,5)*(heavy?.004:.0053)
    const spring=heavy?79:126, damping=heavy?11.3:13.8
    c.pitchRate+=dt*(spring*(targetPitch-c.pitch)-damping*c.pitchRate)
    c.rollRate+=dt*(spring*(targetRoll-c.roll)-damping*c.rollRate)
    c.pitch+=dt*c.pitchRate
    c.roll+=dt*c.rollRate
    const wheelbase=c.size.l*.594
    const turn=yawRate===0?0:Math.atan(wheelbase*yawRate/Math.max(c.speed,.68))
    c.steer+=clamp(clamp(turn,-.48,.48)-c.steer,-dt*1.57,dt*1.57)
    if (c.stalled>(c.next ? 36 : 2.5) && (this.tick+c.id)%41===0) {
      const eye=this.ctx.camera.position
      if ((c.x-eye.x)**2+(c.z-eye.z)**2>130**2) this.place(c,false)
    }
  }

  private evade(c:Vehicle,x:number,z:number,seconds:number) {
    if (!c.loose && !c.lost) {
      c.dangerX=x; c.dangerZ=z
      if (c.fear<=0 && c.s<c.lane.length-6) {
        c.fear=seconds
        this.choose(c)
      }
      c.fear=Math.max(c.fear,seconds)
    }
  }

  private detach(c:Vehicle) {
    if (!c.loose) {
      c.loose=true
      c.vx=c.dx*c.speed
      c.vz=c.dz*c.speed
      c.speed=0
      c.brake=1
    }
    c.sleeping=false
    c.stalled=0
  }

  private crash(c:Vehicle,impact:number) {
    if (impact<7) return
    c.damage=clamp(c.damage+impact*0.024,0,1)
    if (this.tokens<1 || this.seconds-c.lastCrash<2.4) return
    this.tokens--
    c.lastCrash=this.seconds
    this.ctx.emit({ kind:'vehicle',x:c.x,y:c.y,z:c.z,force:clamp(impact/23,0.26,1.6),seed:(c.id*8971+this.tick*233)>>>0 })
  }

  private strike(c:Vehicle,h:Hit) {
    if (c.lost) return
    const dx=c.x-h.x,dz=c.z-h.z
    const dy=(c.y-h.y)*(h.type==='collapse'||h.type==='quake'?0.05:0.4)
    const d=Math.sqrt(dx*dx+dz*dz+dy*dy)
    if (d>h.radius*1.43+4) return
    if (h.type==='atomic'&&(d>h.radius||d<(h.innerRadius??0)))return
    if(h.type==='shatter'){
      if(d<h.radius)c.damage=Math.max(c.damage,.14)
      return
    }
    this.evade(c,h.x,h.z,4.2)
    const power = h.energy * Math.max(0,1-d/Math.max(2,h.reach??h.radius)) / c.size.mass
    if(h.type==='meteor' || h.type==='burn'||h.type==='atomic'||h.type==='volcano'||h.type==='laser'||h.type==='ignite') {
      const heat=h.type==='meteor' ? (1-d/h.radius*1.62)*h.energy*1.06 : power*.72
      c.charred=Math.max(c.charred,clamp(heat,0,1))
    }
    if(h.type==='sinkhole' && d<h.radius){
      this.detach(c)
      c.vx-=dx/Math.max(1,d)*4
      c.vz-=dz/Math.max(1,d)*4
      c.vy=Math.min(0,c.vy)
      c.flip+=(this.random()-.5)*1.55
      return
    }
    if (power<0.075 || h.type==='burn'||h.type==='ignite') {
      if (power>0.024) c.hold=Math.max(c.hold,0.5)
      return
    }
    // Continuous fields supply acceleration. A wave hit is circular for the
    // solver, but water only lifts vehicles actually reached by the crest.
    if (h.type==='wave' || h.type==='tornado' || h.type==='singularity' && h.energy<0.42) return
    c.hold=Math.max(c.hold,1.1)
    if (power<(h.type==='quake' ? 0.19 : 0.165) || c.cooldown>0) return
    this.detach(c)
    c.cooldown=h.type==='quake'?1.3:0.48
    const angle=Math.atan2(dz,dx)+(this.random()-0.5)*0.72
    const impulse=Math.min(49,(h.type==='quake'?17:h.type==='lightning'?13:29)*power)
    if(h.type==='geyser') {
      c.vy+=Math.min(28,9+impulse)
      c.spin+=this.random()*2-1
    }
    c.vx+=Math.cos(angle)*impulse
    c.vz+=Math.sin(angle)*impulse
    c.vy+=Math.max(0,impulse-4)*(0.37+this.random()*0.57)
    c.spin+=(this.random()-0.5)*Math.min(10,impulse*0.48)
    c.flip+=(this.random()-0.5)*impulse*0.41
    c.tumble+=(this.random()-0.5)*impulse*0.23
    this.crash(c,impulse)
  }

  onEvent=(e:SimEvent)=>{
    if (e.kind==='ui' && e.action==='reset') this.reset()
    if (e.kind==='start') {
      const d=e.disaster
      for (const c of this.cars) {
        if ((c.x-d.x)**2+(c.z-d.z)**2>(d.radius*1.48+35)**2) continue
        this.evade(c,d.x,d.z,6)
        if (d.type==='quake' || d.type==='lightning') c.hold=Math.max(c.hold,1.25)
      }
    }
    if (e.kind!=='hit') return
    const h=e.hit,r=h.radius*1.43+10
    if (r>154) {
      for (const c of this.cars) this.strike(c,h)
      return
    }
    for (let a=Math.floor((h.x-r)/cell);a<=Math.floor((h.x+r)/cell);a++) {
      for (let b=Math.floor((h.z-r)/cell);b<=Math.floor((h.z+r)/cell);b++) {
        for (let i=this.heads[bucket(a,b)];i>=0;) {
          const c=this.cars[i]
          if (Math.floor(c.x/cell)===a && Math.floor(c.z/cell)===b) this.strike(c,h)
          i=c.bucketNext
        }
      }
    }
  }

  private field(c:Vehicle,d:Disaster,dt:number) {
    const dx=d.x-c.x, dz=d.z-c.z
    const dist2=dx*dx+dz*dz
    if (d.type==='wave') {
      if (dist2>(d.radius*1.5)**2) return
      const across=dx*d.dz-dz*d.dx
      const behind=dx*d.dx+dz*d.dz
      if (Math.abs(across)>d.radius || behind< -85 || behind>270) return
      if (!c.loose && (this.tick+c.id)%4!==0) return
      if (this.ctx.waterHeight(c.x,c.z)<0.48) return
      this.detach(c)
      c.flooded=true
      const force=Math.max(0.1,1-Math.abs(behind)/270)*d.strength/c.size.mass
      c.vx+=(24*d.dx*force-c.vx)*dt*1.65
      c.vz+=(24*d.dz*force-c.vz)*dt*1.65
      c.spin+=(Math.sin(c.id*31)*1.65*force-c.spin)*dt
      c.flip+=Math.sin(c.id+this.seconds*2.4)*dt*1.3
      return
    }
    if (dist2>d.radius*d.radius) return
    const dist=Math.sqrt(dist2)
    const inv=1/Math.max(1,dist)
    const f=(1-dist/d.radius)*d.strength/c.size.mass
    if (d.type==='tornado') {
      if (f<0.2 && !c.loose) return
      this.detach(c)
      const power=clamp(f*3,0,1)
      // Tangential wind, radial inflow and a weakening updraft above the funnel.
      c.vx+=((dx*0.68-dz)*inv*55*power-c.vx)*dt*1.76
      c.vz+=((dz*0.68+dx)*inv*55*power-c.vz)*dt*1.76
      c.vy+=dt*(48*f+4-Math.max(0,c.y-50)*0.36)
      c.spin+=(3.4*power-c.spin)*dt
      c.flip+=(Math.sin(c.id*7.13)*5*power-c.flip)*dt
      c.tumble+=(Math.cos(c.id)*3*power-c.tumble)*dt
    } else if (d.type==='singularity' && d.age<8) {
      const strength=f*clamp(0.16+d.age/4.6,0,1.6)
      if (strength<0.23 && !c.loose) return
      this.detach(c)
      const dy=d.y-c.y
      const radial=Math.sqrt(dist2+dy*dy)
      if (radial<12) { c.lost=true; return }
      const pull=dt*strength*106/radial
      c.vx+=dx*pull-dz*pull*0.13
      c.vz+=dz*pull+dx*pull*0.13
      c.vy+=dy*pull
      c.spin+=dt*1.7*strength
      c.tumble+=dt*Math.sin(c.id+1)*strength*2.8
      c.flip+=dt*strength*1.6
    }
  }

  private collision(c:Vehicle) {
    // Secondary pile-ups use a disc near each axle. Test at 20 Hz only for
    // fast ground-level wrecks, with a brief separation window after a blow.
    const l=(c.size.l-c.size.w)*0.37
    for (let x=Math.floor((c.x-10)/cell);x<=Math.floor((c.x+10)/cell);x++) {
      for (let z=Math.floor((c.z-10)/cell);z<=Math.floor((c.z+10)/cell);z++) {
        for (let i=this.heads[bucket(x,z)];i>=0;) {
          const o=this.cars[i]
          i=o.bucketNext
          if (o===c || o.lost || o.contactAt>this.tick || Math.abs(o.y-c.y)>(o.size.h+c.size.h)*0.48) continue
          const dx=o.x-c.x, dz=o.z-c.z
          if (dx*dx+dz*dz>100) continue
          const a=clamp(c.dx*dx+c.dz*dz,-l,l), b=(o.size.l-o.size.w)*0.37
          const t=clamp((a*c.dx-dx)*o.dx+(a*c.dz-dz)*o.dz,-b,b)
          let nx=dx+o.dx*t-c.dx*a, nz=dz+o.dz*t-c.dz*a
          const d=nx*nx+nz*nz
          if (d>(c.size.w+o.size.w)**2*0.25 || d<0.0001) continue
          const inv=1/Math.sqrt(d)
          nx*=inv; nz*=inv
          const closing=(c.vx-(o.loose?o.vx:o.dx*o.speed))*nx+(c.vz-(o.loose?o.vz:o.dz*o.speed))*nz
          if (closing<5) continue
          this.detach(o)
          const impulse=1.23*closing/(c.size.mass+o.size.mass)
          o.vx+=nx*impulse*c.size.mass; o.vz+=nz*impulse*c.size.mass
          c.vx-=nx*impulse*o.size.mass; c.vz-=nz*impulse*o.size.mass
          o.spin+=t*(o.dx*nz-o.dz*nx)*0.088*impulse
          c.spin-=a*(c.dx*nz-c.dz*nx)*0.088*impulse
          o.vy+=Math.max(0,closing-10)*0.17
          c.contactAt=o.contactAt=this.tick+14
          this.crash(o,closing)
          return
        }
      }
    }
  }

  private physics(c:Vehicle,dt:number) {
    const {w,h,l}=c.size
    const drag=Math.exp(-0.125*dt)
    c.vx=clamp(c.vx*drag,-91,91)
    c.vz=clamp(c.vz*drag,-91,91)
    c.vy=clamp(c.vy-12.4*dt,-94,110)
    const speed2=c.vx*c.vx+c.vz*c.vz
    if (speed2>56 && c.y<3.2 && c.contactAt<=this.tick && (this.tick+c.id)%3===0) this.collision(c)
    const steps=speed2>38**2 ? Math.ceil(Math.sqrt(speed2)*dt/0.67) : 1
    for (let i=0;i<steps;i++) {
      const x=c.x+c.vx*dt/steps, z=c.z+c.vz*dt/steps
      const y=c.y+c.vy*dt/steps
      if (this.ctx.city.at(x,z,Math.max(0.3,y))) {
        // Separate axes keep grazing blows sliding along walls.
        const hitX=this.ctx.city.at(x,c.z,Math.max(0.3,y))
        const hitZ=this.ctx.city.at(c.x,z,Math.max(0.3,y))
        if (hitX || !hitZ) c.vx*=-0.38
        if (hitZ || !hitX) c.vz*=-0.38
        c.flip*=0.65; c.tumble*=-0.58
        if (c.vy<0 && !this.ctx.city.at(c.x,c.z,c.y)) c.vy*=-0.2
        this.crash(c,Math.sqrt(speed2))
        break
      }
      c.x=x; c.y=y; c.z=z
    }
    c.yaw+=dt*c.spin; c.roll+=dt*c.flip; c.pitch+=dt*c.tumble
    c.dx=Math.sin(c.yaw); c.dz=Math.cos(c.yaw)
    const onBridge=c.lane.bridge || c.s>c.lane.length && c.next?.bridge
    const water = (c.y<36 || this.wave) && (this.wave || c.flooded || !onBridge && this.ctx.city.waterAt(c.x,c.z)) ?
      this.ctx.waterHeight(c.x,c.z) : -100
    const openWater=water> -99 && !onBridge && this.ctx.city.waterAt(c.x,c.z)
    if ((water>0.35 || openWater) && c.y<water+h*0.52) {
      c.flooded=true
      const depth=water+h*0.12+0.13*Math.sin(c.id+this.seconds*2.7)-c.y
      // Buoyancy saturates once the cabin is submerged. A literal spring
      // over the 80 m wave would launch a car hundreds of metres into the sky.
      const displacement=clamp(depth,-.56,Math.min(1.11,h*.61))
      const drag=depth>h*.44?3.4:6.9
      c.vy+=(12.4+32*displacement-drag*c.vy)*dt
      const flow=this.current
      const wet=this.ctx.floodFlow?.(c.x,c.z,flow)??0
      if(wet>.12){
        const couple=clamp(wet*.56,.12,1)*1.53*dt/c.size.mass
        c.vx+=(flow.x-c.vx)*couple
        c.vz+=(flow.z-c.vz)*couple
        c.spin+=clamp((flow.x*c.dz-flow.z*c.dx)*.026,-.38,.38)*couple
      }
      c.vx*=1-.36*dt; c.vz*=1-.36*dt
      c.flip*=1-1.8*dt; c.tumble*=1-2.1*dt; c.spin*=1-0.48*dt
      c.pitch+=(roundAngle(c.pitch)-c.pitch)*1.4*dt
      return
    }
    if (openWater) return
    c.flooded=false
    const support=this.ctx.groundDamage?.(c.x,c.z)??asphalt
    if(support<-.32)c.charred=Math.max(c.charred,Math.min(.97,c.charred+dt*1.5))
    const ground=support+0.5*(Math.abs(Math.cos(c.pitch))*(w*Math.abs(Math.sin(c.roll))+h*Math.abs(Math.cos(c.roll)))+l*Math.abs(Math.sin(c.pitch)))
    if (c.y>ground) return
    c.y=ground
    if (c.vy< -6) this.crash(c,-c.vy)
    const rebound=c.vy< -3.2
    c.vy=rebound ? -c.vy*0.27 : Math.max(0,c.vy)
    const skid=Math.max(0,1-dt*(0.5+4.3/Math.max(0.35,Math.sqrt(speed2))))
    c.vx*=skid; c.vz*=skid; c.spin*=1-dt*2.3
    c.flip*=rebound ? 0.57 : 1-dt*3.7
    c.tumble*=rebound ? -0.52 : 1-dt*4.2
    const pitch=Math.round(c.pitch/Math.PI)*Math.PI
    const roll=roundAngle(c.roll)
    c.pitch+=(pitch-c.pitch)*dt*6
    c.roll+=(roll-c.roll)*dt*5
    if (speed2<0.04 && c.vy<0.2 && Math.abs(c.spin)+Math.abs(c.tumble)+Math.abs(c.flip)<0.12) {
      c.stalled+=dt
      if (c.stalled>0.5) {
        c.roll=roll; c.pitch=pitch
        c.y=support+0.5*(Math.abs(Math.cos(roll))>0.5 ? h : w)
        c.vx=c.vy=c.vz=c.spin=c.tumble=c.flip=0
        c.sleeping=true
      }
    } else c.stalled=0
  }

  step=(dt:number)=>{
    if (dt<=0) return
    this.tick++
    this.seconds+=dt
    this.tokens=Math.min(4,this.tokens+dt*3)
    this.wave=false
    const ds=this.ctx.frame.disasters
    let fields=false
    for (let i=0;i<ds.length;i++) {
      if (ds[i].type==='wave'||ds[i].type==='geyser') this.wave=true
      if (this.wave || ds[i].type==='tornado' || ds[i].type==='singularity') fields=true
    }
    for (let i=0;i<this.cars.length;i++) {
      const c=this.cars[i]
      if (c.lost) continue
      if (c.hold>0) c.hold-=dt
      if (c.cooldown>0) c.cooldown-=dt
      if (c.fear>0) c.fear-=dt
      if (fields) for (let j=0;j<ds.length;j++) this.field(c,ds[j],dt)
      if (!c.loose) {
        if(!c.parked)this.drive(c,dt)
        if (this.ctx.groundDamage?.(c.x,c.z)!==undefined) this.detach(c)
      }
      else if (!c.sleeping && !c.lost) this.physics(c,dt)
    }
    this.reindex()
  }
}
