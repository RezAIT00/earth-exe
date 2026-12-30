import type {XZ} from '../../core/types'
import {circle,rectangle} from './plan'
import type {Site} from './sites'

// The two halves have a common survey origin at the middle of the span.
// +x points towards the observatory, +z towards the Burj. Each building
// owns its half of both decks, including the collision and fracture planes.
export const bridgeBase=198.75, poolDeck=bridgeBase+22
export type Plate={x:number,z:number,rx:number,rz:number}
export function ellipse({x,z,rx,rz}:Plate,n:number,offset=0):XZ[]{
  return Array.from({length:n},(_,i)=>{
    const a=i*Math.PI*2/n
    return [x+(rx+offset)*Math.cos(a),z+(rz+offset)*Math.sin(a)]
  })
}

// x, back and front edges of the curving ballroom and arrival podium.
// Sampling both edges together allows a concave roof to be built in bays.
type Bay=[number,number,number]
const seam:Bay=[0,-38.95,38.15]
const west:Bay[]=[
  [-99,-9.2,-7.8],[-96,-10.35,-.25],[-88.3,-12.8,10.8],[-76.5,-16.55,32.2],
  [-71.9,-18,45],[-69.7,-18.63,54.8],[-63.7,-20.57,66.6],[-57.2,-22.63,71.4],
  [-48.2,-25.44,71.9],[-34.7,-29.24,66.5],[-24.5,-32.09,55.3],[-13.4,-35.2,46],seam
]
const east:Bay[]=[
  seam,[11.3,-42.12,33.4],[32.1,-47.97,27.3],[44.7,-51.5,24.2],[53.3,-52.1,22.1],
  [60.9,-51.6,19.59],[68.1,-49.1,17.23],[74.2,-45.1,15.08],[81.6,-38.12,12.2],
  [88.6,-29.8,6.9],[93.9,-19.8,1.42],[95.2,-9.9,-6]
]
function plate(x:number,rx:number,rz:number,z=0):Plate{return {x,z,rx,rz}}
export type SkyTower={
  id:string; name:string; height:number; bays:Bay[]; shaft:Plate; crown:[number,Plate][]
}
export const skyView:SkyTower[]=[
  {id:'skyview-west',name:'Address Sky View · Residences',height:260.85,bays:west,
    shaft:plate(-47.6,32.85,15.45),
    crown:[[poolDeck,plate(-53.2,26.85,13.8,-2.1)],[230.75,plate(-54.2,25.85,13.6,-1.97)],
      [240.75,plate(-55.3,24.75,13.4,-1.81)],[250.75,plate(-56.3,23.75,13.03,-1.58)],
      [255.75,plate(-56.5,22.42,12.23,-1.48)]]},
  {id:'skyview-east',name:'Address Sky View · Sky Views Observatory',height:237.45,bays:east,
    shaft:plate(47.6,31.8,13.65),
    crown:[[poolDeck,plate(49.2,22.76,10.6,-2.7)],[226.15,plate(49.2,20.24,9.78,-3.13)],
      [231.55,plate(49.2,17.54,9.14,-3.47)]]}
]
export const walk:Plate=plate(69.45,32.15,11.27,-.26)
export function pavilion(t:SkyTower):Plate{
  return t.shaft.x<0?plate(-15,12.8,7.18,24):plate(17,12.8,7.18,-24)
}
export function podiumRing(bays:Bay[]):XZ[]{
  return [...bays.map(([x,a]):XZ=>[x,a]),...bays.map(([x,,b]):XZ=>[x,b]).reverse()]
}
function towerSite(t:SkyTower):Site{
  const observation=t.shaft.x>0
  const foot=podiumRing(t.bays),shaft=ellipse(t.shaft,24)
  const span=rectangle(42.5,30,observation?21.25:-21.25)
  const walkRing=ellipse(walk,24)
  const supports:[number,XZ[][]][]=[[0,[foot]],[15,[shaft,ellipse(pavilion(t),16)]],
    [20.74,[shaft]],[bridgeBase,[shaft,span]]]
  // Include the cantilever in the broad phase. Its bearings only exist
  // at the two observation floors, leaving the plaza below it accessible.
  const plan=observation
    ?[...foot.slice(0,t.bays.length),[102,-6] as XZ,[102,5] as XZ,...foot.slice(t.bays.length+2)]
    :foot
  const tiers:[number,XZ[]][]=[[15,shaft],[20.74,shaft],[bridgeBase,rectangle(81,31,observation?40.5:-40.5)]]
  if(observation){
    tiers.push([212,rectangle(102,31,51)])
    supports.push([212,[shaft,span,walkRing]])
  }
  for(const [y,top] of t.crown){
    const ring=ellipse(top,24)
    tiers.push([y,ring])
    supports.push([y,[ring]])
  }
  return {id:t.id,name:t.name,height:t.height,lat:25.201461932,lon:55.2706575853,angle:-36.55,
    plan,tiers,supports,pieces:[shaft,...t.bays.slice(1).map((b,i)=>podiumRing([t.bays[i],b]))]}
}

// The lakefront hotel has a separate 20 m ballroom outline in the map.
// The upper floors follow the asymmetric, pointed plan of the 307 m part.
export const downtownBase:XZ[]=[
  [-48.2,-.1],[-46.1,-7.3],[-37.9,-13.4],[8.2,-92.8],[26.2,-112.4],
  [34.8,-117.8],[46.7,-119.7],[60.3,-116.4],[68.8,-111.3],[79,-101.6],
  [83.3,-86.6],[74.9,-62.7],[70.5,-28.7],[60.4,-5.1],[44.8,10.6],
  [26.4,28.5],[11.7,36.1],[-9.9,37.1],[-24.2,32.9],[-36.2,27.5],[-44.7,18]
]
const leaf:XZ[]=[
  [-41.3,2.6],[-40.7,-5.9],[-37.9,-12.6],[-32.5,-17.9],[-26,-20.7],[-19.5,-21.52],
  [-12.7,-21.81],[-6,-21.53],[.7,-20.7],[10,-19.1],[17,-16.51],[23.5,-13.45],
  [29.5,-10.12],[35,-6.4],[40,-1.6],[41.3,.9],[40.7,3.3],[34.6,7.6],[18.3,16.1],
  [11.8,18.9],[2.2,20.7],[-8.9,20.7],[-21.3,18.2],[-33.5,14.1],[-39.7,8.9]
]
export const hotelLevels=[
  {base:20,top:166,x:0,width:1,depth:1,floors:37},
  {base:166,top:206,x:3,width:.88,depth:.88,floors:10},
  {base:206,top:246,x:6,width:.76,depth:.75,floors:10},
  {base:246,top:258,x:8,width:.68,depth:.65,floors:3}
]
export function hotelPlan(level:typeof hotelLevels[number],scale=1):XZ[]{
  return leaf.map(([x,z])=>[level.x+x*level.width*scale,z*level.depth*scale])
}
export const needles=[27.4,31.8]
export function sailEdge(u:number){
  return {x:-22+56*u,h:259.68+26.32*(1-(1-u)**1.82),z:3.1+1.87*Math.sin(u*Math.PI)}
}
function screen(y:number):XZ[]{
  const start=1-Math.min(1,(286-y)/26.32)**(1/1.82)
  return podiumRing(Array.from({length:9},(_,k)=>{
    const {x,z}=sailEdge(start+(1-start)*k/8)
    return [x,-z,z]
  }))
}
const downtown:Site={
  id:'address-downtown',name:'Address Downtown',height:307,
  lat:25.1940265764,lon:55.2789105559,angle:-75.9,plan:downtownBase,
  pieces:[hotelPlan(hotelLevels[0]),rectangle(44,65,32,-54)],
  tiers:[...hotelLevels.map((level):[number,XZ[]]=>[level.base,hotelPlan(level)]),
    ...[258,264,269,274,279,283].map((y):[number,XZ[]]=>[y,screen(y)]),
    [286,rectangle(6.3,1.58,29.6)]],
  supports:[[286,needles.map(x=>circle(.58,8,x,0))]]
}
export const dubaiSites:Site[]=[...skyView.map(towerSite),downtown]
