import type {Footprint,XZ} from '../../core/types'
import {area,contains} from './clip'

interface Mass {base:number;height:number;size:number;outline:XZ[]}

// Accept points on a shared or quantized party wall. A centroid alone is
// ambiguous on a block with several adjacent building parts.
function supported(ring:XZ[],p:XZ){
  const [x,z]=p
  if(contains(ring,x,z))return true
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1]
    const k=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[1])*dz)/Math.max(.0001,dx*dx+dz*dz)))
    if((x-(a[0]+dx*k))**2+(z-(a[1]+dz*k))**2<1.45)return true
  }
  return false
}

function inside(ring:XZ[],outline:XZ[]){
  return outline.every(([x,z],i)=>{
    const q=outline[(i+1)%outline.length]
    return supported(ring,[x,z])&&supported(ring,[(x+q[0])*.5,(z+q[1])*.5])
  })
}

// Neighboring elevator cores and curtain-wall bays can be separate pieces of
// the same slab. Only bridge the pieces when they occupy most of the envelope.
function envelope(bays:Mass[]):XZ[]|undefined{
  if(!bays.length)return
  if(bays.length===1)return bays[0].outline
  const pts=bays.flatMap(b=>b.outline).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  function chain(dir:number){
    const out:XZ[]=[]
    for(let i=dir===1?0:pts.length-1;i>=0&&i<pts.length;i+=dir){
      const p=pts[i]
      while(out.length>=2){
        const a=out[out.length-2],b=out[out.length-1]
        if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>.14)break
        out.pop()
      }
      out.push(p)
    }
    out.pop()
    return out
  }
  const ring=chain(1).concat(chain(-1))
  if(area(ring)<=1.37*bays.reduce((total,p)=>total+p.size,0))return ring
}

export function measuredTiers(body:Mass,parts:Mass[]):Footprint['steps']{
  if(body.height<19||body.size<118||body.base>0||body.outline.length>160||parts.length>380)return
  const floor=Math.min(body.size*.06,92)
  const bays=parts.filter(p=>p.height>p.base+1.4&&p.size>=floor&&p.outline.length<=108&&inside(body.outline,p.outline))
  if(!bays.length)return
  const top=Math.max(...bays.map(b=>b.height))
  if(top<body.height*.67||bays.length>90)return
  // Ignore handrails, small roof ducts and ornamental spikes. Include the
  // elevation at which an adjoining low wing ends, even if the inner tower
  // is recorded as extending all the way down to ground.
  const cuts=[...new Set(bays.flatMap(p=>[p.base,p.height]))]
    .filter(y=>y>=3&&y<=body.height-2.8).sort((a,b)=>a-b)
  if(!cuts.length)return
  const steps:[number,XZ[]][]=[]
  let previous=body.outline,foot=0,size=body.size
  for(const y of cuts){
    if(y-foot<2.8)continue
    // Look above each cut for the next occupied floor, including short
    // overlaps in the height tags on neighboring storeys.
    const upper=bays.filter(p=>p.height>=y+2.7&&p.base<=y+1.6)
    const plan=envelope(upper)
    if(!plan||plan.length<3)continue
    const next=area(plan)
    if(next<64||next>size*.94||!inside(previous,plan))continue
    // A narrow equipment shaft partway up the wall is not a tower.
    if(bays.some(p=>p.base>=y+2.5&&p.height>y+5&&p.size>next*1.22))continue
    if(Math.max(...upper.map(p=>p.height))<y+4&&next<size*.46)continue
    steps.push([y,plan])
    previous=plan
    foot=y
    size=next
    if(steps.length===12)break
  }
  if(steps.length)return steps
}
