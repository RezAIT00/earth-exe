import {clamp} from '../../core/math'

export const bounds={left:359,right:459,north:154,south:339}
export const inWood=(x:number,z:number)=>
  x>bounds.left&&x<bounds.right&&z>bounds.north&&z<bounds.south

export function smooth(v:number,start=0,end=1){
  const t=clamp((v-start)/(end-start),0,1)
  return t*t*(3-2*t)
}
export function trailX(z:number){
  return 404+6.7*Math.sin((z-204)*.068)+4.4*Math.cos(z*.152)+4.6*Math.sin(z*.041)
}
export function footway(x:number,z:number) {
  const north=Math.abs(x-trailX(z))
  const cross=Math.abs(z-246-5.8*Math.sin(.153*x)-.13*(x-394))
  return Math.min(north,cross*1.31)
}
export function clearing(x:number,z:number) {
  return 1-smooth(Math.hypot((x-422)*1.2,z-217),13,29)
}
export function edge(x:number,z:number) {
  return smooth(Math.min(x-bounds.left,bounds.right-x,z-bounds.north,bounds.south-z),0,7)
}
export function ground(x:number,z:number){
  const fringe=edge(x,z)
  const undulations=.49+.24*Math.sin(.154*x-.031*z)+.17*Math.cos(.211*z+.136*x)
    +.08*Math.sin(x*.411+z*.396)+.035*Math.sin(x*1.08-z*.806)
  const rise=1.29*Math.exp(-((x-388)**2+(z-268)**2)/165)+.85*Math.exp(-((x-399)**2+(z-193)**2)/218)
  const path=smooth(footway(x,z),.68,4.3)
  return .152+fringe*(.069+(undulations+rise)*(.55+.45*path)+.141*path)
}
// A narrow footpath through loose leaves, with an open glade to its east.
export function planting(x:number,z:number){
  const west=smooth(x,432,393)
  const patch=Math.sin(x*.32+Math.sin(.29*z))*.36+Math.cos(z*.183)*.22
  return smooth(footway(x,z),.66,2.37)*(.5+.37*west+patch)*(1.-.86*clearing(x,z))
}
