import RBush from 'rbush'
import {hash,rng,clamp} from '../../core/math'
import {bounds as extent,contains} from '../../core/city'
import type {PropGrid} from '../../core/props'
import type {City,XZ} from '../../core/types'
import {worldAt,type Home} from '../homes/contract'
import {homeSites} from '../homes/layout'
import type {Lane} from './network'

export interface Berth {
  x:number;z:number;dx:number;dz:number
  s:number; lane:Lane; model:'sedan'|'compact'|'suv'; paint:number
  surface?:number
}
interface Strip {minX:number;minY:number;maxX:number;maxY:number;lane:Lane}
const bounds=(x:number,z:number,r:number)=>({minX:x-r,maxX:x+r,minY:z-r,maxY:z+r})
/** Pick only the residual width between the travel lane and the kerb.
 * Reject short links and check the swept strips of intersecting lanes, even
 * when those crossings haven't been split into nodes by the map provider. */
export function parking(city:City,lanes:Lane[],props?:PropGrid):Berth[]{
  const random=rng(hash('street parking '+city.map.id)), queue:Berth[]=[]
  const network=new RBush<Strip>(), lots=new RBush<ReturnType<typeof bounds>>()
  network.load(lanes.map(lane=>{
    const {x,z,dx,dz,length}=lane,a=x+length*dx,b=z+length*dz
    return {minX:Math.min(x,a),minY:Math.min(z,b),maxX:Math.max(x,a),maxY:Math.max(z,b),lane}
  }))
  for(const l of lanes){
    const {width,dx,dz}=l
    if(l.bridge||l.limit>13||l.length<19||width<11.3||l.rank!==(width>=13.3?1:0))continue
    const offset=width>=13.3?1.5*Math.min(3.35,width*.236):2.15
    const room=width*.5-offset
    if(room<3.5 || random()>.79)continue
    const spacing=6.14+random()*.45
    const density=.41+.55*random()
    for(let u=6.3+random()*3.5;u<l.length-6.5;u+=spacing){
      if(random()>density)continue
      const s=u+.52*(random()-.5)
      const y=random(),model=y>.79?'suv':y>.36?'sedan':'compact'
      const halfWidth=model==='suv'?.99:model==='sedan'?.93:.9
      const out=room-halfWidth-.13-.113*random()
      if(out<1.39+halfWidth)continue
      const x=l.x+dx*s-dz*out,z=l.z+dz*s+dx*out
      const footprint=bounds(x,z,2.65)
      if(lots.collides(footprint))continue
      const near=network.search(bounds(x,z,10.5))
      if(near.some(({lane:q})=>{
        if(q===l||q.bridge)return false
        const px=x-q.x,pz=z-q.z
        const t=clamp(px*q.dx+pz*q.dz,0,q.length)
        const parallel=Math.abs(q.dx*dx+q.dz*dz)>.963
        return (px-t*q.dx)**2+(pz-t*q.dz)**2<(parallel?2.61:8.24)**2
      }))continue
      let blocked=false
      for(const v of [-2.48,0,2.48])for(const w of [-1.02,1.02]){
        const a=x+v*dx+w*dz,b=z+v*dz-w*dx
        if(city.at(a,b,.98)||city.waterAt(a,b)||Math.max(Math.abs(a),Math.abs(b))>city.map.radius)blocked=true
      }
      if(blocked)continue
      const turn=(random()-.5)*.046
      const t=Math.atan2(dx,dz)+turn
      queue.push({x,z,dx:Math.sin(t),dz:Math.cos(t),s,lane:l,model,paint:random()})
      lots.insert(footprint)
    }
  }
  if(city.map.id==='evanston') driveways(city,network,queue,props)
  for(let k=queue.length-1;k>0;k--){
    const j=Math.floor(random()*(k+1))
    const tmp=queue[k];queue[k]=queue[j];queue[j]=tmp
  }
  if(city.map.id==='evanston'){
    // The mobile cap takes the beginning of this same list. Cover the
    // neighbourhood before filling adjacent curb spaces and tandem drives.
    lots.clear()
    const later:Berth[]=[]
    let i=0
    for(const b of queue) {
      const block=bounds(b.x,b.z,17)
      if(lots.collides(block))later.push(b)
      else {lots.insert(block);queue[i++]=b}
    }
    for(const b of later)queue[i++]=b
  }
  return queue
}

// Half-extents include a crossover's mirrors and bumper clearance. Test
// complete polygon edges in car space so a thin fence or clipped corner
// cannot slip between samples. This also works with concave footprints.
const across=1.21, along=2.61
function intersects({x,z,dx,dz}:Berth,outline:XZ[]) {
  if(contains(x,z,outline))return true
  for(let i=0,j=outline.length-1;i<outline.length;j=i++) {
    const ax=outline[j][0]-x,az=outline[j][1]-z,bx=outline[i][0]-x,bz=outline[i][1]-z
    const u=ax*dz-az*dx,v=ax*dx+az*dz,s=bx*dz-bz*dx,t=bx*dx+bz*dz
    if(Math.min(u,s)>across||Math.max(u,s)<-across||Math.min(v,t)>along||Math.max(v,t)<-along)continue
    // The segment normal is the third separating axis after the two box axes.
    if(Math.abs(u*t-s*v)<=across*Math.abs(t-v)+along*Math.abs(s-u))return true
  }
  return false
}

function strip(x:number,z:number,dx:number,dz:number,w:number,lo:number,hi:number):XZ[] {
  const point=(u:number,v:number):XZ=>[x+u*dz+v*dx,z-u*dx+v*dz]
  return [point(-w,lo),point(w,lo),point(w,hi),point(-w,hi)]
}

function zone(outline:XZ[]){
  const {x1,x2,z1,z2}=extent(outline)
  return {minX:x1,maxX:x2,minY:z1,maxY:z2,outline}
}

// A stationary car still needs a real non-bridge lane for the disaster
// solver. Associate it with the road at the driveway apron, never a fake lane.
function approach(network:RBush<Strip>,h:Home,side:number){
  const [x,z]=worldAt(h,side,h.d*.5+h.front)
  let nearest=14*14,entry:Pick<Berth,'lane'|'s'>|undefined
  for(const {lane} of network.search(bounds(x,z,14))){
    if(lane.bridge)continue
    const a=x-lane.x,b=z-lane.z,s=clamp(a*lane.dx+b*lane.dz,0,lane.length)
    const d=(a-s*lane.dx)**2+(b-s*lane.dz)**2
    if(d<nearest){nearest=d;entry={lane,s}}
  }
  return entry
}

function driveways(city:City,network:RBush<Strip>,queue:Berth[],props?:PropGrid){
  const homes=homeSites(city)
  const reserved=new RBush<ReturnType<typeof zone>>()
  const zones:ReturnType<typeof zone>[]=[]
  for(const h of homes) {
    const wall=h.d*.5,curb=wall+h.front
    const reserve=(u:number,w:number,lo:number,hi:number)=>{
      const [x,z]=worldAt(h,u,0)
      zones.push(zone(strip(x,z,Math.sin(h.yaw),Math.cos(h.yaw),w,lo,hi)))
    }
    if(h.garage)reserve(0,h.w*.5,wall,curb+2.5)
    else {
      reserve(h.pathX,.79,wall,curb)
      reserve(h.doorX,h.porchWidth*.5+.14,wall,wall+h.porchDepth+.16)
      // Keep the dropped curb usable even when this house has no car.
      if(h.drive)reserve(h.drive*(h.w*.5+1.64),1.62,curb-2.54,curb+2.5)
    }
  }
  for(const area of city.map.areas)if(/^(park|water|rail|sand)$/.test(area.kind))zones.push(zone(area.outline))
  reserved.load(zones)

  function admit(lot:Berth) {
    const {x,z,dx,dz}=lot
    const outline=strip(x,z,dx,dz,across,-along,along)
    if(outline.some(([a,b])=>Math.max(Math.abs(a),Math.abs(b))>city.map.radius || city.waterAt(a,b)))return false
    const box=zone(outline)
    if(city.nearby(x,z,3).some(b=>intersects(lot,b.outline)) ||
       reserved.search(box).some(b=>intersects(lot,b.outline)))return false
    // The 1.17 m halo of the shared prop grid covers each of these six
    // subrectangles. Test exact trunk and fixture outlines before placing.
    if(props)for(const u of [-.605,.605])for(const v of [-1.74,0,1.74]){
      for(const p of props.at(x+u*dz+v*dx,z-u*dx+v*dz)){
        if(p.bottom<2.1 && p.top>.16 && p.present() && intersects(lot,p.outline))return false
      }
    }
    reserved.insert(box)
    queue.push(lot)
    return true
  }
  for(const lot of queue.splice(0))admit(lot)

  // Reject cross streets and alleys as well as the sidewalk next to the
  // house. A corner property can face one road while sitting beside another.
  const streets:ReturnType<typeof zone>[]=[]
  for(const road of city.map.roads){
    if(road.bridge)continue
    const margin=road.kind==='service'?1.05:road.parkway?3.34:clamp(.8+road.width*.18,1.8,3.6)
    const half=road.width*.5+margin
    for(let i=1;i<road.path.length;i++){
      const [x,z]=road.path[i-1],dx=road.path[i][0]-x,dz=road.path[i][1]-z,length=Math.hypot(dx,dz)
      if(length>.01)streets.push(zone(strip(x,z,dx/length,dz/length,half,-half,length+half)))
    }
  }
  reserved.load(streets)
  for(const h of homes){
    if(!h.drive||h.garage)continue
    const random=rng(h.seed^0x5af426cc)
    if(random()>.66)continue
    const side=h.drive*(h.w*.5+1.64),wall=h.d*.5
    const lo=-h.d*.26+3.05,hi=wall+h.front-2.54-3.14
    const entry=approach(network,h,side)
    if(hi<lo||!entry)continue
    // Most drivers stop near the side door. Others back in or leave the
    // car closer to the street. Long drives occasionally hold a tandem pair.
    const place=(depth:number)=>{
      const [x,z]=worldAt(h,side+(random()-.5)*.23,depth)
      const yaw=h.yaw+(random()<.35?0:Math.PI)+(random()-.5)*.047
      const kind=random()
      return admit({...entry,x,z,dx:Math.sin(yaw),dz:Math.cos(yaw),surface:.18,
        model:kind<.44?'suv':kind<.82?'sedan':'compact',paint:random()})
    }
    const depth=clamp(random()<.34?hi-random()*2.2:wall-1.7+random()*5.9,lo,hi)
    if(!place(depth)){place(lo);continue}
    const gap=5.96+random()*.83
    if(random()<.14 && depth-lo>=gap)place(depth-gap)
  }
}
