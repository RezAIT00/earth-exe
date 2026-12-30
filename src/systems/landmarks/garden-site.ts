import type {Site} from './sites'
import type {MapData,XZ} from '../../core/types'
import {circle} from './plan'

// Local east and south metres in the Singapore district. The station of
// each core comes from the corresponding map footprint, not a regular grid.
export const grove=[
  // easting, southing, tip, crown radius, planted shaft radius
  [771.9,229.2,50,18.65,6.16], [797,186,45,15.18,4.28],
  [749,269,36,13.81,4.28], [733,190,41,14.62,3.68],
  [815,223,41,13.55,3.74], [719,223,41,14.6,3.93],
  [825,250,41,13.79,3.51], [793,261,41,14.19,3.63],
  [762,175,41,13.97,3.51], [824,167,41,13.72,3.68],
  [832,201,30,11.8,3.25], [742,300,36,12.56,3.41]
] as const
export function gardenPosition(x:number,z:number){
  const scale=Math.PI*6378137/180
  return {lat:1.284-z/scale,lon:103.857+x/(scale*Math.cos(1.284*Math.PI/180))}
}
export const treeId=(i:number)=>i?'grove-'+i:'grove-observatory'

function tree(i:number):Site{
  const [x,z,h,r,stem]=grove[i],plan=circle(r,20)
  const core=circle(stem*1.23,14)
  const ledge=circle(i===0?10.8:i<=2?7.3:stem*1.08,16)
  const flare=circle(i===0?12.3:r*.62,16)
  return {
    id:treeId(i),name:i===0?'Supertree Observatory':'Supertree '+(i+1),
    ...gardenPosition(x,z),height:h,angle:0,plan,
    pieces:[circle(i===0?14.71:i<=2?9.52:8.36,14)],
    plaza:circle(stem*(i===0?2.83:2.2),22),
    tiers:[[20.45,ledge],[i===1||i===2?22:23.6,core],[h*.84,flare],[h*.931,plan]],
    supports:[[0,[core]]],
  }
}

// Meridian sections of the conservatories, including the skew between the
// waterfront and the shorter garden elevation. X is the long shell axis.
export const halls=[
  {id:'flower-dome',name:'Flower Dome',x:852,z:-58,angle:22,height:38,length:84,water:45,park:53,arches:18},
  {id:'cloud-forest',name:'Cloud Forest',x:1006,z:14,angle:36,height:58,length:59,water:39,park:46,arches:12},
] as const
export type Hall=typeof halls[number]
export function section(a:Hall,u:number){
  const cloud=a.id==='cloud-forest',k=Math.max(0,1-u*u)
  const coast=-a.water*k**.61-5.1*u*u
  const garden=a.park*(1-Math.min(1,Math.abs(u))**1.74)**.81-3.4*u*u
  const rise=cloud?k**.46*(.94+.31*u):k**.56*(.96-.218*u)
  return {x:a.length*u,coast,garden,rise}
}

function hall(a:Hall):Site{
  const plan:XZ[]=[]
  for(let i=0;i<=20;i++){
    const {x,coast,garden}=section(a,-1+i/10)
    plan.splice(i,0,[x,coast],[x,garden])
  }
  const cloud=a.id==='cloud-forest'
  const stepped=(s:number)=>plan.map(([x,z]):XZ=>[x*s+(cloud?19:-16)*(1-s),z*s-14*(1-s)])
  return {id:a.id,name:a.name,...gardenPosition(a.x,a.z),height:a.height,angle:a.angle,
    plan,plaza:plan.map(([x,z]):XZ=>[x*1.079,z*1.148]),tiers:[[a.height*.46,stepped(.9)],[a.height*.7,stepped(.73)],[a.height*.89,stepped(.48)]]}
}
export const gardens:Site[]=[...grove.map((_,i)=>tree(i)),...halls.map(hall)]

// A walking loop surrounds the oval event lawn. Keep this local to the
// shipped district. Other map pins already carry their own paths and plazas.
export function gardenWalks(map:MapData){
  if(map.id!=='g1880252'||map.buildings.some(f=>f.kind==='landmark:grove-observatory'))return
  const walk=(path:XZ[],width:number)=>map.roads.push({kind:'footway',width,path})
  const apron=(rx:number,rz:number)=>circle(1,44).map(([x,z]):XZ=>[769+x*rx-6*z,221+z*rz])
  map.areas.push({kind:'plaza',outline:apron(41.7,40.6),holes:[apron(33.2,32.1).reverse()]})
  // The garden droplet and the access routes to both ends of the skyway.
  walk([[699,246],[713,247],[726,252],[736,259],[744,265],[768,269],[783,267],[798,253],[806,243],[819,241],[839,247],[858,240]],4.52)
  walk([[712,170],[715,190],[719,208],[725,222],[737,229],[749,230],[759,229]],4.51)
  walk([[770,217],[770,208],[773,200],[783,192],[795,191],[807,186],[820,174],[841,157]],5.2)
  walk([[791,232],[810,225],[824,213],[833,201],[846,192]],3.88)
  walk([[789,255],[798,270],[809,277],[825,277],[841,271],[856,259]],4.47)
  walk([[720,315],[735,303],[742,292],[745,279],[744,272]],4.6)
  walk([[738,190],[748,186],[761,183],[774,181],[782,179],[792,180]],4.24)
  walk([[690,16],[713,13],[742,1],[761,-12],[794,-18],[822,-9],[848,7],[868,15],[889,13],[910,5],[921,4],[934,20],[948,44],[970,60],[1003,75],[1037,74],[1067,58]],6.6)
  walk([[739,170],[748,147],[761,126],[774,114],[803,105],[818,96],[837,71],[842,47],[840,27],[834,3]],4.3)
}
