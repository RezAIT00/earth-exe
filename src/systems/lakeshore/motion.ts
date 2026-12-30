import * as T from 'three'
import { clamp, rng } from '../../core/math'
import type { Context,Hit } from '../../core/types'
import { beachFloor, type Strip } from './sites'

// Individual pieces use absolute simulation time. A frame skipped during a
// blast or held at pause produces the same pose at the next displayed tick.
export class Body {
  readonly rest:T.Matrix4
  readonly pose:T.Matrix4
  start=Infinity
  vx=0;vy=0;vz=0;spin=0;axis=0
  removed=false; afloat=false; dirty=false; done=false
  block?:[number,number,number]
  constructor(readonly x:number,readonly y:number,readonly z:number,readonly yaw:number,readonly force:number,readonly id:number){
    this.rest=new T.Matrix4().makeRotationY(yaw).setPosition(x,y,z)
    this.pose=this.rest.clone()
  }
  get standing(){return this.start===Infinity}
}

export class Motion {
  bodies:Body[]=[]
  active:Body[]=[]
  private euler=new T.Euler()
  private matrix=new T.Matrix4()
  constructor(readonly ctx:Context,readonly strips:Strip[]){}
  body(x:number,y:number,z:number,yaw:number,resistance:number,block?:[number,number,number]){
    const b=new Body(x,y,z,yaw,resistance,this.bodies.length)
    this.bodies.push(b)
    b.block=block
    if(block)this.ctx.props?.put(x,z,yaw,block[0],block[1],y+block[2],()=>b.standing,y-.1)
    return b
  }
  hit(h:Hit){
    if(h.type==='burn'||h.radius<1)return
    const wave=h.type==='wave',pull=h.type==='singularity',twister=h.type==='tornado'
    const radius=h.radius, r2=radius*radius
    for(const b of this.bodies){
      if(!b.standing)continue
      const x=b.x-h.x,z=b.z-h.z,d2=x*x+z*z
      if(d2>r2||d2<(h.innerRadius??0)**2)continue
      const d=Math.max(.3,Math.sqrt(d2))
      if(wave&&(Math.abs(x*(h.dx??0)+z*(h.dz??0))>78||this.ctx.waterHeight(b.x,b.z)<b.y+.35))continue
      const energy=h.energy*(1-d/(h.reach??radius))*(wave?3.1:twister?5.6:pull?13:h.type==='quake'?1.27:1)
      if(energy<b.force)continue
      const random=rng(h.seed^Math.imul(b.id+19,131397))
      const speed=(wave?12:4+10*energy)*(random()*.39+.74)
      const side=(random()-.5)*.44
      const dx=wave?h.dx??0:pull?-x/d:twister?-z/d:x/d
      const dz=wave?h.dz??0:pull?-z/d:twister?x/d:z/d
      b.vx=(dx-side*dz)*speed;b.vz=(dz+side*dx)*speed
      b.vy=wave?3:clamp((random()+.57)*energy*8,3,25)
      b.spin=(random()-.5)*5;b.axis=random()*Math.PI*2
      b.start=this.ctx.frame.time
      b.afloat=wave
      b.dirty=true
      this.active.push(b)
    }
  }
  advance(){
    const t=this.ctx.frame.time
    for(const b of this.active){
      if(b.done)continue
      // Clamp the horizontal drift to an analytical flight time. An impact
      // that finished off camera then lands in exactly the same place.
      const duration=b.afloat?5.6:b.vy/4.905
      const age=clamp(t-b.start,0,duration)
      const run=(1-Math.exp(-.68*age))/.68
      const x=b.x+b.vx*run,z=b.z+b.vz*run
      const bed=beachFloor(this.strips,x,z)
      const floor=this.ctx.groundDamage?.(x,z)??bed??(this.ctx.city.waterAt(x,z)?-3.2:.16)
      let y=b.y+age*(b.vy-4.905*age)
      if(b.afloat){
        const sea=this.ctx.waterHeight(x,z)
        if(sea>floor)y=Math.max(y,Math.min(9,b.y+4*age,sea-.41)-age*.19)
      }else y=Math.max(floor,y+(floor-b.y)*(age/duration)**2)
      let angle=b.spin*age
      if(age===duration||b.afloat&&y<floor){
        b.removed=floor< -1.9||b.afloat
        b.done=true
        y=floor+.044
        angle=1.56
      }
      this.euler.set(Math.cos(b.axis)*angle,b.yaw+b.spin*run,Math.sin(b.axis)*angle,'YXZ')
      b.pose.copy(this.matrix.makeRotationFromEuler(this.euler)).setPosition(x,y,z)
      b.dirty=true
    }
  }
  reset(){
    for(const b of this.active){
      b.pose.copy(b.rest);b.start=Infinity;b.done=b.removed=b.afloat=false;b.dirty=true
    }
    this.active.length=0
  }
  dispose(){for(const b of this.bodies)b.start=-1;this.bodies.length=this.active.length=0}
}
