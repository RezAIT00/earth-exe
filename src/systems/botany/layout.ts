import RBush, { type BBox } from 'rbush'
import type { Area, City, XZ } from '../../core/types'
import { clamp, hash, rng } from '../../core/math'
import { bounds, signedArea } from '../../core/city'

export const CELL=24, key=(i:number,j:number)=>i*65536+j
export type Kind='shrub'|'grass'|'fern'|'bloom'|'rail'|'planter'|'island'|'guard'|'carpet'
export interface Site {
  kind:Kind
  x:number; z:number; yaw:number
  radius:number; height:number
  seed:number
}
type Line=BBox & {x:number;z:number;tx:number;tz:number;length:number;half:number;walk:number;curb:boolean;seed:number}
type Block=BBox & {id:number;outline:XZ[];strips?:Map<number,XZ[]>}
const box=(x:number,z:number,r:number)=>({minX:x-r,minY:z-r,maxX:x+r,maxY:z+r})
const near=(b:BBox,x:number,z:number,r:number)=>x>=b.minX-r && x<=b.maxX+r && z>=b.minY-r && z<=b.maxY+r

function polygon(area:Pick<Area,'outline'|'holes'>,id:number) {
  const {x1,x2,z1,z2}=bounds(area.outline)
  const b:Block={minX:x1,minY:z1,maxX:x2,maxY:z2,outline:area.outline,id}
  if(area.holes?.length || area.outline.length>30) {
    // A crossing test plus a 2 m clearance disk needs only nearby edge rows.
    const strips=b.strips=new Map<number,XZ[]>()
    for(const ring of [area.outline,...area.holes??[]]) for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const a=ring[j],c=ring[i]
      const from=Math.floor((Math.min(a[1],c[1])-2)/12),to=Math.floor((Math.max(a[1],c[1])+2)/12)
      for(let k=from;k<=to;k++){
        let row=strips.get(k)
        if(!row){row=[];strips.set(k,row)}
        row.push(a,c)
      }
    }
  }
  return b
}

// Signed clearance, positive inside, exact up to the 2 m planting envelope.
function inset(b:Block,x:number,z:number) {
  const p=b.strips?b.strips.get(Math.floor(z/12)):b.outline
  if(!p)return -Infinity
  let inside=false, d=4
  const stride=b.strips?2:1
  for(let i=stride-1;i<p.length;i+=stride){
    const a=p[i?i-1:p.length-1],c=p[i]
    const dx=x-a[0],dz=z-a[1],u=c[0]-a[0],v=c[1]-a[1]
    if((a[1]>z)!==(c[1]>z) && dx<u*dz/v)inside=!inside
    if(Math.min(a[0],c[0])-x>2 || x-Math.max(a[0],c[0])>2)continue
    const t=clamp((dx*u+dz*v)/(u*u+v*v||1),0,1)
    d=Math.min(d,(dx-u*t)**2+(dz-v*t)**2)
  }
  return (inside?1:-1)*Math.sqrt(d)
}
function offset(l:Line,x:number,z:number) {
  const a=x-l.x,b=z-l.z,t=clamp(a*l.tx+b*l.tz,0,l.length)
  return Math.sqrt((a-l.tx*t)**2+(b-l.tz*t)**2)-l.half
}

/** Immutable map indices. Detailed beds are generated in world tiles as the camera
 * approaches, so a far-off district doesn't pay for every blade on every lawn. */
export class Garden {
  readonly parks=new RBush<Block>()
  private blocks=new RBush<Block>()
  private roads=new RBush<Line>()
  private fixtures=new RBush<Site & BBox>()
  private readonly seed:number
  constructor(private city:City){
    this.seed=hash(city.map.id+'/horticulture')
    const parks:Block[]=[],obstacles:Block[]=[],lines:Line[]=[]
    for(const a of city.map.areas){
      if(a.outline.length<3) continue
      if(a.kind==='park')parks.push(polygon(a,parks.length))
      else obstacles.push(polygon(a,-1))
    }
    for(const b of city.buildings)obstacles.push(polygon(b,-1))
    this.parks.load(parks)
    this.blocks.load(obstacles)
    for(const r of city.map.roads){
      const half=r.width*.5
      const path=/^(pedestrian|footway|path|cycleway|sidewalk|walkway|steps|trail)$/.test(r.kind)
      const fast=/^(motorway|trunk|motorway_link|trunk_link)$/.test(r.kind)
      const minor=/^(service|living_street)$/.test(r.kind)
      const walk=path?0:fast?.66:minor?1.05:clamp(.8+r.width*.18,1.8,3.6)
      const curb=!r.bridge && !path && !fast && !minor && r.width>=5.4
      for(let i=1;i<r.path.length;i++){
        const [x,z]=r.path[i-1],[x2,z2]=r.path[i]
        const len=Math.hypot(x2-x,z2-z)
        if(len<.05)continue
        lines.push({x,z,tx:(x2-x)/len,tz:(z2-z)/len,length:len,half,walk,curb,
          seed:this.seed^Math.imul(lines.length+1,7123877),
          minX:Math.min(x,x2)-half,maxX:Math.max(x,x2)+half,
          minY:Math.min(z,z2)-half,maxY:Math.max(z,z2)+half})
      }
    }
    this.roads.load(lines)
  }

  private open(x:number,z:number,r:number,owner?:Line,corner=2.2) {
    if(Math.max(Math.abs(x),Math.abs(z))+r>this.city.map.radius) return false
    const query=box(x,z,r)
    for(const b of this.blocks.search(query)) if(inset(b,x,z)>-r)return false
    let side=owner
    for(const l of this.roads.search(box(x,z,r+corner))) {
      const space=offset(l,x,z)
      if(space<r)return false
      if(space>r+corner)continue
      // The ground rounds intersection corners and mitres offset polylines.
      // Reserve the return on both approaches, including split street names.
      if(side && Math.abs(l.tx*side.tx+l.tz*side.tz)<.988)return false
      const along=(x-l.x)*l.tx+(z-l.z)*l.tz
      if((along<0 || along>l.length) && space<r+1.25)return false
      side??=l
    }
    return true
  }

  // Street trees already have physical pit positions. Test each corner of the
  // guard against the same exclusions as a freestanding curb planter.
  guardFits(x:number,z:number,yaw:number) {
    if(this.open(x,z,1.01))return true
    // A narrow median can fit a square pit even when its circumcircle
    // overlaps the kerb. Cover the oriented footprint with nine smaller disks.
    const c=Math.cos(yaw)*.47,s=Math.sin(yaw)*.47
    for(let u=-1;u<=1;u++)for(let w=-1;w<=1;w++){
      if(!this.open(x+c*u+s*w,z+c*w-s*u,.334,undefined,1.92))return false
    }
    return true
  }

  private borders(parks:Block[],rect:BBox){
    for(const p of parks){
      const ring=p.outline,area=signedArea(ring),side=Math.sign(area)
      if(Math.abs(area)<140)continue
      for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const a=ring[j],d=ring[i]
        if(Math.min(a[0],d[0])>rect.maxX+8||Math.max(a[0],d[0])<rect.minX-8||
           Math.min(a[1],d[1])>rect.maxY+8||Math.max(a[1],d[1])<rect.minY-8)continue
        const rand=rng(this.seed^p.id*6431^i*697721)
        const len=Math.hypot(d[0]-a[0],d[1]-a[1])
        if(len<5.1 || rand()<.25)continue
        const tx=(d[0]-a[0])/len,tz=(d[1]-a[1])/len
        const panels=Math.max(2,Math.round((len-1)/2.3)),width=(len-1)/panels
        const gate=4+Math.floor(rand()*6)
        for(let k=0;k<panels;k++){
          if((k+gate)%10>=8)continue
          const t=.5+width*(k+.5)
          const x=a[0]+t*tx-.37*tz*side,z=a[1]+t*tz+.37*tx*side
          const seed=rand()*1e9|0
          if(!near(rect,x,z,6))continue
          // Cover each long base with overlapping disks, including both ends.
          let valid=true
          for(let q=0;q<6;q++){
            const off=width*((q+.5)/6-.5),px=x+tx*off,pz=z+tz*off
            const pad=Math.hypot(width/12,.105)+.02
            if(inset(p,px,pz)<pad || !this.open(px,pz,pad)){valid=false;break}
          }
          if(valid)this.fixtures.insert({...box(x,z,0),x,z,kind:'rail',yaw:Math.atan2(-tz,tx),radius:width,height:1,seed})
        }
      }
    }
  }

  private pots(lines:Line[],rect:BBox) {
    for(const l of lines) {
      if(!l.curb || l.length<11)continue
      const rand=rng(l.seed)
      for(const side of [-1,1]) {
        const nx=-l.tz*side,nz=l.tx*side
        for(let t=4+rand()*5;t<l.length-4;t+=4.2+rand()*.8){
          const x=l.x+t*l.tx+nx*l.half,z=l.z+t*l.tz+nz*l.half
          const seed=rand()*1e9|0
          if(!near(rect,x,z,9))continue
          // Planted medians must actually be between two close, parallel
          // carriageways with a walkable strip wide enough for the whole pot.
          let gap=Infinity
          for(const q of this.roads.search(box(x,z,5.6))){
            if(l===q || !q.curb || Math.abs(q.tx*l.tx+q.tz*l.tz)<.953)continue
            const s=(x-q.x)*q.tx+(z-q.z)*q.tz
            if(s<1 || s>q.length-1 || (q.x+s*q.tx-x)*nx+(q.z+s*q.tz-z)*nz<0)continue
            gap=Math.min(gap,offset(q,x,z))
          }
          const island=gap>1.7 && gap<Math.min(5,l.walk*2-.1)
          if(!island && (seed>2.3e8 || l.walk<1.95)) continue
          const d=island?gap*.5:.77
          const px=x+nx*d,pz=z+nz*d
          const r=island?.73:.55
          if(this.fixtures.collides(box(px,pz,island?2.7:6)) || !this.open(px,pz,r+.1,l))continue
          this.fixtures.insert({...box(px,pz,0),x:px,z:pz,kind:island?'island':'planter',
            yaw:Math.atan2(-l.tz,l.tx),radius:r,height:1,seed})
        }
      }
    }
  }

  tile(ix:number,iz:number) {
    const x0=ix*CELL,z0=iz*CELL,rect={minX:x0,minY:z0,maxX:x0+CELL,maxY:z0+CELL}
    const query=box(x0+CELL/2,z0+CELL/2,CELL/2+10)
    const parks=this.parks.search(query),roads=this.roads.search(query)
    this.fixtures.clear()
    this.borders(parks,rect)
    this.pots(roads,rect)
    const items:Site[]=this.fixtures.search(rect).filter(s=>s.x<rect.maxX&&s.z<rect.maxY)
    if(!this.parks.collides(rect))return items
    const blocks=this.blocks.search(query)
    const rand=rng(this.seed^Math.imul(ix,9876553)^Math.imul(iz,319429))
    // The fine jitter removes regular rows. Larger coherent patches follow the
    // boundary, with drifts of one species and deliberately open swathes of lawn.
    for(let u=0;u<18;u++)for(let v=0;v<18;v++){
      const x=x0+(u+.08+rand()*.84)*CELL/18,z=z0+(v+.08+rand()*.84)*CELL/18
      let edge=0
      for(const p of parks) if(near(p,x,z,0))edge=Math.max(edge,inset(p,x,z))
      if(edge<.29)continue
      const field=Math.sin(x*.094+Math.sin(z*.16))+Math.sin(z*.157+x*.051)+.65*Math.cos(z*.42-x*.34)
      const drift=Math.sin(z*.35+x*.17)+Math.cos(x*.51-z*.117)
      const small=field<-.32 && edge>1.8
      const turf=small && rand()<.85
      let r=Math.min(edge,1.43,this.city.map.radius-Math.max(Math.abs(x),Math.abs(z)))
      for(const b of blocks)if(near(b,x,z,r))r=Math.min(r,-inset(b,x,z))
      if(r<.29)continue
      for(const l of roads)if(near(l,x,z,l.walk+r))r=Math.min(r,offset(l,x,z)-l.walk)
      if(r<.29)continue
      const lush=field+.6*(rand()-.5), roll=rand()
      const kind:Kind=turf?'carpet':small?'grass':drift>1.27 && roll<.65?'bloom':lush>.43 && roll<.81?'shrub':drift<-.67?'fern':'grass'
      const radius=Math.min(r-.02,(kind==='shrub'? .89:kind==='fern'?.71:.62)+rand()*.53)
      const height=small?.09+rand()*.09:kind==='shrub'? .66+.21*lush+rand()*.31:kind==='grass'?.27+rand()*.48:kind==='fern'?.44+rand()*.36:.49+rand()*.29
      items.push({kind,x,z,yaw:rand()*Math.PI*2,radius,height:Math.min(1.45,height,radius*1.58),seed:rand()*1e9|0})
    }
    return items
  }
  dispose(){
    this.parks.clear()
    this.roads.clear()
    this.blocks.clear()
    this.fixtures.clear()
  }
}
