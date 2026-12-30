import { clamp, hash, rng } from '../../core/math'
import type { Context, Frame, Hit } from '../../core/types'
import { InstancedMesh } from 'three'
import { Curbs, type Fall } from './curb'

interface Parcel {
  x:number; y:number; z:number
  vx:number; vy:number; vz:number
  phase:number
}
interface Blade extends Fall,Parcel {
  spin:number; roll:number; rest:number
  lost:boolean; expires:number
}
interface Silk extends Parcel {
  tuft:boolean; age:number; life:number; size:number
}
interface Pulse {
  x:number; z:number; power:number; radius:number; speed:number; front:number
}
const sq=(n:number)=>n*n
const tau=2*Math.PI

/**
 * Only a walking neighbourhood is simulated. State survives streaming within
 * it, with a guard band beyond the last visible metre. A gust changes the
 * resting place, so a leaf does not play the same take-off loop in reverse.
 */
export class Drift {
  readonly blades:Blade[]=[]
  readonly air:Silk[]=[]
  readonly range:number
  readonly limit:number
  readonly specks:number
  private curbs?:Curbs
  private trees?:InstancedMesh
  private centreX=Infinity
  private centreZ=Infinity
  private random:()=>number
  private readonly pulses:Pulse[]=[]
  private tick=0
  private nextDrop=0
  private dropId=0
  constructor(private ctx:Context, private low:boolean) {
    this.range=low ? 18 : 29
    this.limit=low ? 100 : 232
    this.specks=low ? 42 : 94
    this.random=rng(hash(ctx.city.map.id)^0x461917)
  }

  reset() {
    this.blades.length=this.air.length=this.pulses.length=this.tick=0
    this.centreX=this.centreZ=Infinity
    this.nextDrop=this.dropId=0
    this.random=rng(hash(this.ctx.city.map.id)^0x461917)
  }

  private float(p:Silk,initial:boolean) {
    const rand=this.random,c=this.ctx.camera.position
    const a=rand()*tau, r=(this.low?7:10)*Math.sqrt(rand())
    p.life=4+4.7*rand()
    p.age=initial?rand()*p.life:0
    p.phase=rand()
    p.x=c.x+Math.cos(a)*r-.3*this.ctx.frame.wind.x
    p.y=.45+rand()**1.21*3.73
    p.z=c.z+Math.sin(a)*r-.3*this.ctx.frame.wind.y
    p.vx=p.vz=0
    p.vy=(rand()-.5)*.16
    p.size=p.tuft?.021+.023*rand():.004+.008*rand()
  }

  sync() {
    const c=this.ctx.camera.position
    if(sq(c.x-this.centreX)+sq(c.z-this.centreZ)<25)return
    this.curbs??=new Curbs(this.ctx.city,this.low)
    const range=this.range+8
    const sites=this.curbs.collect(c.x,c.z,range)
    const old=new Map<number,Blade>()
    for(const v of this.blades)old.set(v.id,v)
    this.blades.length=0
    for(const site of sites) {
      if(this.blades.length>=this.limit-6)break
      const kept=old.get(site.id)
      if(kept) {
        old.delete(site.id)
        this.blades.push(kept)
        continue
      }
      const {x,z,bed,tile,vent}=site
      if(this.ctx.groundDamage?.(x,z)!==undefined || this.ctx.waterHeight(x,z)>bed+.025)continue
      // A few dry leaves on the verge are already skittering in the wind.
      const fall=tile<5 && vent>.983 && !this.ctx.frame.reducedMotion && this.ctx.frame.wind.lengthSq()>4
      this.blades.push({...site,y:bed+(fall?.4+site.phase*4.1:0),vx:0,vy:fall?-.63:0,vz:0,
        roll:0,spin:0,rest:0,lost:false,expires:Infinity})
    }
    // Keep a travelling blade until both it and its original site are out
    // of view. Avoid duplicating a fallen leaf on a return across the block.
    for(const v of old.values()){
      if(!v.lost && sq(v.x-c.x)+sq(v.z-c.z)<range*range && this.blades.length<this.limit)this.blades.push(v)
    }
    if(Math.abs(c.x-this.centreX)+Math.abs(c.z-this.centreZ)>18)this.air.length=0
    if(!this.air.length){
      this.nextDrop=this.ctx.frame.time+.21
      for(let i=0;i<this.specks;i++) {
        const p:Silk={x:0,y:0,z:0,vx:0,vy:0,vz:0,phase:0,age:0,life:0,size:0,tuft:i%7===0}
        this.float(p,true)
        this.air.push(p)
      }
    }
    this.centreX=c.x;this.centreZ=c.z
  }

  // The closest street canopies are already culled, transformed and tagged
  // for destruction. Sample the live batch read-only, once per shedding
  // interval. Never emit from a missing, scorched or uprooted tree.
  private shed(t:number,wet:number) {
    const rand=this.random
    this.nextDrop=t+(3.1+rand()*5.2)*(1-.55*wet)
    if(!this.trees) {
      const trees=this.ctx.root.getObjectByName('streets/tree')
      if(!(trees instanceof InstancedMesh))return
      this.trees=trees
    }
    const {instanceMatrix,instanceColor,count}=this.trees
    const start=Math.floor(rand()*count),m=instanceMatrix.array
    const c=this.ctx.camera.position
    for(let i=0;i<count;i++){
      const which=(start+i)%count,k=16*which
      if(Math.abs(m[k+4])+Math.abs(m[k+6])>.05 || m[k+5]<.4 ||
         (instanceColor && instanceColor.getY(which)<.11))continue
      const a=tau*rand(), x=m[k+12]+Math.cos(a)*1.77,z=m[k+14]+Math.sin(a)*1.77
      if(sq(x-c.x)+sq(z-c.z)>sq(this.low?11:16) || this.ctx.city.waterAt(x,z) || this.ctx.city.at(x,z,4))continue
      const y=m[k+13]+m[k+5]*4.64
      const p:Blade={id:4294967296+this.dropId++,x,z,y,bed:.16,vx:0,vy:-.36,vz:0,spin:0,roll:0,
        phase:rand(),vent:rand(),yaw:tau*rand(),size:.11+rand()*.055,tile:Math.floor(5*rand()),
        rest:0,lost:false,expires:t+21}
      const free=this.blades.findIndex(v=>v.expires<=t)
      if(free>=0)this.blades[free]=p
      else if(this.blades.length<this.limit)this.blades.push(p)
      return
    }
  }

  hit(h:Hit) {
    if(this.ctx.camera.position.y>this.range+2 || h.energy<=0 || h.type==='burn' || h.type==='tornado' || h.type==='wave')return
    if(h.type==='singularity' && h.energy<.43)return // continuous pull handled below
    const power=clamp(h.energy*(h.type==='quake'?2.5:1),0,2.2)
    const reach=h.type==='quake'?h.radius:h.radius*.89
    const radius=reach-Math.min(reach,Math.max(0,h.y-2)*(h.type==='singularity'?.14:.55))
    const {x,z}=this.ctx.camera.position
    if(radius<1 || sq(x-h.x)+sq(z-h.z)>sq(radius+this.range+10))return
    if(this.pulses.length>=12)this.pulses.shift()
    this.pulses.push({x:h.x,z:h.z,power,radius,speed:h.type==='quake'?72:126,front:-.01})
  }

  // A travelling annulus imparts one impulse on crossing, with inertial
  // follow-through. The same wave passes through the lighter suspended seeds.
  private impulse(p:Parcel,dt:number,amount:number) {
    for(const wave of this.pulses){
      const x=p.x-wave.x,z=p.z-wave.z,d2=x*x+z*z
      if(d2>=sq(wave.radius) || d2>sq(wave.front+dt*wave.speed) || (wave.front>=0 && d2<=sq(wave.front)))continue
      const d=Math.sqrt(d2)
      const kick=amount*wave.power*(1-d/wave.radius)*(.57+.84*p.phase)
      const outward=kick*8/(d+.5)
      p.vx+=x*outward
      p.vz+=z*outward
      p.vy+=kick*(2.8+p.phase*3.7)
    }
  }

  step(dt:number) {
    const f=this.ctx.frame
    if(dt<=0 || f.paused || this.ctx.camera.position.y>this.range+2)return
    this.sync()
    const t=f.time, wet=f.storm??0, scale=f.reducedMotion?.26:1
    const wx=f.wind.x, wz=f.wind.y, speed=Math.min(1.5,Math.sqrt(wx*wx+wz*wz)/6)
    if(t>this.nextDrop && speed>.33 && !f.reducedMotion)this.shed(t,wet)
    const check=++this.tick%11
    for(let i=0;i<this.blades.length;i++) {
      const p=this.blades[i]
      if(t>p.expires)p.lost=true
      if(p.lost)continue
      if(i%11===check && (this.ctx.groundDamage?.(p.x,p.z)!==undefined ||
          this.ctx.waterHeight(p.x,p.z)>p.y+.027)) {p.lost=true;continue}
      const a=p.phase*tau
      // A shared pressure front rolls down a block. A slower cross-current
      // breaks it up along the kerb. Different leaves have different stiction.
      const fold=Math.sin(p.x*.146+p.z*.213-t*1.72)
      const jet=.53*Math.sin((wx*p.x+wz*p.z)*.026-t*1.35)+.47*fold
      const gust=(jet+.16*Math.sin(a+t*4.3)+.73*wet)*speed*scale
      if(this.pulses.length)this.impulse(p,dt,scale)
      if(f.disasters.length)this.force(p,f,scale,dt)
      if(p.y<=p.bed+.0001 && p.vy<=.001) {
        if(t<p.rest || gust<.87+p.vent*.39)continue
        p.vy=(.56+p.phase*1.54+wet*1.1)*scale
        p.vx=wx*(.11+.17*p.phase)*scale
        p.vz=wz*(.11+.17*p.phase)*scale
      }
      const h=Math.max(0,p.y-p.bed)
      const flutter=Math.sin(a+t*(5.4+4.7*p.vent))
      // Broadside drag alternates with brief edge-on dives. A lightly
      // twisted blade rocks on descent but can turn over during a blast.
      const drag=dt*(2.6+p.phase*1.9+1.13*flutter)
      const wind=scale*(.13+.19*Math.min(1,h)+.29*wet+.077*jet)
      const sx=wx*wind+flutter*.71
      const sz=wz*wind+.57*fold+.51*Math.cos(a+t*4.6)
      const up=(1.35*flutter+2.2*jet+2.65*wet)*scale
      p.vx+=(sx-p.vx)*drag
      p.vz+=(sz-p.vz)*drag
      p.vy+=dt*(up-9.81)-p.vy*drag*(p.vy<0?1.32:1)
      p.spin+=(flutter*(7+2*wet)+p.vx*.42-p.spin)*dt*6.1
      p.yaw+=dt*(p.spin+2.1*fold)
      p.roll+=p.spin*dt
      const x=p.x+p.vx*dt,z=p.z+p.vz*dt
      const bed=this.curbs!.bed(x,z)
      p.y+=dt*p.vy
      if(bed>p.y+.018 && bed>p.bed+.06) {
        p.vx*=-.26;p.vz*=-.26 // trapped on the low side of the curb
      } else {
        p.x=x;p.z=z
        p.bed=bed<0?.16:bed
      }
      if(p.y<=p.bed) {
        p.y=p.bed
        p.vx*=.47;p.vz*=.47;p.roll*=.25
        p.vy=p.vy<-1.55 ? -p.vy*.21 : 0
        p.rest=t+3.5+7.7*p.phase
        if(bed<0 || this.ctx.city.waterAt(p.x,p.z) || this.ctx.city.at(p.x,p.z,.25) ||
           this.ctx.groundDamage?.(p.x,p.z)!==undefined)p.lost=true
      }
    }
    const c=this.ctx.camera.position
    for(const p of this.air){
      p.age+=dt
      if(p.age>=p.life || sq(p.x-c.x)+sq(p.z-c.z)>144 || p.y<.16){
        this.float(p,false)
        continue
      }
      if(this.pulses.length)this.impulse(p,dt,.47*scale)
      const a=p.phase*tau+t*(1.07+p.phase)
      const drag=dt*(p.tuft?1.85:3.4)
      p.vx+=((wx*(.118+.092*p.phase+.31*wet)+.33*Math.sin(a))*scale-p.vx)*drag
      p.vz+=((wz*(.132+.28*wet)+.46*Math.cos(a*1.29))*scale-p.vz)*drag
      p.vy+=((.22*Math.sin(a*1.44)-(p.tuft?.084:.01))*scale-p.vy)*drag
      p.x+=p.vx*dt;p.z+=p.vz*dt;p.y+=p.vy*dt
    }
    for(let j=this.pulses.length-1;j>=0;j--){
      const w=this.pulses[j]
      w.front+=dt*w.speed
      if(w.front>w.radius)this.pulses.splice(j,1)
    }
  }

  private force(p:Blade,frame:Frame,scale:number,dt:number) {
    for(const d of frame.disasters){
      const spin=d.type==='tornado'
      if(!spin && (d.type!=='singularity'||d.age>=8))continue
      const x=p.x-d.x,z=p.z-d.z,r2=x*x+z*z
      if(r2>=d.radius*d.radius)continue
      const r=Math.sqrt(r2)
      const lift=scale*sq(1-r/d.radius)*d.strength
      if(p.y===p.bed && lift<.31)continue
      const impulse=lift*dt
      p.vx-=impulse*(x*20+(spin?60*z:0))/(r+2)
      p.vz-=impulse*(z*20-(spin?60*x:0))/(r+2)
      p.vy+=impulse*(spin?37:32)
    }
  }
}
