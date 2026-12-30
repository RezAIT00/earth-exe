import { Matrix4, Ray, Vector3 } from 'three'
import type { Area, Building, City, Footprint, MapData, Section, XZ } from './types'
import {localFinish,cladding,type FinishRegion} from './finish'
import { clamp, hash, rng } from './math'

export function contains(x:number,z:number,p:XZ[]) {
  let inside=false
  for(let i=0,j=p.length-1;i<p.length;j=i++) {
    const a=p[i], b=p[j]
    if((a[1]>z)!==(b[1]>z) && x < (b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]) inside=!inside
  }
  return inside
}
export function containsArea(x:number,z:number,p:Area) {
  if(!contains(x,z,p.outline)) return false
  if(p.holes) for (const hole of p.holes) if(contains(x,z,hole)) return false
  return true
}
// Large rivers and coastlines can cover the whole city in the broad phase.
// Only the edges crossing a horizontal strip can contribute to ray parity.
// Re-evaluate the original double precision intersection on each candidate
// so floating cars and rubble agree with the mapped piers, even at vertices.
function shoreRing(p:XZ[]){
  const {x1,x2,z1,z2}=bounds(p)
  const rows=Math.min(256,Math.ceil((z2-z1)/16))
  if(p.length<20||rows<2||!Number.isFinite(rows))
    return (x:number,z:number)=>x>=x1&&x<=x2&&z>=z1&&z<z2&&contains(x,z,p)
  const q=rows/(z2-z1)
  const index=(z:number)=>Math.min(rows-1,Math.floor((z-z1)*q))
  const bins=Array.from({length:rows},()=>[] as number[])
  let count=0
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const a=p[i],b=p[j]
    if(a[1]===b[1])continue
    const lo=index(Math.min(a[1],b[1])),hi=index(Math.max(a[1],b[1]))
    // Bound memory on a deeply folded or malformed imported shoreline.
    count+=hi-lo+1
    if(count>Math.max(2048,p.length*12))return (x:number,z:number)=>contains(x,z,p)
    for(let k=lo;k<=hi;k++)bins[k].push(a[0],a[1],b[0],b[1])
  }
  return (x:number,z:number)=>{
    if(!(x>=x1&&x<=x2&&z>=z1&&z<z2))return false
    const edges=bins[index(z)]
    let inside=false
    for(let i=0;i<edges.length;i+=4){
      const az=edges[i+1],bz=edges[i+3]
      if((az>z)===(bz>z))continue
      const ax=edges[i]
      if(x<(edges[i+2]-ax)*(z-az)/(bz-az)+ax)inside=!inside
    }
    return inside
  }
}
function shoreline(area:Area){
  const outer=shoreRing(area.outline)
  if(!area.holes?.length)return outer
  const islands=area.holes.map(shoreRing)
  return (x:number,z:number)=>{
    if(!outer(x,z))return false
    for(let i=0;i<islands.length;i++)if(islands[i](x,z))return false
    return true
  }
}
export function signedArea(p:XZ[]) {
  let area=0
  for(let i=0,j=p.length-1;i<p.length;j=i++) area+=p[j][0]*p[i][1]-p[i][0]*p[j][1]
  return area*.5
}
export function bounds(p:XZ[]) {
  let x1=Infinity,x2=-Infinity,z1=Infinity,z2=-Infinity
  for(const [x,z] of p){x1=Math.min(x1,x);x2=Math.max(x2,x);z1=Math.min(z1,z);z2=Math.max(z2,z)}
  return {x1,x2,z1,z2}
}
// Rotating each edge onto the canonical x axis has a small, predictable cost at district load.
// Keeps the original outline for intersection; the box is for broad-phase + roof hardware only.
export function orientedBox(p:XZ[]) {
  let x=0,z=0,w=0,d=0,yaw=0,best=Infinity
  for(let i=0,j=p.length-1;i<p.length;j=i++) {
    const dx=p[i][0]-p[j][0],dz=p[i][1]-p[j][1],l=Math.hypot(dx,dz)
    if(l<.001) continue
    const c=dx/l,s=dz/l
    let x1=Infinity,x2=-Infinity,z1=Infinity,z2=-Infinity
    for(const v of p) {
      const u=v[0]*c+v[1]*s, t=-v[0]*s+v[1]*c
      x1=Math.min(x1,u);x2=Math.max(x2,u);z1=Math.min(z1,t);z2=Math.max(z2,t)
    }
    const a=x2-x1,b=z2-z1
    if(a*b>=best) continue
    best=a*b
    x=((x1+x2)*c-(z1+z2)*s)*.5
    z=((x1+x2)*s+(z1+z2)*c)*.5
    w=a;d=b;yaw=-Math.atan2(s,c)
    if(w<d) {w=b;d=a;yaw+=Math.PI/2}
  }
  return {x,z,w,d,yaw}
}
function material(f:Footprint,seed:number,region:FinishRegion) {
  const t=rng(seed)(), kind=(f.kind||'').toLowerCase()
  if(f.name && /^(?:[1-7] World Trade Center|125 Greenwich Street|111 Murray Street|161 Maiden Lane|The Washington|Goldman Sachs Tower|8 Spruce Street|50 West Street|One World Trade Center|Four Seasons Private Residence)/.test(f.name))return 0
  if(f.name && /^(?:70 Pine Street|1 Wall Street|20 Exchange Place|Barclay Tower|32 Avenue of the Americas|130 William|14 Wall Street)/.test(f.name))return 1
  if(f.name && /^(?:28 Liberty|One Liberty Plaza|Marine Midland Building|55 Water Street)/.test(f.name))return 4
  if(kind==='industrial'||kind==='warehouse'||kind==='garage') return 6
  if(/church|cathedral|school|college|government|civic|museum/.test(kind)) return 1
  if(/apartment|house|residential|hotel/.test(kind)) {
    if(f.height>122) return t<.42?0:t<.85?5:1
    return t<.42?2:t<.76?5:t<.93?1:3
  }
  const local=cladding(region,f.height,t)
  if(local!==undefined)return local
  if(f.height>155) return t<.62?0:t<.76?4:t<.90?1:3
  if(f.height>70) return t<.32?0:t<.45?4:t<.78?1:3
  if(f.height>24) return t<.30?2:t<.64?1:t<.83?3:t<.94?0:5
  return t<.41?2:t<.59?1:t<.78?3:t<.9?5:6
}
interface Indexed<T> { value:T; x1:number; x2:number; z1:number; z2:number; mark:number }
export class Grid<T> {
  private bins = new Map<number,Indexed<T>[]>()
  private serial=0
  private q:number
  constructor(size:number){this.q=1/size}
  add(value:T,p:XZ[]) {
    const obj={...bounds(p),value,mark:0}
    for(let i=Math.floor(obj.x1*this.q);i<=Math.floor(obj.x2*this.q);i++) for(let j=Math.floor(obj.z1*this.q);j<=Math.floor(obj.z2*this.q);j++) {
      const k=i*4096+j
      let b=this.bins.get(k)
      if(!b){b=[];this.bins.set(k,b)}
      b.push(obj)
    }
  }
  box(x1:number,x2:number,z1:number,z2:number) {
    const r:T[]=[],q=this.q,tag=++this.serial
    for(let i=Math.floor(x1*q);i<=Math.floor(x2*q);i++) for(let j=Math.floor(z1*q);j<=Math.floor(z2*q);j++) {
      const b=this.bins.get(i*4096+j)
      if(!b) continue
      for(const e of b) {
        if(e.mark===tag||x1>e.x2||x2<e.x1||z1>e.z2||z2<e.z1) continue
        e.mark=tag;r.push(e.value)
      }
    }
    return r
  }
  bin(x:number,z:number){return this.bins.get(Math.floor(x*this.q)*4096+Math.floor(z*this.q))}
}

// The survey supplies real height breaks in Manhattan. Elsewhere draw on local
// tower massing traditions, retaining the mapped perimeter at street level.
function setbacks(b:Building,base:number):[number,XZ[]][] {
  if(b.landmark&&b.steps?.length)return b.steps
  if(b.landmark||base>1)return []
  if(b.steps?.length)return b.steps
  if(b.name && /^(?:[1-7] World Trade Center|125 Greenwich Street|One Liberty Plaza|111 Murray Street|50 West Street|161 Maiden Lane|8 Spruce Street)/.test(b.name))return []
  const h=b.height,r=rng(b.seed^0x4f32e1a)
  const old=b.style===1||b.style===2||b.style===5
  if(h<43||b.d<11||b.w<14||b.d*b.w>Math.abs(signedArea(b.outline))*1.42||
      !contains(b.x,b.z,b.outline)||r()>(old?.91:.65))return []
  const plan:[number,XZ[]][]=[]
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw)
  const side=(r()-.5)*.73,end=(r()-.5)*.73
  const step=(elevation:number,scaleX:number,scaleZ:number)=>{
    const pts:XZ[]=b.outline.map(([a,d])=>{
      const u=((a-b.x)*c-(d-b.z)*s)*scaleX+b.w*(1-scaleX)*side
      const v=((a-b.x)*s+(d-b.z)*c)*scaleZ+b.d*(1-scaleZ)*end
      return [b.x+c*u+s*v,b.z-s*u+c*v]
    })
    if(pts.filter(p=>contains(p[0],p[1],b.outline)).length>=pts.length*.68)plan.push([elevation,pts])
  }
  if(h>80 && r()<.75)step(h*(.13+r()*.23),.77+r()*.16,.77+r()*.19)
  if(old||r()<.62){
    step(h*(.61+r()*.18),.62+r()*.13,.61+r()*.16)
    if(h>70&&r()<.8)step(h*(.86+r()*.07),.38+r()*.19,.37+r()*.19)
  }else if(h>73&&r()<.44)step(h*(.89+r()*.06),.72,.76)
  return plan
}

export function prepareCity(map:MapData):City {
  const region=localFinish(map)
  const buildings:Building[]=[], sections:Section[]=[], grid=new Grid<Building>(72), water=new Grid<ReturnType<typeof shoreline>>(128)
  for(const shape of map.areas) if(shape.kind==='water') water.add(shoreline(shape),shape.outline)
  for(const f of map.buildings) {
    const p=f.outline
    if(p.length<3 || p.length>2000 || Math.abs(signedArea(p))<9 || !Number.isFinite(f.height)) continue
    if(p.some(t=>!Number.isFinite(t[0])||!Number.isFinite(t[1])||Math.max(Math.abs(t[0]),Math.abs(t[1]))>map.radius*2+500)) continue
    const box=orientedBox(p)
    if(box.d<1.25 || box.w>map.radius) continue
    const seed=hash(map.id+':'+Math.round(box.x*10)+':'+Math.round(box.z*10))
    const height=clamp(f.height,2.7,950),base=clamp(f.minHeight||0,f.kind?.startsWith('landmark:')?-10:0,height-2)
    const b:Building={...f,...box,height,id:buildings.length,style:material(f,seed,region),seed,integrity:1,collapsed:false,sections:[]}
    if(f.kind?.startsWith('landmark:')) b.landmark=f.kind.slice(9)
    const h=height-base
    const steps=setbacks(b,base)
    const breaks:[number,XZ[]|undefined][]=[[base,undefined],...steps.filter(([y])=>y>base+1.8&&y<=height-1.8)]
    for(let t=0;t<breaks.length;t++) {
      const [a,plan]=breaks[t],end=breaks[t+1]?.[0]??height
      const count=clamp(Math.round((end-a)/(h>200?20:h>80?16:13)),1,24)
      const members=f.supports?.find(([elevation])=>elevation===a)?.[1]
      for(let i=0;i<count;i++) {
        const s:Section={id:sections.length,buildingId:b.id,index:b.sections.length,plan,y0:a+(end-a)*i/count,y1:i===count-1?end:a+(end-a)*(i+1)/count,
          matrix:new Matrix4(),integrity:1,heat:0,phase:'intact'}
        if(members?.length)s.members=members
        b.sections.push(s);sections.push(s)
      }
    }
    buildings.push(b)
    grid.add(b,p)
  }
  return {
    map,buildings,sections,
    nearby(x,z,r){if(!Number.isFinite(x+z+r))return []; r=clamp(r,0,map.radius*3);return grid.box(x-r,x+r,z-r,z+r)},
    at(x,z,y=1.5) {
      const bin=grid.bin(x,z)
      if(!bin) return
      for(const e of bin) {
        const b=e.value
        if(x<e.x1||x>e.x2||z<e.z1||z>e.z2||b.height<y||b.collapsed||y<(b.minHeight||0)) continue
        if(!contains(x,z,b.outline)) continue
        const s=b.sections.find(s=>s.y1>=y)
        if(s?.phase==='intact'&&(s.members?s.members.some(p=>contains(x,z,p)):!s.plan||contains(x,z,s.plan)))return b
      }
    },
    waterAt(x,z) {
      const bin=water.bin(x,z)
      if(!bin)return false
      for(let i=0;i<bin.length;i++)if(bin[i].value(x,z))return true
      return false
    }
  }
}
export interface Target {point:Vector3; building:Building|undefined; distance:number}
const inv=new Matrix4(), localRay=new Ray()
export function rayPrism(ray:Ray,p:XZ[],y0:number,y1:number,limit:number) {
  const {origin:o,direction:d}=ray
  let nearest=limit
  if(Math.abs(d.y)>.00001) {
    const t=((d.y<0?y1:y0)-o.y)/d.y
    if(t>=0&&t<nearest&&contains(o.x+t*d.x,o.z+t*d.z,p)) nearest=t
  }
  for(let i=0,j=p.length-1;i<p.length;j=i++) {
    const a=p[j],b=p[i], ex=b[0]-a[0],ez=b[1]-a[1]
    const det=d.x*ez-d.z*ex
    if(Math.abs(det)<1e-7) continue
    const ax=a[0]-o.x,az=a[1]-o.z
    const t=(ax*ez-az*ex)/det
    if(t<0||t>=nearest) continue
    const v=(ax*d.z-az*d.x)/det
    if(v<0||v>1) continue
    const y=o.y+t*d.y
    if(y>=y0&&y<=y1)nearest=t
  }
  return nearest
}
export function aimAt(city:City,ray:Ray,max=8500):Target|undefined {
  // Picking follows the actual fractured shell. Do not sweep the visual debris or smoke cards.
  const {origin:o,direction:d}=ray
  const land=d.y<-.0001?-o.y/d.y:Infinity
  const terrain=city.impactSurface?.(ray,max)
  let distance=terrain??(land>0?Math.min(land,max):max)
  let building:Building|undefined
  const len=distance, r=city.map.radius
  const cx=o.x+d.x*len*.5, cz=o.z+d.z*len*.5
  const broad=Math.max(Math.abs(d.x*len),Math.abs(d.z*len))*.5
  const candidates=broad>r*.65?city.buildings:city.nearby(cx,cz,broad+200)
  const l2=d.x*d.x+d.z*d.z
  for(const b of candidates) {
    const dx=b.x-o.x,dz=b.z-o.z
    const u=l2<1e-8?0:clamp((dx*d.x+dz*d.z)/l2,0,distance)
    const margin=b.integrity<1?b.height:0
    if((dx-u*d.x)**2+(dz-u*d.z)**2 > ((b.w+b.d)*.5+margin)**2)continue
    if(b.integrity>=1&&!b.collapsed&&!b.supports&&!b.sections[b.sections.length-1].plan) {
      const t=rayPrism(ray,b.outline,b.minHeight||0,b.height,distance)
      if(t<distance){distance=t;building=b}
      continue
    }
    for(const s of b.sections) {
      if(s.phase==='gone')continue
      const local=s.phase==='intact'?ray:localRay
      if(local!==ray) {
        if(Math.abs(s.matrix.determinant())<1e-10)continue
        inv.copy(s.matrix).invert()
        // Keep the direction unnormalised after the inverse transform.
        // This preserves world distance along rays through compacted rubble.
        local.origin.copy(o).applyMatrix4(inv)
        local.direction.copy(o).add(d).applyMatrix4(inv).sub(local.origin)
      }
      let t=distance
      if(s.members){
        for(const member of s.members)t=rayPrism(local,member,s.y0,s.y1,t)
      }else t=rayPrism(local,s.plan??b.outline,s.y0,s.y1,distance)
      if(t<distance){distance=t;building=b}
    }
  }
  const p=ray.at(distance,new Vector3())
  if(distance>=max || Math.abs(p.x)>r || Math.abs(p.z)>r) return
  if(!building&&terrain===undefined)p.y=city.waterAt(p.x,p.z)?-1.8:0
  return {point:p,building,distance}
}
