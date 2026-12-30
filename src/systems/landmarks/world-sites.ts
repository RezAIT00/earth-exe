import type {XZ} from '../../core/types'
import type {Site} from './sites'
import {parisSite} from './paris-site'

import {circle,turn} from './plan'
import {gardens} from './garden-site'
import {bayfront} from './bayfront-site'
import {baySites} from './marina-site'
import {london} from './london-site'
import {shinjuku} from './tokyo-site'
import {pudong} from './pudong-site'
import {souk} from './souk-site'
import {dubaiSites} from './dubai-site'
export {turn} from './plan'
const π=Math.PI

// Each wing gives up one bay in turn, measured from the same center used
// for the open-map spire. The final shaft has its own narrow strike profile.
export const wings=[
  [[35,62],[105,52],[200,43],[315,34],[460,25],[560,17]],
  [[35,62],[130,52],[235,43],[360,34],[520,25]],
  [[35,62],[70,52],[160,43],[270,34],[405,25],[580,17]]
] as const
export function halfWidth(length:number){
  return length>60?8.9:length>50?10.5:length>40?11.8:length>30?12.9:length>21?13.7:10
}
export function lobe(i:number,length:number,width:number,base:number,n:number){
  const a=i*2*π/3,ring:XZ[]=[]
  const inner=length>80?10:Math.min(7.85,length*.4)
  ring.push(turn(a,inner,-base))
  const depth=Math.min(width,length*.47)
  // The straight flank must be tangent to the end bay. Joining it at a
  // right angle can fold the first terrace triangle on the longest wing.
  const u=(inner-length+depth)/depth,v=base/width
  const inset=Math.atan2(u,v)+Math.acos(1/Math.max(1,Math.hypot(u,v)))
  for(let j=0;j<=n;j++){
    const t=(j/n-.5)*(π-2*inset)
    ring.push(turn(a,length-depth+Math.cos(t)*depth,Math.sin(t)*width))
  }
  ring.push(turn(a,inner,base))
  return ring
}
function floor(y:number):XZ[]{
  if(y>=760)return circle(1.62)
  if(y>=710)return circle(4)
  if(y>=660)return circle(8.6)
  if(y>=605)return circle(11.3)
  if(y>=580)return circle(13.5)
  const plate:XZ[]=[]
  for(let i=0;i<3;i++){
    const length=wings[i].find(([end])=>end>y)?.[1]??14
    const a=i*2*π/3
    if(y<15){
      plate.push(turn(a,18,-31.1),turn(a,21,-19),turn(a,71,-13),turn(a,94,0),turn(a,71,13),turn(a,21,19))
    }else if(length<=17){
      for(let j=-2;j<3;j++)plate.push(turn(a+j*.39,length,0))
    }else{
      const w=halfWidth(length)
      plate.push(turn(a,8,-13.69),turn(a,length-w*.68,-w),turn(a,length-w*.16,-w*.55),
        turn(a,length,0),turn(a,length-w*.16,w*.55),turn(a,length-w*.68,w))
    }
  }
  return plate
}
const tiers=[15,35,70,105,130,160,200,235,270,315,360,405,460,520,560,580,605,660,710,760]
const podium=Array.from({length:3},(_,i)=>
  [[5,-21],[71,-14],[94,0],[71,14],[5,21]].map(([x,z])=>turn(i*2*π/3,x,z)))
export const internationalSites:Site[]=[
  parisSite,...pudong,...shinjuku,...london,...baySites,...bayfront,...gardens,...dubaiSites,souk,
  {id:'khalifa',name:'Burj Khalifa',lat:25.1972183,lon:55.2741561,angle:-25.6,height:828,
    plan:floor(0),plaza:circle(79,36),pieces:[...podium,circle(36,18)],tiers:tiers.map(y=>[y,floor(y)])}
]
