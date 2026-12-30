import RBush from 'rbush'
import {BufferAttribute,BufferGeometry} from 'three'
import type {MapData,XZ} from '../../core/types'
import type {PropGrid} from '../../core/props'
import {groundLayers} from '../ground/roads'
import {sweep,type Layer,type Surface} from '../ground/sweep'
import {worldAt,type Plan} from '../homes/contract'
import {frontage} from './fronts'

export const sod=.174
const slab=.179
const enum Style { Walk,Brick,Drive,Apron,Edge,Court }
interface Ribbon {
  x:number; z:number; dx:number; dz:number; half:number; style:Style; seed:number
}
type Parcel=Layer & {access?:Ribbon;foundation?:boolean}
interface Curb {
  minX:number;maxX:number;minY:number;maxY:number
  a:XZ;dx:number;dz:number;length:number
}
type GroundMap=Pick<MapData,'roads'|'areas'|'buildings'|'radius'>
const attrs=(values:number[],stride:number)=>new BufferAttribute(new Float32Array(values),stride)

// Four vertices per sweep cell, including a repeated point on triangular ends.
// Keep this layout for the walking camera's local distance field.
class SurfaceBatch {
  xyz:number[]=[]
  uv:number[]=[]
  ids:number[]=[]
  add(a:XZ,b:XZ,c:XZ,d:XZ,y:number,r?:Ribbon){
    const i=this.xyz.length/3
    for(const p of [a,b,c,d]){
      this.xyz.push(p[0],y,p[1])
      if(r){
        const u=p[0]-r.x,v=p[1]-r.z
        this.uv.push(u*r.dz-v*r.dx,u*r.dx+v*r.dz,r.half,r.style+r.seed*.00001)
      }
    }
    const v=this.xyz
    const valid=(a:number,b:number,c:number)=>{
      const ax=Math.fround(v[3*a]),az=Math.fround(v[3*a+2])
      return (Math.fround(v[3*b+2])-az)*(Math.fround(v[3*c])-ax)>
        (Math.fround(v[3*b])-ax)*(Math.fround(v[3*c+2])-az)
    }
    if(valid(i,i+1,i+2))this.ids.push(i,i+1,i+2)
    if(valid(i,i+2,i+3))this.ids.push(i,i+2,i+3)
  }
  finish(){
    const g=new BufferGeometry()
    g.setAttribute('position',attrs(this.xyz,3))
    if(this.uv.length){
      // Quantise local slab offsets only. World coordinates at street joins stay
      // at the same Float32 precision as the road and building geometry.
      const packed=new Int16Array(this.uv.length)
      for(let i=0;i<packed.length;i++){
        const scale=i%4===3?4096:512
        packed[i]=Math.min(32767,Math.max(-32768,Math.round(this.uv[i]*scale)))
      }
      g.setAttribute('yardUV',new BufferAttribute(packed,4))
    }
    g.setIndex(this.ids)
    if(this.uv.length){
      g.computeVertexNormals()
      const normals=Int8Array.from(g.getAttribute('normal').array,n=>Math.round(n*127))
      g.setAttribute('normal',new BufferAttribute(normals,3,true))
    }
    g.computeBoundingSphere()
    return g
  }
}

// Record the actual curb lines of the swept road network. A small sloping wedge
// meets the lip from the gutter, leaving the public sidewalk and asphalt intact.
function apron(h:Plan,x:number,half:number,curbs:RBush<Curb>,paving:SurfaceBatch,radius:number,
  occupied:RBush<Curb>,props?:PropGrid){
  const [u,v]=worldAt(h,x,h.d*.5+h.front)
  const forwardX=Math.sin(h.yaw),forwardZ=Math.cos(h.yaw)
  let at:Curb|undefined,start=0,dist=3.6
  for(const e of curbs.search({minX:u-4,minY:v-4,maxX:u+4,maxY:v+4})){
    // Edge normal (-dz,dx) faces the street.
    const projection=forwardZ*e.dx-forwardX*e.dz
    if(projection<.82)continue
    const s=((u-e.a[0])*forwardZ-(v-e.a[1])*forwardX)/projection
    if(s<half+.12||s>e.length-half-.12)continue
    const d=Math.hypot(u-e.a[0]-s*e.dx,v-e.a[1]-s*e.dz)
    if(d<dist){dist=d;at=e;start=s}
  }
  if(!at)return
  const {a,dx,dz}=at
  const cx=a[0]+dx*start,cz=a[1]+dz*start
  if(Math.max(Math.abs(cx),Math.abs(cz))+half+.88>radius)return
  const w=half+.08
  // Street furniture is registered before gardens. Never place a new ramp
  // directly into a tree pit, hydrant, lamp or shelter.
  if(props)for(const body of props.at(cx+dz,cz-dx)){
    if(body.bottom>1.65||!body.present())continue
    const a=body.x-cx,b=body.z-cz,span=Math.abs(a*dx+b*dz),back=a*dz-b*dx
    const spare=Math.max(.14,body.radius-1.17)
    if(span<half+spare&&back>-.38-spare&&back<2.32+spare)return
  }
  const box={minX:cx-w,minY:cz-w,maxX:cx+w,maxY:cz+w}
  if(occupied.collides(box))return
  occupied.insert({...box,a,dx,dz,length:2*w})
  const point=(s:number,t:number,y:number)=>{
    paving.xyz.push(cx+dx*s-dz*t,y,cz+dz*s+dx*t)
    paving.uv.push(s,t,w,Style.Apron)
  }
  const i=paving.xyz.length/3
  for(const [t,y,r] of [[-.023,.18,w],[.094,.166,w+.08],[.58,.033,w+.3],[.627,.021,w+.32]]){
    point(-r,t,y)
    point(r,t,y)
  }
  for(let j=i;j<i+6;j+=2)paving.ids.push(j,j+2,j+3,j,j+3,j+1)
  for(const side of [0,1]){
    const n=paving.xyz.length/3
    for(let j=i+side;j<i+6;j+=2){
      const k=paving.xyz.length/3
      paving.xyz.push(paving.xyz[3*j],paving.xyz[3*j+1],paving.xyz[3*j+2],
        paving.xyz[3*j],.021,paving.xyz[3*j+2])
      paving.uv.push(0,0,0,Style.Edge,0,0,0,Style.Edge)
      if(k!==n)paving.ids.push(k-2,k-1,k,k-1,k+1,k)
    }
  }
}

// Residential streets in the North Shore landscape have planted parkways.
// Draw on the same swept geometry as the sidewalk so oblique street corners,
// crossing landings, gutters and water retain their original clearance.
export function verges(layers:Parcel[],sites:Plan[]){
  const count=layers.length
  if(!layers.some(p=>p.run?.parkway))return
  // Cut openings where a driveway really intersects the strip. Painted
  // crossings set back from a theoretical road centre will miss angled lots.
  const gates=new RBush<{minX:number;maxX:number;minY:number;maxY:number;x:number;z:number;dx:number;dz:number;half:number}>()
  for(const h of sites){
    if(h.garage||h.front<4.28||!h.drive&&h.seed%9!==3)continue
    const [x,z]=worldAt(h,h.drive?h.drive*(h.w*.5+1.64):h.pathX,h.d*.5+h.front-1)
    gates.insert({minX:x-4,maxX:x+4,minY:z-4,maxY:z+4,x,z,half:h.drive?1.53:.655,dx:Math.sin(h.yaw),dz:Math.cos(h.yaw)})
  }
  for(let i=0;i<count;i++){
    const p=layers[i],r=p.run
    if(!r?.parkway||p.kind!=='walk'||p.outline.length!==4)continue
    const at=(a:XZ)=>(a[0]-r.x)*r.dx+(a[1]-r.z)*r.dz
    const lo=Math.max((at(p.outline[0])+at(p.outline[1]))*.5,r.start-r.s+2.72)
    const hi=Math.min((at(p.outline[2])+at(p.outline[3]))*.5,r.end-r.s-2.72)
    if(hi-lo<.16)continue
    for(const side of [-1,1]){
      const spot=(along:number,off:number):XZ=>[r.x+r.dx*along-side*(r.half+off)*r.dz,
        r.z+r.dz*along+side*(r.half+off)*r.dx]
      const emit=(a:number,b:number)=>{
        if(b-a<.172)return
        layers.push({kind:'land',priority:11,y:sod,outline:[spot(a,.227),spot(a,1.79),spot(b,1.79),spot(b,.227)]})
      }
      const [x,z]=spot(lo,1),[u,v]=spot(hi,1)
      const candidates=gates.search({minX:Math.min(x,u),maxX:Math.max(x,u),minY:Math.min(z,v),maxY:Math.max(z,v)})
      const slots:XZ[]=[]
      for(const c of candidates){
        const cosine=side*(r.dz*c.dx-r.dx*c.dz)
        if(cosine<.79)continue
        const delta=((x-c.x)*r.dz-(z-c.z)*r.dx)*side
        if(Math.abs(delta)>3.37)continue
        const station=lo+(c.x-x)*r.dx+(c.z-z)*r.dz+delta*(c.dx*r.dx+c.dz*r.dz)/cosine
        const span=(c.half+.77*Math.abs(c.dx*r.dx+c.dz*r.dz))/cosine
        slots.push([station-span,station+span])
      }
      let cursor=lo
      for(const [a,b] of slots.sort((a,b)=>a[0]-b[0])){
        if(b<=cursor||a>=hi)continue
        emit(cursor,a)
        cursor=Math.max(cursor,b)
      }
      emit(cursor,hi)
    }
  }
}
function access(layers:Parcel[],h:Plan){
  const wall=h.d*.5,street=wall+h.front
  const seed=(h.seed>>>0)%10000
  function strip(mid:number,half:number,start:number,end:number,style:Style){
    if(end-start<.06)return
    const [x,z]=worldAt(h,mid,start)
    const outline=[worldAt(h,mid-half,start),worldAt(h,mid-half,end),
      worldAt(h,mid+half,end),worldAt(h,mid+half,start)]
    // The application's road sweep takes priority at the precise sidewalk edge,
    // including oblique intersections and varying roadway widths.
    layers.push({kind:'walk',outline,y:slab,priority:style===Style.Drive?.044:.06,
      access:{x,z,dx:Math.sin(h.yaw),dz:Math.cos(h.yaw),half,style,seed}})
  }
  if(h.garage){
    strip(0,Math.min(3.1,h.w*.442),wall-.02,street-.44,Style.Drive)
    return
  }
  strip(h.pathX,.775,wall+Math.max(0,h.porchDepth-.22),street-.49,
    seed%7===0?Style.Brick:Style.Walk)
  if(!h.drive)return
  const mid=h.drive*(h.w*.5+1.64),start=-h.d*.26,end=street-.55
  if(seed%4===1 && end-start>9.8){
    // Twin concrete wheel tracks with a living centre strip and solid landings.
    strip(mid,1.44,start,start+2.72,Style.Drive)
    for(const side of [-1,1])strip(mid+side*.87,.53,start+2.72,end-3.66,Style.Drive)
    strip(mid,1.44,end-3.66,end,Style.Drive)
  }else strip(mid,1.44,start,end,Style.Drive)
}

export function parcels(map:GroundMap,sites:Plan[],props?:PropGrid){
  const layers:Parcel[]=groundLayers(map.areas,map.roads)
  const {courts,gardens}=frontage(map,sites)
  for(const {outline,b} of courts){
    const seed=Math.abs(Math.floor(b.x*1931+b.z*8431))%10000
    layers.push({kind:'walk',outline,y:sod,priority:.01,
      access:{x:b.x,z:b.z,dx:Math.sin(b.yaw),dz:Math.cos(b.yaw),half:0,style:Style.Court,seed}})
  }
  for(const outline of gardens)layers.push({kind:'land',outline,y:0,priority:.02})
  for(const b of map.buildings){
    if(b.outline.length>=3)layers.push({kind:'industrial',outline:b.outline,y:.13,priority:9,foundation:true})
  }
  verges(layers,sites)
  for(const h of sites)access(layers,h)
  const grass=new SurfaceBatch(),paving=new SurfaceBatch()
  const edges:Curb[]=[]
  const isPrivate=(s:Surface|null)=>s?.kind==='land'||!!(s as Parcel|null)?.access
  sweep(map.radius,layers,{
    top(surface,wet,a,b,c,d){
      if(wet)return
      if(surface.kind==='land')grass.add(a,b,c,d,sod)
      const r=(surface as Parcel).access
      if(r)paving.add(a,b,c,d,surface.y,r)
    },
    edge(a,b,m,p,wm,wp){
      if(!wm&&!wp&&((m?.kind==='walk'&&p?.kind==='asphalt')||(p?.kind==='walk'&&m?.kind==='asphalt'))){
        if(m?.kind==='asphalt')[a,b]=[b,a]
        const x=b[0]-a[0],z=b[1]-a[1],length=Math.hypot(x,z)
        if(length>2.7)edges.push({a,dx:x/length,dz:z/length,length,
          minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minY:Math.min(a[1],b[1]),maxY:Math.max(a[1],b[1])})
        return
      }
      if(isPrivate(m)===isPrivate(p))return
      if(isPrivate(p)){[a,b]=[b,a];[m,p]=[p,m]}
      // Foundation walls already extend below the sod. A second face in the
      // same plane would shimmer along the bottom course of the building.
      if((p as Parcel|null)?.foundation)return
      // Close exposed soil at a beach, quay or rear sidewalk edge.
      const y=m?.kind==='land'?sod:m?.y??slab
      const l=Math.hypot(a[0]-b[0],a[1]-b[1])
      if(l<.001)return
      const low=p?.y===.16?.158:0
      const i=paving.xyz.length/3
      paving.xyz.push(a[0],low,a[1],b[0],low,b[1],b[0],y,b[1],a[0],y,a[1])
      paving.uv.push(0,low,0,Style.Edge,l,low,0,Style.Edge,l,y,0,Style.Edge,0,y,0,Style.Edge)
      paving.ids.push(i,i+1,i+2,i,i+2,i+3)
    },
  })
  const curbs=new RBush<Curb>().load(edges),occupied=new RBush<Curb>()
  for(const h of sites)if(h.drive){
    apron(h,h.drive*(h.w*.5+1.64),1.44,curbs,paving,map.radius,occupied,props)
  }
  return {grass:grass.finish(),paving:paving.finish(),aprons:occupied.all().length}
}
