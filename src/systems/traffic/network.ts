import RBush from 'rbush'
import type { Building, City, Road, XZ } from '../../core/types'
import { clamp } from '../../core/math'

/** Lane distances, turn radii and vehicle lengths are in metres. */
interface Junction {
  x: number
  z: number
  trim: number
  arms: number
  exits: Lane[]
  phase: number
  mainX: number
  mainZ: number
  owner: number
  until: number
}
export interface Lane {
  x: number
  z: number
  dx: number
  dz: number
  length: number
  rank: number
  width: number
  limit: number
  end?: Junction
  bridge: boolean
}
interface Box { minX:number; minY:number; maxX:number; maxY:number }
interface Span extends Box { a:XZ; b:XZ; road:Road; cuts:number[] }
interface Wall extends Box { b:Building }
interface Link { from:Junction; to:Junction; road:Road; length:number }

function intersection(a:Span, b:Span) {
  if (!!a.road.bridge !== !!b.road.bridge) return
  const dx = a.b[0]-a.a[0], dz = a.b[1]-a.a[1]
  const ex = b.b[0]-b.a[0], ez = b.b[1]-b.a[1]
  const det = dx*ez - dz*ex
  if (Math.abs(det)<0.0001) return
  const x = b.a[0]-a.a[0], z = b.a[1]-a.a[1]
  const u = (x*ez-z*ex)/det, v = (x*dz-z*dx)/det
  if (u>=0 && u<=1 && v>=0 && v<=1) {
    if (u>0 && u<1) a.cuts.push(u)
    if (v>0 && v<1) b.cuts.push(v)
  }
}

// Intersect every boundary edge against the sides of the swept lane. This
// catches a thin corner even between path vertices or in a long straight.
function obstruction(b:Building, lane:Lane, clearance:number):[number,number] | undefined {
  const {x,z,dx,dz,length} = lane
  const p = b.outline
  if (p.length<3) return
  let lo = Infinity, hi = -Infinity
  let ax = p[p.length-1][0]-x, az = p[p.length-1][1]-z
  let u = ax*dx+az*dz, v = az*dx-ax*dz
  for (let i=0; i<p.length; i++) {
    ax = p[i][0]-x
    az = p[i][1]-z
    const s = ax*dx+az*dz, t = az*dx-ax*dz
    if (Math.min(v,t)<=clearance && Math.max(v,t)>=-clearance) {
      const a = Math.abs(v)<=clearance ? u : u + (s-u)*(Math.sign(v)*clearance-v)/(t-v)
      const c = Math.abs(t)<=clearance ? s : s + (u-s)*(Math.sign(t)*clearance-t)/(v-t)
      lo = Math.min(lo,a,c)
      hi = Math.max(hi,a,c)
    }
    u = s
    v = t
  }
  if (hi>=-1 && lo<=length+1) return [lo-0.45,hi+0.45]
}

/** Graph construction is a one-time city load cost. No city edits or per-frame path searches. */
export function buildLanes(city:City): Lane[] {
  const spans = new RBush<Span>()
  const walls = new RBush<Wall>()
  const nodes = new Map<number,Junction>()
  const links:Link[] = []
  const seen = new Map<Junction, Set<Junction>>()
  const lanes:Lane[] = []
  const boxes:Wall[] = []
  for (const b of city.buildings) {
    if ((b.minHeight ?? 0)>4 || b.outline.length<3) continue
    const box = { minX:Infinity, minY:Infinity, maxX:-Infinity, maxY:-Infinity, b }
    for (const [x,z] of b.outline) {
      box.minX = Math.min(box.minX,x)
      box.minY = Math.min(box.minY,z)
      box.maxX = Math.max(box.maxX,x)
      box.maxY = Math.max(box.maxY,z)
    }
    boxes.push(box)
  }
  walls.load(boxes)
  for (const road of city.map.roads) {
    if (road.width<3.2 || /^(footway|pedestrian|path|steps|cycleway|track|rail|platform|bridleway|construction|tunnel|walkway|trail|sidewalk|corridor)$/i.test(road.kind)) continue
    const path = road.path
    for (let i=1; i<path.length; i++) {
      const a = path[i-1], b = path[i]
      if (Math.hypot(b[0]-a[0],b[1]-a[1])<0.1) continue
      const span:Span = { minX:Math.min(a[0],b[0]), minY:Math.min(a[1],b[1]),
        maxX:Math.max(a[0],b[0]), maxY:Math.max(a[1],b[1]), a,b,road,cuts:[0,1] }
      for (const other of spans.search(span)) intersection(span,other)
      spans.insert(span)
    }
  }
  function junction(x:number,z:number) {
    const ix = Math.round(x), iz = Math.round(z)
    for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) {
      const node = nodes.get((ix+i)*65536+iz+j)
      if (node && (node.x-x)**2+(node.z-z)**2<1.8) return node
    }
    const node:Junction = {x,z,arms:0,trim:0,exits:[],phase:Math.abs(ix*11+iz*7)%24,mainX:0,mainZ:0,owner:-1,until:0}
    nodes.set(ix*65536+iz,node)
    return node
  }
  for (const {a,b,road,cuts} of spans.all()) {
    cuts.sort((x,y)=>x-y)
    let from = junction(a[0],a[1])
    for (let j=1;j<cuts.length;j++) {
      const to = junction(a[0]+(b[0]-a[0])*cuts[j], a[1]+(b[1]-a[1])*cuts[j])
      if (from===to) continue
      if (!seen.get(from)?.has(to)) {
        const length = Math.hypot(to.x-from.x,to.z-from.z)
        for (const n of [from,to]) {
          const adj = seen.get(n) ?? new Set<Junction>()
          adj.add(n===from ? to : from)
          seen.set(n,adj)
          n.arms++
          if (n.trim<road.width*0.5+0.9) {
            n.trim = clamp(road.width*0.5+0.9,4.5,10)
            n.mainX = (to.x-from.x)/length
            n.mainZ = (to.z-from.z)/length
          }
        }
        links.push({from,to,road,length})
      }
      from = to
    }
  }
  for (const node of nodes.values()) {
    if (node.arms<=2) node.trim = node.arms===1 ? 2 : 2.8
  }

  function add(from:Junction,to:Junction,road:Road,length:number,rank:number,offset:number,limit:number) {
    const dx = (to.x-from.x)/length, dz = (to.z-from.z)/length
    const start = Math.min(from.trim,length*0.38)
    const len = length-start-Math.min(to.trim,length*0.38)
    const x = from.x+dx*start-dz*offset, z = from.z+dz*start+dx*offset
    const ex = x+dx*len, ez = z+dz*len
    const lane:Lane = {x,z,dx,dz,rank,length:len,width:road.width,limit,bridge:!!road.bridge}
    const cuts:[number,number][] = []
    const candidates = walls.search({
      minX:Math.min(x,ex)-1.38, minY:Math.min(z,ez)-1.38, maxX:Math.max(x,ex)+1.38, maxY:Math.max(z,ez)+1.38
    })
    for (const {b} of candidates) {
      const hit = obstruction(b,lane,road.width>=7 ? 1.32 : 1.06)
      if (hit) cuts.push(hit)
    }
    function run(u:number,v:number) {
      if (v<=u || ((u!==0 || v!==len) && v-u<9)) return
      // Inferred over-water links must be confirmed by the road layer.
      if (!road.bridge && city.waterAt(x+dx*(u+v)*0.5,z+dz*(u+v)*0.5)) return
      const piece:Lane = {...lane,x:x+dx*u,z:z+dz*u,length:v-u,end:v===len?to:undefined}
      if (u===0) from.exits.push(piece)
      lanes.push(piece)
    }
    let u=0
    for (const [a,b] of cuts.sort((a,b)=>a[0]-b[0])) {
      if (a>u) run(u,Math.min(a,len))
      u = Math.max(u,b)
    }
    if (u<len) run(u,len)
  }
  for (const {from,to,road,length} of links) {
    const oneWay = road.width<5.4 || /^(motorway|motorway_link|trunk_link)$/.test(road.kind)
    const dual = road.width>=(oneWay ? 7 : 13.3)
    const limit = /^(motorway|trunk)$/.test(road.kind) ? 18.6 : /^(primary|secondary|arterial)$/.test(road.kind) ? 12.4 : road.width<6 ? 6.4 : 9.5
    for (let rank=0;rank<=(dual?1:0);rank++) {
      const offset = oneWay ? (dual ? (rank===0 ? -1.65 : 1.65) : 0) :
        (dual ? Math.min(3.35,road.width*0.236)*(rank+0.5) : clamp(road.width*0.215,1.25,2.15))
      add(from,to,road,length,rank,offset,limit)
      if (!oneWay) add(to,from,road,length,rank,offset,limit)
    }
  }
  return lanes
}

/** Give perpendicular approaches independent green windows, including all-red clearance. */
export function red(lane:Lane,time:number) {
  const j = lane.end
  if (!j || j.arms<3) return false
  const main = Math.abs(lane.dx*j.mainX+lane.dz*j.mainZ)>0.68
  return (time+j.phase+(main?0:12))%24>10.25
}
