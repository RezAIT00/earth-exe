import { Color, Matrix4 } from 'three'
import { clamp, rng } from '../../core/math'
import type { Context, Hit } from '../../core/types'
import { burned, fall, ground, impact, type Fall } from '../streets/fall'
import type { Site } from '../streets/layout'
import { axle, bb, crank, front, rear, tau, wheel } from './builder'

export const finishes=[0x286b71,0x9c3929,0xe5ddc5,0x274061,0x613c45,0x34453d,0xd18e29,0x6e9792,0x292a30,0x9baca6]
  .map(hex=>new Color(hex))
export interface Parked {
  rack:Site
  base:Matrix4
  x:number
  z:number
  option:number
  color:Color
  crank:number
  lean:number
  damage:number
  motion?:Fall & {pitch:number; roll:number; restingY:number}
  gone:boolean
  distance:number
}

const tyreEdge=Array.from({length:18},(_,i)=>[wheel+.325*Math.cos(tau*i/18),.325*Math.sin(tau*i/18)])

// A released bicycle can straddle the 135 mm kerb. Evaluate the back side
// of its silhouette on the higher pavement before minimising the rest pose.
function floorHeight(bike:Parked,angle:number,pitch:number,across:number,yaw:number) {
  const onRoad=.025+support(bike,angle,pitch)
  if(across<-.38)return onRoad+ground-.025
  if(across>2.34)return onRoad
  const cr=Math.cos(angle),sr=Math.sin(angle),cp=Math.cos(pitch),sp=Math.sin(pitch)
  const sy=Math.sin(yaw),cy=Math.cos(yaw)
  let h=onRoad
  function sample(x:number,y:number,z:number,r:number) {
    const u=cr*x-sr*y,v=sr*x+cr*y
    if(across-sy*u+cy*(sp*v+cp*z)<.98+r)h=Math.max(h,ground+r-cp*v+sp*z)
  }
  for(const [y,z] of tyreEdge) {
    sample(0,y,z+rear,.019)
    sample(0,y,z+front,.019)
  }
  for(const side of [-1,1]) {
    sample(side*.184,axle+side*crank*Math.cos(bike.crank),bb+side*crank*Math.sin(bike.crank),.013)
    sample(side*.08,.89,-.316,.014)
    if(bike.option===1)sample(side*.209,.843,.38,.015)
    else sample(side*.318,1.036,.379,.019)
    sample(side*.061,.783,-.646,.006)
  }
  return h
}

// Support function of the two tyres, grips, seat, pedals and optional bag.
// Calibration uses the same frame dimensions and pedal phase as the GPU.
export function support(bike:Parked,roll:number,pitch:number) {
  const a=Math.sin(roll)*Math.cos(pitch), b=Math.cos(roll)*Math.cos(pitch), c=-Math.sin(pitch)
  const side=Math.abs(a)
  const road=bike.option===1
  const tyres=.019+.325*Math.hypot(b,c)-b*wheel-Math.min(rear*c,front*c)
  const grip=road ? .209*side-.843*b-.38*c+.015 : .318*side-1.036*b-.379*c+.019
  const saddle=.081*side-.89*b+.315*c+.015
  const pedal=Math.abs(.184*a+crank*(b*Math.cos(bike.crank)+c*Math.sin(bike.crank)))
    -b*axle-c*bb+.049*Math.abs(c)+.01
  const bag=bike.option>=4 ? .195*a-.63*b+.51*c+.14*Math.abs(b)+.17*Math.abs(c) : 0
  const basket=bike.option===3||bike.option===5 ? .19*side-.9*b-.603*c+.11*Math.abs(b)+.14*Math.abs(c) : 0
  return Math.max(tyres,grip,saddle,pedal,bag,basket)
}

// Settle into the lowest centre of mass around the nearest broad side. Do
// this once on release, never as an iterative solve per display frame.
function settle(bike:Parked,m:Fall) {
  let pitch=0, roll=-Math.PI/2, best=Infinity, restingY=0
  const {rack}=bike, yaw=(bike.crank-3)*.17
  const across=(bike.x+m.dx*m.travel*1.045-rack.x)*Math.sin(rack.yaw)
    +(bike.z+m.dz*m.travel*1.045-rack.z)*Math.cos(rack.yaw)
  for(let delta=.27;delta>.006;delta*=.5) {
    const r=roll,p=pitch
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++) {
      const a=r+i*delta, b=p+j*delta
      const base=floorHeight(bike,a,b,across,yaw)
      const y=base+.513*Math.cos(a)*Math.cos(b)+.022*Math.sin(b)
      if(y<best) {best=y;roll=a;pitch=b;restingY=base}
    }
  }
  return {...m,pitch,roll,restingY}
}

export function parking(ctx:Context,sites:Site[]) {
  const bikes:Parked[]=[]
  let active=true
  for(const rack of sites) {
    if(rack.kind!=='rack'||rack.park)continue
    const random=rng(rack.seed^0x4bfe035b)
    if(random()<.29)continue
    const c=Math.cos(rack.yaw),s=Math.sin(rack.yaw)
    const pair=random()<.37
    for(const hoop of pair?[.85,0]:[random()<.5?.85:0]) {
      // The street rack has 3 hoops, 850 mm apart. Its local +Z faces the
      // road. Tuck the front tyre in from the kerb and lean towards the hoop.
      const right=hoop-.184, depth=-.158+(random()-.5)*.018
      const x=rack.x+right*c+depth*s,z=rack.z-right*s+depth*c
      let blocked=false
      for(const a of [-.86,-.44,0,.54,.90]) {
        const px=x+s*a,pz=z+c*a
        if(ctx.city.at(px,pz,.8)||ctx.city.waterAt(px,pz)||Math.max(Math.abs(px),Math.abs(pz))>ctx.city.map.radius)blocked=true
      }
      if(blocked)continue
      const lean=-.083-.024*random()
      const base=new Matrix4().makeRotationY(rack.yaw).multiply(new Matrix4().makeRotationZ(lean))
      base.setPosition(x,ground,z)
      const variant=random()
      const bike:Parked={rack,base,x,z,lean,option:variant<.42?1:variant<.6?0:variant<.81?3:variant<.95?4:5,
        color:finishes[Math.floor(random()*finishes.length)],crank:tau*random(),damage:0,gone:false,distance:0}
      bikes.push(bike)
      const present=()=>active&&!bike.motion&&!bike.gone
      ctx.props?.put(x,z,rack.yaw,.175,1.68,1.05,present,ground)
      ctx.props?.put(x+s*.416+c*.09,z+c*.416-s*.09,rack.yaw,bike.option===1?.41:.61,.17,1.22,present,.95)
    }
  }
  function hit(h:Hit) {
    if(!(h.radius>0&&h.energy>0&&Number.isFinite(h.x+h.z+h.radius)))return
    for(const b of bikes) {
      const r=b.rack
      const d=(r.x-h.x)**2+(r.z-h.z)**2
      if(b.gone||d>h.radius*h.radius)continue
      if(burned(r,h)&&ctx.groundDamage?.(r.x,r.z)!==undefined){
        b.gone=true
        continue
      }
      if(b.motion)continue
      // Use the same resistance, fall time and blast vector as the actual
      // rack. Once dislodged, the bicycle tumbles about its longitudinal axis.
      b.damage=impact(r,h,b.damage)
      if(b.damage>=1)b.motion=settle(b,fall(r,h,ctx.frame.time,ctx.frame.reducedMotion))
    }
  }
  return {
    bikes,hit,
    reset(){ for(const b of bikes){b.damage=0;b.gone=false;b.motion=undefined} },
    dispose(){active=false;bikes.length=0},
  }
}

const roll=new Matrix4(),pitch=new Matrix4()
export function pose(out:Matrix4,bike:Parked,now:number,ctx:Context) {
  const m=bike.motion
  if(!m)return out.copy(bike.base)
  const elapsed=(now-m.start)/m.duration, t=clamp(elapsed,0,1), bounce=clamp((elapsed-1)/.34,0,1)
  const rebound=4*bounce*(1-bounce)
  const travel=m.travel*(t+.045*bounce)
  const {rack}=bike,c=Math.cos(rack.yaw),s=Math.sin(rack.yaw)
  const spread=(bike.x-rack.x)*c-(bike.z-rack.z)*s
  const slide=(spread>.2?1:-1)*t*(.22+.11*bike.crank)
  const x=bike.x+m.dx*travel+c*slide,z=bike.z+m.dz*travel-s*slide
  const f=t*t-.072*rebound, a=bike.lean+(m.roll-bike.lean)*f-tau*t*m.turns, b=m.pitch*f
  const yaw=(bike.crank-3)*.17*t, damage=ctx.groundDamage?.(x,z)
  const floor=damage!==undefined ? damage+support(bike,a,b) :
    elapsed>=1.34 ? m.restingY : floorHeight(bike,a,b,(x-rack.x)*s+(z-rack.z)*c,yaw)
  const lift=4*t*(1-t)*m.height+.097*rebound*m.height
  return out.makeRotationY(bike.rack.yaw+yaw)
    .multiply(pitch.makeRotationX(b)).multiply(roll.makeRotationZ(a)).setPosition(x,floor+lift,z)
}
