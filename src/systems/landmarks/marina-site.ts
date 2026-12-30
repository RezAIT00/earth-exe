import type {XZ} from '../../core/types'
import type {Site} from './sites'
import {rectangle,circle} from './plan'

// Local east-south projection rotated along the hotel, with +z toward
// the water. The stations came from the open-map roof and tower outlines.
export const stations=[
  [-170.8,19.1,21.8],[-169.4,15.5,24.7],[-165.3,10.19,27.8],[-159.1,5.1,29.2],
  [-151.9,1.1,29.3],[-136.7,-6.57,26.6],[-125.1,-10,24.9],[-102.4,-16.4,21.8],
  [-80.7,-20.8,17.68],[-56.8,-24.9,13.96],[-46,-26.21,12.68],[-27.4,-28.5,11.03],
  [-9.6,-28.99,10],[7.9,-29.4,9.5],[24.3,-29.4,9.1],[42.4,-29.4,9.92],
  [63.6,-27.4,10.8],[68,-26.91,11.18],[86,-25.04,13.3],[113.3,-22.3,17.8],
  [134.2,-17.3,21.3],[159.7,-11.6,27.6],[165.4,-10.1,20.7],[168.87,-7.47,14.14],
  [170.8,1.5,6.1]
]
export const hotels=[
  {id:'sands-north',name:'Marina Bay Sands · Tower 3',from:0,to:10,x:-96.95,width:55.4,gap:5.41},
  {id:'sands-mid',name:'Marina Bay Sands · Tower 2',from:10,to:17,x:9.1,width:60.84,gap:22.6},
  {id:'sands-south',name:'Marina Bay Sands · Tower 1',from:17,to:24,x:125.49,width:58.7,gap:26.16}
]
export type Hotel=typeof hotels[number]
export function cross(x:number){
  const k=Math.max(1,stations.findIndex(s=>s[0]>=Math.min(stations.at(-1)![0],x)))
  const a=stations[k-1],b=stations[k],t=(x-a[0])/(b[0]-a[0])
  return [a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
}
export function arch(h:Hotel,y:number){
  return h.gap*Math.max(0,1-y/113)**2+.96*Math.sin(y/193*Math.PI)
}

export function hotelEdge(h:Hotel,x:number,y:number){
  const [lo,hi]=cross(x)
  const mid=(lo+hi)/2
  const open=arch(h,y)
  return [mid-13.61-.464*open,mid+13.61+.536*open] as XZ
}

function footprints(h:Hotel,y:number):XZ[][]{
  const l=h.x-h.width/2,u=h.x+h.width/2
  const [a,b]=hotelEdge(h,l,y),[c,d]=hotelEdge(h,u,y)
  const turn=(x:number,r:number,s:number):XZ[]=>[[l+x,a+r],[u+x,c+r],[u+x,d+s],[l+x,b+s]]
  const legs=y>=103||h.gap<9?[turn(0,0,0)]:[turn(0,0,-13.74),turn(0,13.74,0)]
  if(y<10.36){
    for(const [from,to] of corridors(h)){
      const z=cross(from)[1]-5.5,q=cross(to)[1]-5.5
      legs.push([[from,z-4.22],[to,q-4.22],[to,q+4.22],[from,z+4.22]])
    }
  }
  return legs
}
export function corridors(h:Hotel){
  const l=h.x-h.width/2,u=h.x+h.width/2
  return [[Math.max(l-31,stations[h.from][0]),l],[u,Math.min(u+28,stations[h.to][0])]]
    .filter(([from,to])=>to-from>=.9)
}
function roof(h:Hotel):XZ[]{
  const bays=stations.slice(h.from,h.to+1)
  return [...bays.map(([x,l]):XZ=>[x,l]),...bays.map(([x,,u]):XZ=>[x,u]).reverse()]
}
function hotel(h:Hotel):Site{
  const lo=stations[h.from][0],hi=stations[h.to][0],w=hi-lo
  const plan=rectangle(w,76,(lo+hi)/2)
  const floors=[0,10.36,35,53,70,90,103,143]
  return {...h,lat:1.2836900812,lon:103.8606651484,height:207,angle:115.6,
    plan,pieces:[rectangle(h.width+4,59,h.x,(cross(h.x)[0]+cross(h.x)[1])*.5)],
    tiers:[...floors.slice(1).map((y):[number,XZ[]]=>[y,rectangle(h.width+3,76,h.x)]),[190.5,roof(h)]],
    supports:floors.map(y=>[y,footprints(h,y+6)])}
}

export const petals=[60,54,45,30,26,24,25,28,32,42]
export const baySites:Site[]=[...hotels.map(hotel),
  {id:'artscience',draft:2.3,name:'ArtScience Museum',lat:1.28605714,lon:103.85927331,height:60,angle:-109,
    plan:circle(44,32),tiers:[[9,circle(19,22)],[17,circle(32,24)],[25,circle(39,24)],[33,circle(43.5,24)],[44,circle(43.5,24)]],
    supports:[[-2.3,[circle(10.51,18)]],...[25,33,44].map((y):[number,XZ[][]]=>[y,petals.flatMap((h,j)=>{
      if(y>=h)return []
      const a=j*Math.PI/5,r=y<33?30:36
      return [circle(y<33?11.14:9.27,12,r*Math.cos(a),r*Math.sin(a))]
    })])]}
]
