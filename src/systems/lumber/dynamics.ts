import { Quaternion, Vector3, Vector4 } from 'three'
import type { Context, Section } from '../../core/types'
import { clamp } from '../../core/math'
import { Air, Body, Pavement, support } from '../debris/physics'
import type { Home } from '../homes/contract'
import type { Part } from './parts'
import { Stock } from './joinery'

export const up=new Vector3(0,1,0)
const tilt=new Quaternion(),turn=new Quaternion(),n=new Vector3()
export class Piece extends Body {
  state:'air'|'rest'|'float'|'heap'|'empty'='empty'
  house!:Home
  slab?:Section
  // A pile may rest on the compressed section instead of pavement.
  deck=-Infinity
  heat=0
  source=new Vector4()
  stain=0
  finish=Stock.Pine
  wet=0
  constructor(readonly type:Part,readonly base:number){super()}

  spawn(home:Home,heat:number,stain:number,at:Vector3,time:number){
    this.house=home
    this.slab=undefined
    this.state='air'
    this.deck=-Infinity
    this.age=this.hits=this.yaw=this.wet=0
    this.finish=Stock.Pine
    this.heat=heat
    this.source.set(at.x,at.y+1.34,at.z,time)
    this.stain=stain
    this.size.setScalar(1)
    this.v.setScalar(0)
    this.spin.setScalar(0)
    this.rotation.identity()
  }
  get heavy(){return this.type==='truss'||this.type==='porch'}
}

// Read the same wind, disaster fields, road bands and impact terrain as the
// district debris. The grass and residential approach slabs sit above land.
export class Dynamics {
  ground:Pavement
  air:Air
  constructor(private ctx:Context) {
    this.ground=new Pavement(ctx.city,ctx)
    this.air=new Air(ctx)
  }
  level(x:number,z:number) {
    const damage=this.ground.damage(x,z)
    if(damage!==undefined)return damage
    const y=this.ground.paving(x,z)
    return y===0?.177:y
  }
  seat(b:Piece,ground:number) {
    const {p}=b
    this.ground.normal(p.x,p.z,b.size.x,n)
    b.ground=ground
    const deck=b.deck>ground
    if(deck)n.copy(up)
    b.rotation.setFromAxisAngle(up,b.yaw).premultiply(tilt.setFromUnitVectors(up,n))
    const gap=b.heavy?-.012:(.002-b.base*b.size.y)/n.y
    p.y=Math.max(ground,b.deck)+gap
    b.state=b.heavy?'heap':'rest'
    b.v.setScalar(0)
  }

  step(b:Piece,points:Float32Array,dt:number,probe:boolean) {
    const {p,v,spin,rotation}=b
    if(b.state==='heap'&&b.slab?.phase!=='settled'){
      b.state='empty'
      return true
    }
    if(b.state==='rest'||b.state==='heap'){
      if(!probe)return false
      const ground=this.level(p.x,p.z),water=this.ctx.waterHeight(p.x,p.z)
      if(water>ground+.057&&!b.heavy)b.state='float'
      else {
        const wet=water>p.y+.05?1:Math.max(0,b.wet-.033)
        if(wet===b.wet&&ground===b.ground)return false
        b.wet=wet
        this.seat(b,ground)
        return true
      }
    }
    b.age+=dt
    if(b.state==='float'){
      const ground=this.level(p.x,p.z),water=this.ctx.waterHeight(p.x,p.z)
      if(water<=ground+.034){
        this.seat(b,ground)
        return true
      }
      const frame=this.ctx.frame
      let x=frame.wind.x*.09,z=frame.wind.y*.09
      for(const d of frame.disasters)if(d.type==='wave'&&d.age<d.duration){
        const dx=p.x-d.x,dz=p.z-d.z
        if(Math.abs(dx*d.dz-dz*d.dx)<d.radius&&Math.abs(dx*d.dx+dz*d.dz)<160){
          x+=d.dx*clamp(water*1.6,1,14);z+=d.dz*clamp(water*1.6,1,14)
        }
      }
      v.x+=(x-v.x)*dt*3.2;v.z+=(z-v.z)*dt*3.2;v.y=0
      p.x+=v.x*dt;p.z+=v.z*dt
      b.wet=1
      b.yaw+=dt*.29*(b.stain-.5)
      p.y=water+.012*Math.sin(frame.time*3+b.stain*16)
      const span=.49
      n.set(water-this.ctx.waterHeight(p.x+span,p.z),span,water-this.ctx.waterHeight(p.x,p.z+span)).normalize()
      rotation.slerp(turn.setFromAxisAngle(up,b.yaw).premultiply(tilt.setFromUnitVectors(up,n)),Math.min(1,dt*6))
      return true
    }
    if(b.age>23||!this.air.advect(b,dt)){
      b.state='empty'
      return true
    }
    p.addScaledVector(v,dt)
    rotation.premultiply(turn.set(spin.x*dt*.5,spin.y*dt*.5,spin.z*dt*.5,1)).normalize()
    spin.multiplyScalar(1-dt*.093)
    if(b.hits)rotation.slerp(turn.setFromAxisAngle(up,b.yaw),Math.min(1,dt*9))
    if(probe)this.ground.deflect(b,dt*4)
    if(p.y>13+b.radius&&!this.ctx.frame.disasters.length)return true
    const water=this.ctx.waterHeight(p.x,p.z)
    if(p.y>Math.max(12,water)+b.radius)return true
    if(p.y>Math.max(this.ground.damage(p.x,p.z)??.18,water)+b.radius)return true
    const ground=this.level(p.x,p.z)
    const depth=support(b,points)
    if(p.y>Math.max(water,ground)+depth)return true
    if(water>ground+.04) {
      if(b.type==='sheet') {b.state='empty';return true}
      b.state='float';b.wet=1
      v.multiplyScalar(.22)
      return true
    }
    if(ground===-1.8) {b.state='empty';return true}
    p.y=ground+depth
    if(v.y>0)return true
    const bounce=-v.y*(b.type==='sheet'?.16:.31)
    if(++b.hits<3&&bounce>.78) {
      v.y=Math.min(6,bounce)
      v.x*=.43;v.z*=.43
      spin.multiplyScalar(.31)
      spin.x+=v.z*.36;spin.z-=v.x*.36
      return true
    }
    this.seat(b,ground)
    return true
  }
}
