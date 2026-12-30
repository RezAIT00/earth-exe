import {homeSites} from '../homes/layout'
import {density} from '../canopy/survey'
import {inWood,footway,clearing} from '../meadow/trail'
import {worldAt} from '../homes/contract'
import RBush, { type BBox } from 'rbush'
import { clamp, hash, rng } from '../../core/math'
import type { City, Road, XZ } from '../../core/types'

export type Kind = 'tree' | 'lamp' | 'signal' | 'sign' | 'bench' | 'bin' | 'hydrant' | 'rack' | 'mail' | 'shelter'
export interface Site {
  kind: Kind
  x:number; z:number; yaw:number; width:number; height:number
  seed:number; lawn?:boolean; park:boolean; native?:boolean; street:string; phase:number; curbYaw:number
}
interface Line extends BBox {
  road:Road; x:number; z:number; tx:number; tz:number; half:number; length:number; start:number
}
interface Block extends BBox { outline:XZ[]; rows?: Map<number,XZ[]> }
interface Occupied { x:number; z:number; radius:number; tree:boolean }
interface Path { lines:Line[]; length:number; arterial:boolean; seed:number }
const halfSize:Record<Kind,XZ> = { // half span along the curb, half depth
  lamp:[.22,.22], tree:[.72,.72], signal:[.25,.25], sign:[.15,.15],
  hydrant:[.25,.23], bin:[.36,.36], mail:[.37,.37], bench:[1,.38],
  rack:[1.06,.46], shelter:[2.18,.83]
}

function blockOf({outline,holes}:{outline:XZ[];holes?:XZ[][]}):Block {
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
  for(const [x,z] of outline) {
    minX=Math.min(minX,x); minY=Math.min(minY,z)
    maxX=Math.max(maxX,x); maxY=Math.max(maxY,z)
  }
  const block:Block={minX,minY,maxX,maxY,outline}
  // Long waterfronts have hundreds of segments and islands. A horizontal
  // ray and the 5.4 m clearance circle only need one padded strip of edges.
  if(outline.length>42||holes?.length) {
    const rows=block.rows=new Map<number,XZ[]>()
    for(const ring of [outline,...(holes??[])]) for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const a=ring[j], b=ring[i]
      const lo=Math.floor((Math.min(a[1],b[1])-6)/16),hi=Math.floor((Math.max(a[1],b[1])+6)/16)
      for(let k=lo;k<=hi;k++) {
        let edges=rows.get(k)
        if(!edges) { edges=[];rows.set(k,edges) }
        edges.push(a,b)
      }
    }
  }
  return block
}
const around = (x:number,z:number,r:number) => ({minX:x-r,minY:z-r,maxX:x+r,maxY:z+r})
function clearance(b:Block,x:number,z:number) {
  const ring=b.rows?b.rows.get(Math.floor(z/16)):b.outline
  if(!ring)return Infinity
  let d=Infinity,inside=false
  const step=b.rows?2:1
  for(let i=step-1;i<ring.length;i+=step) {
    const a=ring[i===0?ring.length-1:i-1], next=ring[i]
    const u=next[0]-a[0], v=next[1]-a[1], dx=x-a[0], dz=z-a[1]
    if((a[1]>z)!==(next[1]>z)&&dx<u*dz/v)inside=!inside
    if(x<Math.min(a[0],next[0])-6||x>Math.max(a[0],next[0])+6||
       z<Math.min(a[1],next[1])-6||z>Math.max(a[1],next[1])+6)continue
    const t=clamp((dx*u+dz*v)/(u*u+v*v||1),0,1)
    d=Math.min(d,(dx-u*t)**2+(dz-v*t)**2)
  }
  return inside?-d:d
}
function roadDist2(l:Line,x:number,z:number) {
  const dx=x-l.x, dz=z-l.z, t=clamp(dx*l.tx+dz*l.tz,0,l.length)
  return (dx-t*l.tx)**2+(dz-t*l.tz)**2
}

export function layout(city:City) {
  const map=city.map, seed=hash(map.id), sites:Site[]=[]
  const roads=new RBush<Line>(), obstacles=new RBush<Block>()
  const taken=new Map<number,Occupied[]>()
  const paths:Path[]=[], segments:Line[]=[], parks:Block[]=[]
  const blocks:Block[]=[]
  for(const b of city.buildings) blocks.push(blockOf(b))
  const hasWater=map.areas.some(a=>a.kind==='water')
  for(const a of map.areas) {
    if(a.kind==='park') parks.push(blockOf(a))
    if(a.kind==='water'||a.kind==='rail'||a.kind==='sand') blocks.push(blockOf(a))
  }
  obstacles.load(blocks)
  const drives=new RBush<BBox>()
  if(map.id==='evanston')for(const h of homeSites(city)){
    if(h.garage||!h.drive&&h.seed%9!==3)continue
    const [x,z]=worldAt(h,h.drive?h.drive*(h.w*.5+1.64):h.pathX,h.d*.5+h.front-1)
    drives.insert(around(x,z,h.drive?1.62:.654))
  }
  for(const road of map.roads) {
    const lines:Line[]=[]
    const half=road.width*.5
    let total=0
    for(let i=1;i<road.path.length;i++) {
      const [x,z]=road.path[i-1], [ex,ez]=road.path[i]
      const length=Math.hypot(ex-x,ez-z)
      if(length<.05) continue
      const l:Line={road,x,z,tx:(ex-x)/length,tz:(ez-z)/length,half,length,start:total,
        minX:Math.min(x,ex)-half,maxX:Math.max(x,ex)+half,
        minY:Math.min(z,ez)-half,maxY:Math.max(z,ez)+half}
      lines.push(l); segments.push(l); total+=length
    }
    if(!lines.length||road.bridge||/motorway|trunk|_link|service|living_street|pedestrian|footway|path|steps|cycleway|rail/.test(road.kind)) continue
    paths.push({lines,length:total,arterial:road.width>=10||/primary|secondary|tertiary/.test(road.kind),
      seed:seed^hash(road.path[0]+'_'+road.path.at(-1)+'_'+road.name)})
  }
  roads.load(segments)
  function plant(kind:Kind,x:number,z:number,yaw:number,siteSeed:number,street='',park?:Block,phase=0,lawn=false) {
    if(Math.max(Math.abs(x),Math.abs(z))>map.radius||sites.length>=56000) return false
    const tree=kind==='tree', [span,depth]=halfSize[kind], radius=Math.hypot(span,depth)
    if(map.id==='evanston'&&drives.collides(around(x,z,tree?.51:radius)))return false
    const leafy=tree&&map.id==='evanston'&&(lawn||!!park)
    const reach = tree ? leafy?8.7:5.4 : radius+.26
    const ix=Math.floor(x/8), iz=Math.floor(z/8)
    for(let i=ix-1;i<=ix+1;i++) for(let j=iz-1;j<=iz+1;j++) {
      const near=taken.get(i*65536+j)
      if(!near) continue
      for(const o of near) {
        const min=tree&&o.tree ? (park?5.8:7.4) : radius+o.radius+(o.tree||tree?1.1:.36)
        if((o.x-x)**2+(o.z-z)**2<min*min) return false
      }
    }
    if(park && clearance(park,x,z)>-radius*radius) return false
    let space=leafy?8.4:5.2
    for(const b of obstacles.search(around(x,z,reach))) {
      const d=clearance(b,x,z)
      if(d<(tree?2.22:radius+.16)**2) return false
      space=Math.min(space,Math.sqrt(d))
    }
    // A row of overlapping discs covers the *entire* rectangular base, including corners.
    const lines=roads.search(around(x,z,radius+.2))
    const steps=Math.ceil(span/.22), r=Math.hypot(depth,span/steps)+.045
    const c=Math.cos(yaw), s=Math.sin(yaw)
    for(let i=0;i<steps;i++) {
      const t=((i+.5)*2/steps-1)*span
      for(const l of lines) if(roadDist2(l,x+c*t,z-s*t)<(l.half+r)**2) return false
    }
    if(!hasWater&&city.waterAt(x,z)) return false
    const rand=rng(siteSeed)
    // The parkway can accommodate an older canopy than a narrow paved tree
    // pit. Keep the measured clearance to buildings, even for mature trees.
    const native=leafy&&!!park&&inWood(x,z)
    const vigor=native?.377+.527*rand():leafy?density(x,z):0
    const h=leafy?.686+vigor*.796+rand()*.433:tree ? (park ? .97 : lawn?.95:.77)+rand()*(park ? .52 : .34) : 1
    const w=tree ? Math.min(h*((leafy?.925:.81)+.32*rand()),space/3.92) : 1
    sites.push({kind,x,z,lawn,...(native?{native:true}:{}),yaw:tree?rand()*Math.PI*2:yaw,curbYaw:yaw,seed:siteSeed,width:w,height:h,street,park:!!park,phase})
    const bin=ix*65536+iz
    let nearby=taken.get(bin)
    if(!nearby) { nearby=[];taken.set(bin,nearby) }
    nearby.push({x,z,radius,tree})
    return true
  }
  // Opposing far-side mast arms. Each approach is in local +X, with +Z toward the road.
  const crossings=new RBush<BBox>()
  for(const path of paths) for(const a of path.lines) {
    if(a.half<2.65) continue
    for(const b of roads.search(a)) {
      const cross=a.tx*b.tz-a.tz*b.tx
      if(a.road.parkway&&b.road.parkway)continue
      if(Math.abs(cross)<.62||a.road===b.road||b.half<2.65||b.road.bridge||
         /motorway|trunk|service|pedestrian|_link/.test(b.road.kind)) continue
      const u=b.x-a.x, v=b.z-a.z
      const along=(u*b.tz-v*b.tx)/cross, back=(u*a.tz-v*a.tx)/cross
      if(along<-.1||back<-.1||along>a.length+.1||back>b.length+.1) continue
      const x=a.x+a.tx*along, z=a.z+a.tz*along
      if(crossings.collides(around(x,z,5))) continue
      crossings.insert(around(x,z,6))
      for(const l of [a,b]) {
        const other=l===a?b:a, dy=l.half+.93
        const dx=(other.half+.95+dy*(a.tx*b.tx+a.tz*b.tz)*Math.sign(l===a?cross:-cross))/Math.abs(cross)
        for(const side of [-1,1]) {
          const px=x+side*(l.tz*dy-l.tx*dx), pz=z-side*(l.tx*dy+l.tz*dx)
          const alongPath=l.start+(l===a?along:back)-dx*side
          if(alongPath<0||alongPath>(l===a?path.length:Infinity)||roadDist2(l,px,pz)>(l.half+1.35)**2) continue
          const main=a.half>=b.half?a:b
          const phase=Math.abs(Math.round(x)*11+Math.round(z)*7)%24+(l===main?0:12)
          plant('signal',px,pz,Math.atan2(-side*l.tz,side*l.tx),path.seed^Math.round(px*83+pz*19),other.road.name,undefined,phase)
        }
      }
    }
  }
  // Space along the whole polyline, preserving the interval over short segments.
  function run(path:Path,side:number,interval:number,offset:number,source:number,
               choose:(f:number)=>Kind|undefined) {
    const rand=rng(source),lines=path.lines
    let i=0
    for(let d=offset;d<path.length-2;d+=interval*(.88+rand()*.24)) {
      while(i+1<lines.length&&d>=lines[i+1].start) i++
      const l=lines[i], kind=choose(rand()), dist=d-l.start
      if(!kind) continue
      const margin=clamp(.8+l.half*.36,1.8,3.6)
      if(kind==='shelter' && (margin<2.15||dist<2.2||l.length-dist<2.2)) continue
      const h=side*(l.half+Math.min(margin-halfSize[kind][1]-.02,
        (l.road.parkway?.933:kind==='shelter'?1.23:kind==='tree'?1.16:.88)+rand()*.16))
      const x=l.x+l.tx*dist+l.tz*h, z=l.z+l.tz*dist-l.tx*h
      plant(kind,x,z,Math.atan2(-side*l.tz,side*l.tx),source^Math.round(d*151),l.road.name,undefined,0,l.road.parkway)
    }
  }
  for(const path of paths) for(const side of [-1,1]) {
    const rand=rng(path.seed+side*17)
    if(path.lines[0].road.parkway){
      run(path,side,73,9+rand()*39,path.seed+side*213,()=> 'lamp')
      run(path,side,12.8,3+rand()*9,path.seed+side*450,f=>f<.95?'tree':undefined)
      run(path,side,52,6+rand()*44,path.seed+side*12,f=>f<.27?'sign':f<.87?'hydrant':undefined)
      continue
    }
    if(path.arterial) run(path,side,246,12+rand()*228,path.seed+side*733,()=> 'shelter')
    run(path,side,path.arterial?33:44,6+rand()*24,path.seed+side*213,()=> 'lamp')
    run(path,side,path.arterial?14:16,3+rand()*13,path.seed+side*450,f=>f<.86?'tree':undefined)
    run(path,side,15,3+rand()*13,path.seed+side*12,f=>
      f<.18?'sign':f<.35?'hydrant':f<.57?'bin':f<.72?'bench':f<.86?'rack':'mail')
  }
  const rand=rng(seed^73818)
  for(const p of parks) {
    // A jittered grove with open lawns. Keep benches aligned in pairs along its edges.
    const pitch=8.5
    for(let u=Math.max(-map.radius,p.minX)+2;u<Math.min(map.radius,p.maxX);u+=pitch)
      for(let v=Math.max(-map.radius,p.minY)+2;v<Math.min(map.radius,p.maxY);v+=pitch) {
        const x=u+rand()*pitch*.86, z=v+rand()*pitch*.86
        const grove=Math.cos(x*.086+z*.047)+Math.sin(z*.112)
        const owned=map.id==='evanston'&&inWood(x,z)
        const chance=owned?(footway(x,z)<2.49?0:(x<403?.955:.768)*(1.-.93*clearing(x,z))):.6+grove*.27
        // Preserve the survey's sequence outside this park.
        const roll=rand()
        const seedValue=roll<.6+grove*.27?rand()*0xffffffff|0:Math.imul(Math.round(x*70+z*913),0x59a3d59)
        if(roll<chance) plant('tree',x,z,0,seedValue,'',p)
      }
    for(let i=0;i<p.outline.length;i++) {
      const a=p.outline[i], b=p.outline[(i+1)%p.outline.length], dx=b[0]-a[0], dz=b[1]-a[1]
      const len=Math.hypot(dx,dz)
      for(let d=8;d<len-6;d+=31) for(const k of [-1,1]) {
        const x=a[0]+(dx*d-dz*k*3)/len,z=a[1]+(dz*d+dx*k*3)/len,yaw=Math.atan2(-dz*k,dx*k)
        if(plant('bench',x,z,yaw,rand()*0xffffffff|0,'',p)) {
          plant('bin',x+dx*1.95/len,z+dz*1.95/len,yaw,rand()*0xffffffff|0,'',p)
          break
        }
      }
    }
  }
  return sites
}

