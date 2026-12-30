import RBush from 'rbush'
import type { Area, Road, XZ } from '../../core/types'
import { clamp, hash } from '../../core/math'
import type { Layer } from './sweep'

// The two station limits are the nearest edges of the junctions in either direction.
// One run can span multiple source segments. Dashes and wear use uninterrupted station.
export interface Run {
  x: number; z: number; dx: number; dz: number; s: number
  half: number; mode: number; start: number; end: number; parkway?:boolean; finish?:number
}

type Gap = { s: number; radius: number }
interface Way {
  road: Road; half: number; margin: number; mode: number; finish: number
  walk: boolean; express: boolean; gaps: Gap[]; parts: Part[]
}
interface Part {
  way: Way; a: XZ; b: XZ; dx: number; dz: number; length: number; s: number
  minX: number; minY: number; maxX: number; maxY: number
  inSlope: number; outSlope: number
  inMate?: Part; outMate?: Part
}

// Source ways often split at a junction. Keep their paving mix independent of map
// order, centreline direction and extra survey points along the same street.
function streetFinish(road: Road) {
  const name = road.name?.trim()
  if (name) return hash(name) >>> 20
  const a = String(road.path[0]), b = String(road.path[road.path.length-1])
  return hash(road.kind + (a < b ? a + '/' + b : b + '/' + a)) >>> 20
}

function wayOf(road: Road, varyFinish: boolean): Way {
  const { kind, width } = road
  const walk = /^(pedestrian|footway|path|cycleway|sidewalk|walkway|steps|trail)$/.test(kind)
  const express = /^(motorway|trunk|motorway_link|trunk_link)$/.test(kind)
  const oneWay = width < 5.4 || /^(motorway|motorway_link|trunk_link)$/.test(kind)
  const mode = /^(service|living_street)$/.test(kind) ? 0 : (oneWay ? 1 : 2) + (express ? 2 : 0)
  const margin = walk ? 0 : express ? .66 : !mode ? 1.05 : road.parkway ? 3.34 : clamp(.8 + width * .18, 1.8, 3.6)
  const finish = varyFinish ? streetFinish(road) : 0
  const way: Way = { road, half: width * .5, walk, mode, express, margin, finish, gaps: [], parts: [] }

  // Remove repeated points and nearly straight subdivisions without moving the endpoints.
  const pts: XZ[] = []
  for (const p of road.path) {
    if (!Number.isFinite(p[0] + p[1])) continue
    const a = pts[pts.length - 2], b = pts[pts.length - 1]
    if (b && Math.abs(p[0] - b[0]) + Math.abs(p[1] - b[1]) < .005) continue
    if (a) {
      const u = b[0] - a[0], v = b[1] - a[1], w = p[0] - b[0], h = p[1] - b[1]
      if (u * w + v * h > 0 && Math.abs(u * h - v * w) < .035 * Math.hypot(u + w, v + h)) pts.pop()
    }
    pts.push(p)
  }
  let s = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], u = b[0] - a[0], v = b[1] - a[1]
    const length = Math.hypot(u, v)
    way.parts.push({ way, a, b, dx: u / length, dz: v / length, s, length, inSlope: 0, outSlope: 0,
      minX: Math.min(a[0], b[0]) - .5, minY: Math.min(a[1], b[1]) - .5,
      maxX: Math.max(a[0], b[0]) + .5, maxY: Math.max(a[1], b[1]) + .5 })
    s += length
  }
  return way
}

function intersect(a: Part, b: Part, layers: Layer[]) {
  if (a.way === b.way) return
  const sin = a.dx * b.dz - a.dz * b.dx
  if (Math.abs(sin) < .31) return
  const u = b.a[0] - a.a[0], v = b.a[1] - a.a[1]
  const t = (u * b.dz - v * b.dx) / sin, r = (u * a.dz - v * a.dx) / sin
  if (t < -.6 || t > a.length + .6 || r < -.6 || r > b.length + .6) return
  if ((t < .02 && a.inMate === b) || (t > a.length - .02 && a.outMate === b)) return
  const cosine = a.dx * b.dx + a.dz * b.dz, dot = Math.abs(cosine)
  const gradeChange = !!a.way.road.bridge !== !!b.way.road.bridge
  if (gradeChange && (a.way.express || b.way.express) && Math.min(t, r, a.length-t, b.length-r) > 1) return
  function approach(p: Part, offset: number, q: Part) {
    if (!p.way.mode || (!q.way.mode && q.way.half < 3)) return
    const radius = (q.way.half + dot * p.way.half) / Math.abs(sin)
    p.way.gaps.push({ s: p.s + offset, radius: Math.min(19, radius) + 1.27 })
  }
  approach(a, t, b)
  approach(b, r, a)

  if (dot > .72 || a.way.express || b.way.express || !a.way.mode || !b.way.mode) return
  // Trim the inside corner of the sidewalk. The quadratic return starts and ends on
  // the two actual offset lines, so oblique intersections keep the approach widths.
  const x = a.a[0] + a.dx * t, z = a.a[1] + a.dz * t
  const aw = a.way.half, bw = b.way.half
  for (const da of [-1,1]) for (const db of [-1,1]) {
    const dotAB = cosine * da * db
    const alongA = (bw + dotAB * aw) / Math.abs(sin)
    const alongB = (aw + dotAB * bw) / Math.abs(sin)
    const trim = Math.min(1.68, (da > 0 ? a.length - t : t) - alongA, (db > 0 ? b.length - r : r) - alongB)
    if (trim < .64 || alongA < 0 || alongB < 0) continue
    const side = Math.sign(sin * da * db) * aw
    const px = x + da * (a.dx * alongA - a.dz * side)
    const pz = z + da * (a.dz * alongA + a.dx * side)
    const point = (u: number, v: number): XZ => [
      px + trim * (da * a.dx * u + db * b.dx * v),
      pz + trim * (da * a.dz * u + db * b.dz * v),
    ]
    const run: Run = { x: a.a[0], z: a.a[1], dx: a.dx, dz: a.dz, s: a.s,
      half: aw, mode: 0, start: 0, end: 0, finish: a.way.finish }
    layers.push({ kind: 'asphalt', y: .025, run, priority: 90, bridge: a.way.road.bridge && b.way.road.bridge,
      outline: [point(-.01,-.01),point(1,0),point(4/9,1/9),point(1/9,4/9),point(0,1)] })
  }
}

// N = (-dz,dx) is right of the driver in this Y-up coordinate system.
function offset(p: Part, s: number, side: number, slope: number): XZ {
  const t = s + side * slope
  return [p.a[0] + t * p.dx - p.dz * side, p.a[1] + t * p.dz + p.dx * side]
}

function layer(layers: Layer[], way: Way, run: Run, outline: XZ[], walk: boolean) {
  const bridge = way.road.bridge
  const priority = (bridge ? 40 : 0) + (walk ? 10 : 100) + Math.min(way.half, 40) * .1
  layers.push({ kind: walk ? 'walk' : 'asphalt', outline, bridge, priority, run, y: walk ? .16 : .025 })
}

function ribbon(layers: Layer[], p: Part, from: number, to: number, start: number, end: number) {
  const w = p.way
  const run: Run = { x: p.a[0], z: p.a[1], dx: p.dx, dz: p.dz, s: p.s, half: w.walk ? 0 : w.half,
    mode: w.mode, start, end, parkway: w.road.parkway, finish: w.finish }
  const left = from === 0 ? p.inSlope : 0, right = to === p.length ? p.outSlope : 0
  function belt(r: number, walk: boolean) {
    layer(layers, w, run, [
      offset(p, from, -r, left), offset(p, from, r, left),
      offset(p, to, r, right), offset(p, to, -r, right),
    ], walk)
  }
  belt(w.half + w.margin, true)
  if (!w.walk) belt(w.half, false)
}

// Offset-line intersection gives the exact miter for both sidewalks and asphalt.
// At a hairpin or a short inside edge the miter would fold back. Use a round return.
function join(layers: Layer[], a: Part, b: Part, reverseA = false, reverseB = false) {
  const dir = reverseA === reverseB ? 1 : -1
  const sin = dir * (a.dx * b.dz - a.dz * b.dx)
  const dot = dir * (a.dx * b.dx + a.dz * b.dz)
  const tangent = sin / Math.max(1e-8, 1 + dot)
  const w = a.way
  if (w.half === b.way.half && w.margin === b.way.margin && dot > -.66
    && Math.abs(tangent) * (w.half + w.margin) < Math.min(a.length, b.length) * .49) {
    if (reverseA) a.inSlope = -tangent
    else a.outSlope = -tangent
    if (reverseB) b.outSlope = tangent
    else b.inSlope = tangent
    return
  }
  const angle = Math.atan2(sin, dot)
  if (Math.abs(angle) < 1e-5) return
  const n = Math.max(1, Math.ceil(Math.abs(angle) / .4))
  const origin = reverseA ? a.a : a.b
  const run: Run = { x: origin[0], z: origin[1], dx: a.dx, dz: a.dz, s: a.s + (reverseA ? 0 : a.length),
    half: w.half, mode: 0, start: 0, end: 0, finish: w.finish }
  function arc(width: number, widthB: number, walk: boolean) {
    const loop = [origin]
    for (let i = 0; i <= n; i++) {
      const r = (width + (widthB-width)*i/n) * ((angle > 0) !== reverseA ? -1 : 1)
      const c = Math.cos(i * angle / n) * r, d = Math.sin(i * angle / n) * r
      loop.push([origin[0] - a.dz * c - a.dx * d, origin[1] + a.dx * c - a.dz * d])
    }
    layer(layers, w, run, loop, walk)
  }
  arc(w.half + w.margin, b.way.half + b.way.margin, true)
  if (!w.walk) arc(w.half, b.way.half, false)
}

function joinEnds(ways: Way[], layers: Layer[]) {
  // Street names, widths and source tiles can split a single bend into separate ways.
  const endpoints = new Map<string, { p: Part; start: boolean }[]>()
  for (const { parts } of ways) {
    if (!parts.length) continue
    for (const start of [true, false]) {
      const p = start ? parts[0] : parts[parts.length-1]
      const point = start ? p.a : p.b
      const key = point[0] + ',' + point[1]
      const entries = endpoints.get(key) ?? []
      entries.push({ p, start })
      endpoints.set(key, entries)
    }
  }
  for (const entries of endpoints.values()) {
    if (entries.length !== 2) continue
    const [a,b] = entries
    if (a.p.way === b.p.way || a.p.way.walk !== b.p.way.walk) continue
    if (a.start) a.p.inMate = b.p
    else a.p.outMate = b.p
    if (b.start) b.p.inMate = a.p
    else b.p.outMate = a.p
    join(layers, a.p, b.p, a.start, !b.start)
  }
}

function buildWay(layers: Layer[], w: Way) {
  const { parts } = w
  if (!parts.length) return
  for (let i = 1; i < parts.length; i++) join(layers, parts[i - 1], parts[i])
  const first = parts[0], last = parts[parts.length - 1]
  if (parts.length > 2 && first.a[0] === last.b[0] && first.a[1] === last.b[1]) join(layers, last, first)

  // Several arms at a node give several hits. Keep a single exclusion zone for all arms.
  const gaps: Gap[] = []
  for (const g of w.gaps.sort((a, b) => a.s - b.s)) {
    const prev = gaps[gaps.length - 1]
    if (prev && g.s - prev.s < 1) prev.radius = Math.max(prev.radius, g.radius)
    else gaps.push(g)
  }
  let j = 0
  for (const p of parts) {
    const pad = w.half + w.margin
    let from = 0
    while (j < gaps.length && gaps[j].s - p.s <= .01 + Math.abs(p.inSlope) * pad) j++
    while (j < gaps.length && gaps[j].s - p.s < p.length - .01 - Math.abs(p.outSlope) * pad) {
      const to = gaps[j].s - p.s
      ribbon(layers, p, from, to, j ? gaps[j - 1].s + gaps[j - 1].radius : -10000, gaps[j].s - gaps[j].radius)
      from = to
      j++
    }
    ribbon(layers, p, from, p.length, j ? gaps[j - 1].s + gaps[j - 1].radius : -10000,
      j < gaps.length ? gaps[j].s - gaps[j].radius : 10000 + p.s)
  }
}

// The road and plaza outlines come from different surveys. Where a long plaza side
// follows a sidewalk but falls just short of its back edge, carry the concrete to it.
// These low-priority aprons can occupy only bare land. Parks, holes, streets, mapped
// paving and all water cuts keep their original precedence.
function forecourts(layers: Layer[], areas: Area[], roads: RBush<Part>) {
  for (const area of areas) {
    if (area.kind !== 'plaza') continue
    const ring = area.outline
    for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const a=ring[j], b=ring[i], dx=b[0]-a[0], dz=b[1]-a[1]
      const length=Math.hypot(dx,dz)
      if (length<3) continue
      const parts=roads.search({minX:Math.min(a[0],b[0])-21,minY:Math.min(a[1],b[1])-21,
        maxX:Math.max(a[0],b[0])+21,maxY:Math.max(a[1],b[1])+21})
      for (const p of parts) {
        if (p.way.express || p.way.road.bridge || Math.abs(dx*p.dx+dz*p.dz)<length*.965) continue
        const u=a[0]-p.a[0], v=a[1]-p.a[1], sa=u*p.dx+v*p.dz, sb=sa+dx*p.dx+dz*p.dz
        const lo=Math.max(0,Math.min(sa,sb)), hi=Math.min(p.length,Math.max(sa,sb))
        if (hi-lo<1) continue
        const width=p.way.half+p.way.margin
        const t=v*p.dx-u*p.dz, slope=(dz*p.dx-dx*p.dz)/(sb-sa)
        const near=Math.abs(t+(lo-sa)*slope)-width, far=Math.abs(t+(hi-sa)*slope)-width
        if (Math.max(near,far)>2.22 || Math.min(near,far)<-.44 || Math.max(near,far)<.02) continue
        const side=Math.sign(t+((lo+hi)*.5-sa)*slope)
        const inner=side*(width-.12), outer=side*(width+2.35)
        const left=lo-2.85, right=hi+2.85
        const run:Run={x:p.a[0],z:p.a[1],dx:p.dx,dz:p.dz,s:p.s,half:p.way.half,mode:0,start:0,end:0,finish:p.way.finish}
        layers.push({kind:'walk',y:.16,priority:.25,run,outline:[
          offset(p,left,inner,0),offset(p,left,outer,0),offset(p,right,outer,0),offset(p,right,inner,0),
        ]})
      }
    }
  }
}

export function groundLayers(areas: Area[], roads: Road[], varyFinish = false) {
  const layers: Layer[] = areas.map(a => ({ ...a, priority: (a.kind === 'plaza' ? 3 : a.kind === 'park' ? 2 : 1),
    y: a.kind === 'park' || a.kind === 'plaza' ? .16 : 0 }))
  const ways = roads.filter(r => r.width > 0 && Number.isFinite(r.width)).map(r => wayOf(r, varyFinish))
  joinEnds(ways, layers)
  const index = new RBush<Part>()
  for (const way of ways) {
    if (way.walk) continue
    for (const p of way.parts) {
      for (const q of index.search(p)) intersect(p, q, layers)
      index.insert(p)
    }
  }
  forecourts(layers,areas,index)
  for (const w of ways) buildWay(layers, w)
  return layers
}
