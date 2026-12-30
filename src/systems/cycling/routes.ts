import type { City, Road, XZ } from '../../core/types'
import { clamp, lerp } from '../../core/math'

// Four contiguous ways bound each selected block, traversed clockwise.
// Intersections are taken from the actual shared OSM points. Skip a loop if
// a survey revision disconnects it or changes its kerb to a parking lane.
const blocks: [string,string,string,string,number][] = [
  ['Hamilton Street','Forest Avenue','Greenleaf Street','Judson Avenue',.143],
  ['Lee Street','Forest Avenue','Main Street','Judson Avenue',.25],
  ['Greenleaf Street','Sheridan Road','Lee Street','Michigan Avenue',.36],
  ['Kedzie Street','Michigan Avenue','Keeney Street','Forest Avenue',.53],
  ['Greenleaf Street','Elmwood Avenue','Lee Street','Maple Avenue',.8],
  ['Kedzie Street','Judson Avenue','Keeney Street','Hinman Avenue',.68],
  ['Lee Street','Judson Avenue','Main Street','Hinman Avenue',.48],
]

type Segment = {x:number; z:number; dx:number; dz:number}
type Sample = Segment & {time:number; s:number; bank:number; pace:number}
export interface Route {
  points: Sample[]
  duration:number
  length:number
  start:number
  id:number
}

function loop(ways:Road[]) {
  const corners:XZ[]=[]
  for(let i=0;i<4;i++) {
    const prev=ways[(i+3)%4]
    const p=ways[i].path.find(a=>prev.path.some(b=>a[0]===b[0] && a[1]===b[1]))
    if(!p)return
    corners.push(p)
  }
  if(corners[1][0]-corners[0][0]<64 || corners[2][1]-corners[1][1]<64)return
  const runs:Segment[]=[]
  for(let i=0;i<4;i++) {
    const road=ways[i], path=road.path
    const from=path.indexOf(corners[i]), to=path.findIndex(p=>p[0]===corners[(i+1)%4][0]&&p[1]===corners[(i+1)%4][1])
    const step=Math.sign(to-from), out=road.width*.5-.66
    for(let j=from;j!==to;j+=step) {
      const [x,z]=path[j], [u,w]=path[j+step], d=Math.hypot(u-x,w-z)
      if(d<.5)continue
      const dx=(u-x)/d,dz=(w-z)/d
      runs.push({x:x-out*dz,z:z+out*dx,dx,dz})
    }
  }
  return runs
}

// Meet the offset lines at their mitre, then trim and round the turn.
// The straight portions remain strictly parallel to the surveyed kerb.
function sample(city:City,runs:Segment[],id:number,offset:number):Route|undefined {
  const pts:Sample[]=[]
  const turns:number[]=[]
  let length=0
  function put(x:number,z:number) {
    if(pts.length) {
      const last=pts[pts.length-1]
      const d=Math.hypot(x-last.x,z-last.z)
      if(d<.004)return
      length+=d
    }
    pts.push({x,z,dx:0,dz:0,s:length,bank:0,pace:0,time:0})
  }
  for(let i=0;i<runs.length;i++) {
    const b=runs[i], a=runs[(i+runs.length-1)%runs.length]
    const turn=a.dx*b.dz-a.dz*b.dx
    const t=Math.abs(turn)<.0001?0:((b.x-a.x)*a.dz-(b.z-a.z)*a.dx)/turn
    const x=b.x+t*b.dx,z=b.z+t*b.dz
    const round=Math.abs(turn)>.45 ? 1.19 : .67
    for(let j=0;j<=12;j++) {
      const f=j/12, u=-round*(1-f)**2, v=round*f*f
      put(x+u*a.dx+v*b.dx,z+u*a.dz+v*b.dz)
      if(j===6&&Math.abs(turn)>.45)turns.push(length)
    }
  }
  if(pts.length<8 || turns.length!==4)return
  put(pts[0].x,pts[0].z)
  const count=pts.length-1
  let duration=0
  const points:Sample[]=[]
  const cruise=4.32+(id%4)*.264
  for(let i=0;i<count;i++) {
    const p=pts[i], q=pts[i+1]
    const distance=q.s-p.s, n=Math.max(1,Math.ceil(distance/.94))
    for(let j=0;j<n;j++) {
      const f=j/n, x=lerp(p.x,q.x,f), z=lerp(p.z,q.z,f), s=lerp(p.s,q.s,f)
      if(city.at(x,z,1)||city.waterAt(x,z))return
      let next=Infinity
      for(const t of turns) {
        const d=Math.abs(t-s)
        next=Math.min(next,d,length-d)
      }
      // Brake well before the corner, bank gently, then regain road speed.
      const pace=Math.min(cruise,Math.sqrt(1.68**2+2.38*Math.max(0,next-.93)))
      const bank=.169*Math.exp(-next*next*.9)
      points.push({x,z,dx:0,dz:0,s,bank,pace,time:duration})
      duration+=distance/(n*pace)
    }
  }
  for(let i=0;i<points.length;i++) {
    const p=points[(i+points.length-1)%points.length], q=points[(i+1)%points.length]
    const d=Math.hypot(q.x-p.x,q.z-p.z)
    if(!d)return
    points[i].dx=(q.x-p.x)/d
    points[i].dz=(q.z-p.z)/d
  }
  points.push({...points[0],s:length,time:duration})
  return {points,duration,length,start:duration*offset,id}
}

export function circuits(city:City) {
  const routes:Route[]=[]
  for(const [id,[top,right,bottom,left,offset]] of blocks.entries()) {
    const named=(name:string)=>city.map.roads.filter(r=>r.name===name&&!r.bridge&&r.width>=7.6&&r.width<11.3)
    const n=named(top), e=named(right), s=named(bottom), w=named(left)
    choose:for(const a of n)for(const b of e)for(const c of s)for(const d of w) {
      const runs=loop([a,b,c,d])
      if(!runs)continue
      const route=sample(city,runs,id,offset)
      if(!route)continue
      routes.push(route)
      break choose
    }
  }
  return routes
}

export function locate(route:Route, time:number, out:Sample) {
  const elapsed=time+route.start, t=elapsed%route.duration, p=route.points
  let lo=0,hi=p.length-1
  while(hi-lo>1) {
    const mid=(hi+lo)>>1
    if(p[mid].time<=t)lo=mid
    else hi=mid
  }
  const a=p[lo], b=p[hi], f=clamp((t-a.time)/(b.time-a.time),0,1)
  out.x=lerp(a.x,b.x,f); out.z=lerp(a.z,b.z,f)
  out.dx=lerp(a.dx,b.dx,f); out.dz=lerp(a.dz,b.dz,f)
  out.bank=lerp(a.bank,b.bank,f); out.pace=lerp(a.pace,b.pace,f)
  out.s=Math.floor(elapsed/route.duration)*route.length+lerp(a.s,b.s,f)
  out.time=time
  return out
}
