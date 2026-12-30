import type { Footprint, MapData, XZ } from '../../core/types'
import { lerp } from '../../core/math'

export const tau = Math.PI * 2
export function rect(w:number, d:number, x=0, z=0):XZ[] {
  return [[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]]
}

export function oval(rx:number, rz:number, n:number, x=0, z=0, angle=0):XZ[] {
  return Array.from({length:n}, (_,i) => [x+rx*Math.cos(angle+tau*i/n), z+rz*Math.sin(angle+tau*i/n)])
}

export function scaled(p:XZ[], s:number, cx=0, cz=0):XZ[] {
  return p.map(([x,z])=>[lerp(cx,x,s),lerp(cz,z,s)])
}

// Bowed elevations and much tighter corner radii on the Salesforce curtain wall.
export function salesPlan(r:number, n:number):XZ[] {
  return oval(1,1,n).map(([a,b])=>{
    const k = r / Math.pow(a**6+b**6,1/6)
    return [k*a,k*b]
  })
}

// The diagonal river frontage is tangent to a half-round on opposing ends.
export function riverPlan(w:number, d:number, x:number, n:number):XZ[] {
  const pts:XZ[]=[], r=10.5
  const tangent=Math.atan2(d-r,r-d*.46)-Math.acos(r/Math.hypot(r-d*.46,d-r))
  for (const sign of [1,-1]) {
    pts.push([x+sign*(-w*.5+d*.46), -sign*d*.5])
    for(let i=0;i<=n;i++) {
      const a = lerp(-Math.PI*.5,tangent,i/n)
      pts.push([x+sign*(w*.5-r+r*Math.cos(a)), sign*(-d*.5+r+r*Math.sin(a))])
    }
  }
  return pts
}

export interface Site {
  id:string; name:string; lat:number; lon:number; angle:number; height:number
  plan:XZ[]
  // Convex pieces for clipping adjacent lots on non-convex sites.
  pieces?:XZ[][]
  // Optional elevated outlines for tapered floors, picking and fracture loads.
  tiers?:[number,XZ[]][]
  supports?:[number,XZ[][]][]
  plaza?:XZ[]
  // Depth below the local street datum for hulls and submerged foundations.
  draft?:number
}

const wallFront:XZ[]=[[-21,-8],[17.3,-8],[17.3,7.6],[22.4,7.6],[22.4,29.8],[-21,28.4]]
const wallBack:XZ[]=[[-46.1,-30], [17.3,-28.5], [17.3,-8], [-46.1,-8]]
import { additionalSites as nyc } from './nyc-sites'
import { additionalSites as chicago } from './chicago-sites'
import { additionalSites as sf } from './sf-sites'
import {gardenWalks} from './garden-site'
import { internationalSites } from './world-sites'

export const sites:Site[] = [
  { id:'one-wtc', name:'One World Trade Center', lat:40.7129992, lon:-74.0131892, angle:27.35, height:541.32, plan:rect(60.96,60.96) },
  { id:'woolworth', name:'Woolworth Building', lat:40.7124549, lon:-74.0083336, angle:31.4, height:241.4, plan:rect(57.9,44) },
  { id:'wall-40', name:'40 Wall Street', lat:40.7069654, lon:-74.0096914, angle:37, height:282.5,
    plan:[...wallBack.slice(0,2),...wallFront.slice(2),wallFront[0],wallBack[3]],
    pieces:[wallBack,rect(38.3,36.4,-1.85,10.2),wallFront.slice(2,5).concat([[-21,28.4],[-21,7.6]])] },
  { id:'three-wtc', name:'3 World Trade Center', lat:40.7109847, lon:-74.0116925, angle:27.1, height:329,
    plan:[[-48,-28.5],[43.8,-28.5],[48, -16.8],[48,30],[-7,30],[-36,28]] },
  { id:'oculus', name:'World Trade Center Transportation Hub – Oculus', lat:40.711549, lon:-74.0114142, angle:38, height:51.2, plan:oval(55,16.5,32) },
  { id:'willis', name:'Willis Tower', lat:41.878885, lon:-87.635902, angle:-1, height:527, plan:rect(68.58,68.58) },
  { id:'marina-west', name:'Marina City West Tower', lat:41.8879577, lon:-87.62914, angle:-1, height:179.2, plan:oval(19.7,19.7,32) },
  { id:'marina-east', name:'Marina City East Tower', lat:41.8882082, lon:-87.628487, angle:-1, height:179.2, plan:oval(19.7,19.7,32) },
  { id:'river-tower', name:'Trump International Hotel & Tower Chicago', lat:41.8888752, lon:-87.6264616, angle:-43.2, height:423.1, plan:riverPlan(108,43,0,8) },
  { id:'pyramid', name:'Transamerica Pyramid', lat:37.7951663, lon:-122.4027858, angle:-9, height:260, plan:rect(53.04,53.04) },
  { id:'salesforce', name:'Salesforce Tower', lat:37.7897794, lon:-122.3969358, angle:-43, height:326.1, plan:salesPlan(25.45,32) },
  ...nyc,...chicago,...sf,...internationalSites,
]

export function origin(map:MapData, site:Site):XZ {
  const m = Math.PI * 6378137 / 180
  return [(site.lon-map.lon)*m*Math.cos(map.lat*Math.PI/180), (map.lat-site.lat)*m]
}

function area(p:XZ[]) {
  let a=0
  for(let i=0,j=p.length-1;i<p.length;j=i++) a+=p[i][0]*p[j][1]-p[j][0]*p[i][1]
  return Math.abs(a)/2
}

// Cut a shared lot along the least destructive separating facade. This keeps a
// neighbouring row house when an approximate map edge intrudes into the site.
function outside(p:XZ[], boundary:XZ[]):XZ[] {
  const whole=area(p)
  let largest=0, candidate:XZ[]=[]
  for(let i=0,j=boundary.length-1; i<boundary.length; j=i++) {
    const [ax,az]=boundary[j], dx=boundary[i][0]-ax, dz=boundary[i][1]-az
    const side=([x,z]:XZ)=>dx*(z-az)-dz*(x-ax)
    const kept:XZ[]=[]
    for(let k=0,l=p.length-1;k<p.length;l=k++){
      const a=p[l], b=p[k], v=side(a), w=side(b)
      if(v*w<0) kept.push([lerp(a[0],b[0],v/(v-w)), lerp(a[1],b[1],v/(v-w))])
      if(w<=0) kept.push(b)
    }
    const remaining=area(kept)
    if(remaining>=whole-.01) return p
    if(remaining>largest){ largest=remaining; candidate=kept }
  }
  return largest>=Math.max(9,whole*.68) ? candidate : []
}

export function prepareLandmarks(map:MapData):void {
  gardenWalks(map)
  for(const site of sites) {
    const [x,z]=origin(map,site)
    if(Math.hypot(x,z)>map.radius) continue
    const a=site.angle*Math.PI/180, c=Math.cos(a), s=Math.sin(a)
    const place=([u,v]:XZ):XZ=>[x+c*u-s*v,z+s*u+c*v]
    const outline=site.plan.map(place)
    const pieces=site.pieces?.map(p=>p.map(place)) ?? [outline]
    const kind='landmark:'+site.id
    if(site.plaza&&!map.buildings.some(f=>f.kind===kind))map.areas.push({kind:'plaza',outline:site.plaza.map(place)})
    const radius=Math.max(...site.plan.map(([u,v])=>Math.hypot(u,v)))
    const keep:Footprint[]=[]
    for(const f of map.buildings) {
      if(f.kind===kind) continue
      if(f.kind?.startsWith('landmark:')) { keep.push(f); continue }
      let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity
      for(const [u,v] of f.outline) {
        minX=Math.min(minX,u);maxX=Math.max(maxX,u);minZ=Math.min(minZ,v);maxZ=Math.max(maxZ,v)
      }
      if(maxX<x-radius || minX>x+radius || maxZ<z-radius || minZ>z+radius) { keep.push(f); continue }
      if(site.tiers&&f.height>site.height*.5&&minX<=x&&maxX>=x&&minZ<=z&&maxZ>=z)continue
      let rem=f.outline
      for(const p of pieces) { rem=outside(rem,p); if(!rem.length) break }
      if(rem.length>=3) keep.push(rem===f.outline?f:{...f,outline:rem,steps:undefined})
    }
    const steps=site.tiers?.map(([y,ring]):[number,XZ[]]=>[y,ring.map(place)])
    const supports=site.supports?.map(([y,rings]):[number,XZ[][]]=>[y,rings.map(p=>p.map(place))])
    keep.push({kind,name:site.name,outline,height:site.height,...(site.draft?{minHeight:-site.draft}:{}),...(steps?{steps}:{}),...(supports?{supports}:{})})
    map.buildings=keep
  }
}
