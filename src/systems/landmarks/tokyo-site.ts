import type {XZ} from '../../core/types'
import type {Site} from './sites'
import {turn,chamfered,rectangle,circle} from './plan'

const tau=2*Math.PI
export const tochoCenters=[-31.83,31.83]
export function tochoShaft(x:number,y:number):XZ[]{
  const p=y<176?chamfered(46,45.5,13):y<207?chamfered(45.6,44.7,16.1):
    y<237?chamfered(45.5,44.7,18.8):chamfered(31.7,31.7,12.9)
  return p.map(([u,v])=>[u+x,v])
}

// Each of the three rounded glass bays bulges out between the structural
// faces. A much smaller crown closes the roof over the mechanical floors.
export function cocoonRadius(y:number){
  const h=y/203.65
  return 27.72-7.46*(2*h-1)**2-3.93*h**6
}
export function petal(a:number,y:number,out=0){
  const r=cocoonRadius(y)
  return turn(a,r*(1-.054*Math.sin(a*3))+out,0)
}
export function weave(y:number){
  return Math.PI/3-.338*Math.sqrt(Math.max(0,1-((y-99)/85.5)**2))
}
export function cocoonRing(y:number,n:number){
  return circle(1,n).map(([x,z])=>petal(Math.atan2(z,x),y))
}

const shaftHeights=[154,176,207,237]
const tochoPlan:XZ[]=[[-55,-10.6],[-48.7,-10.6],[-48.7,-16.8],[-42.4,-16.8],[-42.4,-22.7],
  [-21.2,-22.7],[-21.2,-16.8],[21.2,-16.8],[21.2,-22.7],[42.4,-22.7],[42.4,-16.8],[48.7,-16.8],[48.7,-10.6],[55,-10.6]]
tochoPlan.push(...tochoPlan.map(([x,z]):XZ=>[x,-z]).reverse())
export const shinjuku:Site[]=[
  {id:'tocho',name:'Tokyo Metropolitan Government Building',lat:35.6894982,lon:139.6917144,angle:78.9,height:243,
   plan:tochoPlan,pieces:[rectangle(110,21.2),rectangle(97.4,33.6),...tochoCenters.map(x=>rectangle(21.2,45.4,x,0))],
   tiers:shaftHeights.map(y=>[y,chamfered(y<237?110:96,y<237?46:32,14)]),
   supports:shaftHeights.map(y=>[y,tochoCenters.map(x=>tochoShaft(x,y))])},
  {id:'cocoon',name:'Mode Gakuen Cocoon Tower',lat:35.6915967,lon:139.6969371,angle:24.8,height:203.65,
   plan:circle(30.1,30),
   tiers:[9,22,42,62,82,102,122,142,162,178,190,199].map(y=>[y,cocoonRing(y,30)]),
   supports:[[0,[cocoonRing(3.8,30)]]]}
]
