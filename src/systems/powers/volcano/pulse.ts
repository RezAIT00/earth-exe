import { rng } from '../../../core/math'
import type { Context, Disaster } from '../../../core/types'
import { course, face, spread, strikeAngle } from './terrain'

// Times are fixed steps. Every ballistic flight terminates in a separate
// gap between the moving fronts, even if several flights overlap in the air.
export const upheavals = [
  { tick:12, radius:.17, energy:1.42 }, { tick:52, radius:.38, energy:2.24 },
  { tick:106, radius:.57, energy:2.12 }, { tick:172, radius:.69, energy:1.06 },
]
const random = rng(187925)
export const bombs = [248,328,404,480,554,630,705,781,853,944,996,1066].map((tick,i) => {
  const angle = 2.4*i + random()*.74
  const reach = .72+.274*random(), size = random()
  const start = tick-(i===0 ? 151 : 158+Math.floor(random()*94))
  return { tick, start, x:reach*Math.cos(angle), z:reach*Math.sin(angle),
    rise:.27+.5*random(), radius:.054+.045*size, energy:.86+.74*size }
})

// The same affine transform is applied to the rock mesh, jets and courses.
// Y rotation in Three maps +X to -Z.
export function moundAt(d:Disaster,x:number,z:number):number|undefined {
  const px=(x-d.x)/d.radius, pz=(z-d.z)/d.radius
  if(d.age<.1 || px*px+pz*pz>1.34) return
  const a=strikeAngle(d.seed), c=Math.cos(a), s=Math.sin(a)
  const h=face((c*px-s*pz)/spread(d.seed),s*px+c*pz,d.age)
  if(h>0) return d.y+h*d.radius
}

type Strike = {tick:number; x:number; z:number; energy:number; radius:number}
const strikes=new Map<number,Strike>()
for(const event of upheavals) strikes.set(event.tick,{...event,x:0,z:0})
for(const bomb of bombs) strikes.set(bomb.tick,bomb)
for(let i=0;i<5;i++) {
  for(let j=0;j<10;j++) {
    const surge=j>=7
    const r=surge ? .50+.19*(j-7) : .34+.1*j
    const stream=course(i,r)
    const tick=Math.round(60*(surge ? stream.second : stream.first))
    strikes.set(tick,{tick,x:stream.x,z:stream.z,
      radius:surge ? .111 : .082,energy:surge ? .98 : .72})
  }
}

export function pulse(ctx:Context,d:Disaster,tick:number):void {
  const hit=strikes.get(tick)
  if(!hit) return
  const a=strikeAngle(d.seed), c=Math.cos(a), s=Math.sin(a)
  const x=hit.x*spread(d.seed), z=hit.z
  const u=c*x+s*z, v=-s*x+c*z, dist=Math.hypot(u,v)
  ctx.hit({ type:d.type,x:d.x+u*d.radius,y:d.y,z:d.z+v*d.radius,
    energy:hit.energy*d.strength,radius:hit.radius*d.radius,
    seed:(d.seed^Math.imul(tick,0x9e3779b1))>>>0,
    dx:dist>0 ? u/dist : d.dx, dz:dist>0 ? v/dist : d.dz })
  if(!dist && !ctx.frame.reducedMotion) {
    const eye=ctx.camera.position
    const range=Math.hypot(d.x-eye.x,d.y-eye.y,d.z-eye.z)
    ctx.shake(Math.min(.82,hit.energy*Math.sqrt(d.strength)*325/(900+range)))
  }
}
