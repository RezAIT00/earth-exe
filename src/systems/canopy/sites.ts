import RBush, { type BBox } from 'rbush'
import { bounds, containsArea, contains } from '../../core/city'
import { clamp, rng } from '../../core/math'
import type { City, XZ } from '../../core/types'
import type { PropGrid } from '../../core/props'
import { localAt, worldAt, type Home } from '../homes/contract'
import { homeSites } from '../homes/layout'
import type { Site as StreetSite } from '../streets/layout'
import cover from './cover.json'
import {density} from './survey'

export type Species=0|1|2
export interface Plant {
  x:number; z:number; seed:number; yaw:number
  height:number; spread:number; species:Species; zone:'front'|'rear'|'verge'|'avenue'; bedYaw?:number; lift:number
}

const box=(x:number,z:number,r:number)=>({minX:x-r,minY:z-r,maxX:x+r,maxY:z+r})
type Obstacle=BBox&{x:number;z:number;r:number}
type Segment=BBox&{x:number;z:number;dx:number;dz:number;inv:number;half:number;road:boolean;parkway?:boolean;bridge?:boolean}
type Parcel=BBox&{h:Home}

function sqDist(x:number,z:number,a:XZ,b:XZ){
  const u=b[0]-a[0],v=b[1]-a[1]
  const t=clamp(((x-a[0])*u+(z-a[1])*v)/(u*u+v*v||1),0,1)
  return (x-a[0]-u*t)**2+(z-a[1]-v*t)**2
}
function reserve(h:Home,x:number,z:number){
  const [u,v]=localAt(h,x,z)
  const front=v-h.d*.5
  if(front>h.front+.2)return false
  if(h.garage)return front>-.3&&Math.abs(u)<Math.min(3.1,h.w*.442)+.94
  if(h.drive&&v> -h.d*.26-1.2&&Math.abs(u-h.drive*(h.w*.5+1.64))<2.47)return true
  if(front<-.42)return false
  const path=Math.abs(u-h.pathX)
  if(path<1.74||front<h.porchDepth+2.12&&path<h.porchWidth*.5+1.28)return true
  if(front<h.front-2&&front>h.front-4.05&&u> -h.w*.5-h.left-.7&&u<h.w*.5+h.right+.7)return true
  return false
}

/** Use the orthophoto only as a planting probability. The live footprints,
 * reservations and tree/fixture transforms are authoritative. */
export function planting(city:City,streets:StreetSite[],props?:PropGrid) {
  const homes=homeSites(city)
  const map=city.map,sites:Plant[]=[]
  const segments=new RBush<Segment>(),regions=new RBush<Parcel>(),occupied=new RBush<Obstacle>()
  const entries:Segment[]=[]
  for(const s of map.roads)for(let i=1;i<s.path.length;i++){
    const [x,z]=s.path[i-1],dx=s.path[i][0]-x,dz=s.path[i][1]-z,half=s.width/2
    const len=dx*dx+dz*dz
    if(len<.01)continue
    entries.push({x,z,dx,dz,half,inv:1/len,road:s.kind!=='service'&&s.width>5,parkway:s.parkway,bridge:s.bridge,
      minX:x+Math.min(0,dx)-half,maxX:x+Math.max(0,dx)+half,
      minY:z+Math.min(0,dz)-half,maxY:z+Math.max(0,dz)+half})
  }
  segments.load(entries)
  regions.load(homes.map(h=>{
    const {x1,x2,z1,z2}=bounds([-1,1].flatMap(k=>[-h.d*.5,h.d*.5+h.front].map(v=>worldAt(h,k*(h.w*.5+6),v))))
    return {h,minX:x1-1,maxX:x2+1,minY:z1-1,maxY:z2+1}
  }))
  const excluded=map.areas.map(a=>({a,...bounds(a.outline)}))
  occupied.load(streets.map(s=>{
    const r=s.kind==='tree'?Math.max(3.75,3.95*s.width):s.kind==='shelter'?4:s.kind==='lamp'||s.kind==='signal'?3.86:1.85
    return {x:s.x,z:s.z,r,...box(s.x,s.z,r)}
  }))
  function tryPlant(x:number,z:number,seed:number,zone:Plant['zone'],bedYaw?:number){
    if(Math.max(Math.abs(x),Math.abs(z))>map.radius-3)return false
    const verge=zone==='verge'
    const land=density(x,z),rand=rng(seed)
    const bloom=(verge||zone==='front')&&rand()<(verge?.098:.066)
    const species:Species=bloom?2:rand()<.56?0:1
    const young=bloom||rand()<(verge?.34:zone==='avenue'?.09:.17)*(1.34-.76*land)
    const mature=!young&&!verge
    // Keep a range of ages even along a single frontage. Fine trees cluster
    // in the gaps below taller, broad-leaved oak crowns.
    let height=bloom?4.76+2.54*rand():young?5.3+rand()*5.6:
      10.4+land*(mature?9.24:7.5)+(rand()+rand()-.52)*5.05
    if(verge&&!young)height*=.91
    let spread=height*(young?.43+.139*rand():mature?(species===1?.514:.464)+.102*rand():.41+.096*rand())
    const vicinity=box(x,z,10.3)
    for(const o of occupied.search(vicinity)){
      const between=(o.x-x)**2+(o.z-z)**2
      if(between<(o.r+(o.r<3?.64:Math.min(3.54,spread*.56)))**2)return false
    }
    for(const e of excluded){
      if(x<e.x1-1||x>e.x2+1||z<e.z1-1||z>e.z2+1)continue
      if(containsArea(x,z,e.a))return false
      const outline=e.a.outline
      for(let i=0;i<outline.length;i++)if(sqDist(x,z,outline[i],outline[(i+1)%outline.length])<1.21)return false
    }
    if(city.waterAt(x,z))return false
    let clearance=Infinity
    for(const seg of segments.search(vicinity)){
      const u=x-seg.x,v=z-seg.z
      const t=clamp((u*seg.dx+v*seg.dz)*seg.inv,0,1)
      const d=Math.hypot(u-t*seg.dx,v-t*seg.dz)-seg.half
      if(d<(verge&&seg.road?.796:seg.road?3.85:2.2))return false
      if(seg.road)clearance=Math.min(clearance,d)
    }
    if(verge&&clearance>1.29)return false
    for(const p of regions.search(box(x,z,.01)))if(reserve(p.h,x,z))return false
    let lift=0,minHeight=0
    for(const b of city.nearby(x,z,Math.max(8,spread*1.21))){
      if(contains(x,z,b.outline))return false
      let min=Infinity
      for(let i=0;i<b.outline.length;i++)min=Math.min(min,sqDist(x,z,b.outline[i],b.outline[(i+1)%b.outline.length]))
      if(min<(young?2.52:3.18)**2)return false
      // A mature tree can shade the roof of a lower house. Raise its first
      // branches above that eave. Clip the spread next to taller walls.
      if(min<(spread*1.21)**2){
        const gap=Math.sqrt(min)
        // A crown rises at its perimeter. Compare the branches that actually
        // reach the eave to the wall, avoiding a uniformly pruned tall pole.
        const fraction=.292+.15*clamp((gap/spread-.28)*1.26,0,1)
        const needed=(b.height+.56)/height-fraction
        if(needed<=0)minHeight=Math.max(minHeight,(b.height+.56)/fraction)
        else if(mature&&needed<.165)lift=Math.max(lift,needed)
        else spread=Math.min(spread,(gap-.32)*.845)
      }
    }
    if(lift===0&&spread<height*.315)height=Math.max(minHeight,spread/.315)
    if(props)for(const body of props.at(x,z)){
      if((body.x-x)**2+(body.z-z)**2>body.radius**2||!body.present())continue
      const q=body.outline
      if(contains(x,z,q))return false
      for(let j=0;j<q.length;j++)if(sqDist(x,z,q[j],q[(j+1)%q.length])<.88)return false
    }
    const r=clamp(spread*.584,3.33,5.17)
    occupied.insert({x,z,r,...box(x,z,r)})
    sites.push({x,z,seed,zone,species,height,spread,bedYaw,lift,yaw:rand()*Math.PI*2})
    return true
  }
  for(const h of homes){
    if(h.garage||h.front<7)continue
    const seed=h.seed^148309,rand=rng(seed)
    const points:{x:number;z:number;score:number}[]=[]
    for(const side of [-1,1])for(let k=0;k<3;k++){
      const margin=side<0?h.left:h.right
      const span=h.w*.5+margin-1.43
      const depth=h.front-4.46
      if(span<1.96||depth<3.38)continue
      const distance=3.38+(depth-3.38)*(.21+.32*k+rand()*.12)
      const u=side*span*(.59+rand()*.38)
      const [x,z]=worldAt(h,u,h.d*.5+distance)
      points.push({x,z,score:density(x,z)+rand()*.34+distance*.012})
    }
    points.sort((a,b)=>b.score-a.score)
    if(points.length&&rand()<.65+.49*points[0].score){
      for(const p of points)if(tryPlant(p.x,p.z,seed,'front'))break
    }
  }
  // Fill occasional empty stretches between the existing public trees.
  for(const s of entries)if(s.road&&!s.bridge){
    const len=Math.sqrt(1/s.inv),rand=rng((s.x*139+.17*s.z)|0)
    for(const side of [-1,1])for(let d=7+rand()*7;d<len-5;d+=14+rand()*9){
      const cross=side*(s.half+.84)
      const x=s.x+(s.dx*d+s.dz*cross)/len,z=s.z+(s.dz*d-s.dx*cross)/len
      if(rand()<.52+density(x,z)*.34)tryPlant(x,z,(rand()*0xffffffff)|0,'verge',s.parkway?undefined:Math.atan2(-s.dz,s.dx))
    }
  }
  // Taller rear garden trees add depth between houses. Sample only on
  // green patches behind the home, with the same setback as front yards.
  for(const h of homes){
    if(h.garage)continue
    const seed=h.seed^235100,rand=rng(seed)
    for(let k=0;k<6;k++){
      const [x,z]=worldAt(h,(rand()-.5)*(h.w+2.21),-h.d*.5-4.8-rand()*10.4)
      if(density(x,z)<.098+.37*rand())continue
      if(tryPlant(x,z,seed,'rear'))break
    }
  }
  // Many residential blocks have incomplete house coverage on the map.
  // Recover the mature stands visible along these avenues in the aerial
  // survey, without filling clear lawns or encroaching on public parkland.
  for(let j=0;j<cover.length;j++)for(let i=0;i<cover[j].length;i++){
    const level=parseInt(cover[j][i],16)
    if(level<5)continue
    const seed=Math.imul(j*223+i,0x45d9f3b)
    const rand=rng(seed)
    if(rand()>.423+.091*(level-6))continue
    const x=i*10-1108+6*rand(),z=j*10-1108+6*rand()
    if(!segments.search(box(x,z,53)).some(s=>s.road))continue
    const plantSeed=seed^0x1852493
    if(!tryPlant(x,z,plantSeed,'avenue')&&level>=12)
      tryPlant(x+(rand()-.5)*11,z+(rand()-.5)*11,plantSeed,'avenue')
  }
  return sites
}
