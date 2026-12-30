import type { Context, Disaster } from '../../../core/types'

// The crown fails in runs, with brief arrests as each new shelf takes the
// load. All times here are ticks. Rendering and terrain queries sample the
// same continuous curve, independently of how many frames were displayed.
const slips = [
  [24, 60, .18, .82],
  [72, 119, .36, 1.00],
  [134, 190, .57, 1.12],
  [203, 258, .80, 1.18],
  [270, 321, .92, .94],
  [334, 370, 1, 1.08],
] as const

export function fractionAt(seconds:number):number {
  const tick=seconds*60
  if(tick>=370)return 1
  let previous=0
  for(const [start,end,fraction] of slips){
    if(tick<=start)return previous
    if(tick<end){
      const u=(tick-start)/(end-start)
      return previous+(fraction-previous)*u*u*(3-2*u)
    }
    previous=fraction
  }
  return previous
}

// Inverse smoothstep. A slab lets go when the cut reaches its support.
export function releaseAt(fraction:number):number {
  let previous=0
  for(const [start,end,next] of slips){
    if(fraction<=next){
      const v=(Math.max(0,fraction)-previous)/(next-previous)
      return (start+(end-start)*(.5-Math.sin(Math.asin(1-2*v)/3)))/60
    }
    previous=next
  }
  return 370/60
}

export function opening(d:Disaster):number {
  return d.radius*fractionAt(d.age)
}

// Piecewise planar in a radial section. The outer apron of loose soil
// steepens into the foot of the vertical scarp. Values are in metres.
export function bed(radius:number,r:number):number {
  return -.64*radius
    + .08*Math.max(0,r-.25*radius)
    + .20*Math.max(0,r-.55*radius)
    + .10*Math.max(0,r-.80*radius)
}

export function floorAt(d:Disaster,r:number):number {
  const radius=opening(d)
  return radius>0 ? bed(radius,Math.min(radius,r)) : 0
}

export function pulse(ctx:Context,d:Disaster,tick:number):void {
  let force=tick===44 ? .48 : 0
  for(const [,end,,energy] of slips)if(tick===end)force=energy
  if(!force)return
  const {x,y,z,type,dx,dz,strength,seed}=d
  ctx.hit({type,x,y,z,dx,dz,radius:opening(d),energy:force*strength,
    seed:(seed^Math.imul(tick,0x9e3779b1))>>>0})
}
