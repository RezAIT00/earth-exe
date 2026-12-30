import RBush from 'rbush'
import {baharAxis,hasBahar} from '../bridges/bahar'
import {at} from '../bridges/sites'
import {hasSkyway,skywayPath} from '../bridges/skyway'
import type { Area, City, Road, XZ } from '../../core/types'

export interface Corner {
  x: number
  z: number
  exits: Walk[]
  cover: boolean
}
export interface Walk {
  a: Corner
  b: Corner
  dx: number
  dz: number
  length: number
  park: boolean
  y: number
  minSide: number
  maxSide: number
  footfall?: number
  deck?: boolean
}

interface Barrier {
  minX: number
  minY: number
  maxX: number
  maxY: number
  x: number
  z: number
  dx: number
  dz: number
  length: number
  r: number
}

// Intersect the walking line with a buffered edge (rectangle and two round
// caps). Cut the whole interval, including obstacles thinner than a single step.
function cut(cuts: XZ[], edge: Barrier, x: number, z: number, dx: number, dz: number) {
  const ax = edge.x - x, az = edge.z - z
  const { r, length, dx: ex, dz: ez } = edge
  const u = ax * dx + az * dz, v = az * dx - ax * dz
  const du = ex * dx + ez * dz, dv = ez * dx - ex * dz
  const end = v + length * dv
  if (Math.min(v, end) > r || Math.max(v, end) < -r) return
  let lo = -Infinity, hi = Infinity
  const center = ax * ex + az * ez, side = az * ex - ax * ez
  if (Math.abs(du) > 1e-7) {
    const a = center / du, b = (center + length) / du
    lo = Math.min(a, b)
    hi = Math.max(a, b)
  } else if (center > 0 || center < -length) hi = -Infinity
  if (Math.abs(dv) > 1e-7) {
    const a = (side - r) / -dv, b = (side + r) / -dv
    lo = Math.max(lo, Math.min(a, b))
    hi = Math.min(hi, Math.max(a, b))
  } else if (Math.abs(side) > r) hi = -Infinity
  if (hi <= lo) { lo = Infinity; hi = -Infinity }
  for (let k = 0; k < 2; k++) {
    const d = k ? end : v, s = k ? u + du * length : u
    if (Math.abs(d) >= r) continue
    const reach = Math.sqrt(r * r - d * d)
    lo = Math.min(lo, s - reach)
    hi = Math.max(hi, s + reach)
  }
  if (lo < hi) cuts.push([lo, hi])
}

// Clipped parallel paths through lawns and public squares. Even/odd pairing
// handles holes and concave outlines independently of polygon winding.
function parkRoutes(area: Area, index: number, add: (a: XZ, b: XZ) => void) {
  const rings = [area.outline, ...(area.holes ?? [])]
  const angle = index * 2.4 + .45, c = Math.cos(angle), s = Math.sin(angle)
  let lo = Infinity, hi = -Infinity
  for (const [x, z] of area.outline) {
    lo = Math.min(lo, z * c - x * s)
    hi = Math.max(hi, z * c - x * s)
  }
  const count = Math.max(1, Math.min(42, Math.floor((hi - lo) / 21)))
  for (let i = 0; i < count; i++) {
    const v = lo + (hi - lo) * (i + .5) / count
    const cuts: number[] = []
    for (const ring of rings) {
      for (let j = 0, k = ring.length - 1; j < ring.length; k = j++) {
        const [ax, az] = ring[k], [bx, bz] = ring[j]
        const a = az * c - ax * s, b = bz * c - bx * s
        if ((a < v) === (b < v)) continue
        cuts.push(ax * c + az * s + ((bx - ax) * c + (bz - az) * s) * (v - a) / (b - a))
      }
    }
    cuts.sort((a, b) => a - b)
    for (let k = 1; k < cuts.length; k += 2) {
      const a = cuts[k - 1] + 1.25, b = cuts[k] - 1.25
      if (b > a + 7) add([a * c - v * s, a * s + v * c], [b * c - v * s, b * s + v * c])
    }
  }
}

function footpath(road: Road) {
  return /^(footway|pedestrian|path|sidewalk|walkway|trail|steps|cycleway)$/i.test(road.kind)
}

// Match the ribbon widths used by the ground system.
function sidewalk(road: Road) {
  if (road.parkway) return 3.34
  if (/^(service|living_street)$/i.test(road.kind)) return 1.05
  if (/^(motorway|trunk)(_link)?$/i.test(road.kind)) return .66
  return Math.min(3.6, Math.max(1.8, .8 + road.width * .18))
}

export function buildWalks(city: City, decks=false): Walk[] {
  const edges: Barrier[] = [], walks: Walk[] = []
  const sources: { a: XZ; b: XZ; road: Road }[] = []
  function edge(a: XZ, b: XZ, r: number) {
    const [x, z] = a, dx = b[0] - x, dz = b[1] - z, length = Math.hypot(dx, dz)
    if (length < .01) return
    edges.push({ minX: Math.min(x, b[0]) - r, minY: Math.min(z, b[1]) - r,
      maxX: Math.max(x, b[0]) + r, maxY: Math.max(z, b[1]) + r,
      x, z, dx: dx / length, dz: dz / length, length, r })
  }
  function ring(outline: XZ[]) {
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) edge(outline[j], outline[i], .96)
  }
  for (const building of city.buildings) if ((building.minHeight ?? 0) < 2.25) {
    const feet=building.sections?.[0]?.members
    if(feet?.length===1)ring(feet[0])
    else ring(building.outline)
  }
  for (const area of city.map.areas) if (area.kind === 'water') {
    ring(area.outline)
    if (area.holes) for (const hole of area.holes) ring(hole)
  }
  for (const road of city.map.roads) {
    if (road.bridge || /^(tunnel|corridor|construction)$/i.test(road.kind)) continue
    for (let i = 1; i < road.path.length; i++) {
      const a = road.path[i - 1], b = road.path[i]
      if (!footpath(road)) edge(a, b, road.width * .5 + Math.min(2.1, sidewalk(road) - .58))
      if (!/^(motorway|trunk|rail|freeway|expressway|cycleway|steps|track|platform)/i.test(road.kind)) {
        sources.push({ a, b, road })
      }
    }
  }
  const index = new RBush<Barrier>().load(edges)
  const corners = new Map<number, Corner>()
  function corner(x: number, z: number) {
    const ix = Math.round(x), iz = Math.round(z)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const node = corners.get((ix + i) * 65536 + iz + j)
      if (node && (node.x - x) ** 2 + (node.z - z) ** 2 < .34) return node
    }
    const node: Corner = { x, z, exits: [], cover: false }
    corners.set(ix * 65536 + iz, node)
    return node
  }

  function lane(a: XZ, b: XZ, offset: number, park: boolean, minSide: number, maxSide: number) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (!(length >= 3)) return
    const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length
    const x = a[0] - dz * offset, z = a[1] + dx * offset
    const ex = x + dx * length, ez = z + dz * length
    // Tile geometry can extend beyond the district's square ground mesh.
    const bound = city.map.radius - 1.5
    let first = 0, last = length
    for (const [origin, axis] of [[x, dx], [z, dz]]) {
      if (Math.abs(axis) < 1e-7) {
        if (Math.abs(origin) > bound) return
        continue
      }
      const u = (-bound - origin) / axis, v = (bound - origin) / axis
      first = Math.max(first, Math.min(u, v))
      last = Math.min(last, Math.max(u, v))
    }
    if (last - first < 3) return
    const nearby = index.search({ minX: Math.min(x, ex), minY: Math.min(z, ez),
      maxX: Math.max(x, ex), maxY: Math.max(z, ez) })
    const cuts: XZ[] = []
    for (const wall of nearby) cut(cuts, wall, x, z, dx, dz)
    // Edge cuts partition the line. One interior sample per remaining span
    // distinguishes land from water and building interior from open pavement.
    function span(start: number, end: number) {
      if (end - start < 3) return
      const mid = (start + end) * .5, mx = x + dx * mid, mz = z + dz * mid
      if (city.waterAt(mx, mz) || city.at(mx, mz, 1)) return
      const from = corner(x + dx * start, z + dz * start)
      const to = corner(x + dx * end, z + dz * end)
      if (from === to || from.exits.some(w => w.a === to || w.b === to)) return
      const vx = to.x - from.x, vz = to.z - from.z, len = Math.hypot(vx, vz)
      const w: Walk = { a: from, b: to, dx: vx / len, dz: vz / len, length: len, park, y: .16, minSide, maxSide }
      if (offset) {
        const side = Math.sign(offset) * 3.5
        for (const n of [from, to]) {
          if (!n.cover) n.cover = !!city.at(n.x - dz * side, n.z + dx * side, 1.6)
        }
      }
      walks.push(w)
      from.exits.push(w)
      to.exits.push(w)
    }
    let start = first
    for (const [lo, hi] of cuts.sort((p, q) => p[0] - q[0])) {
      if (hi < start) continue
      span(start, Math.min(lo, last))
      start = hi
      if (start >= last) return
    }
    span(start, last)
  }

  for (const { a, b, road } of sources) {
    if (footpath(road)) lane(a, b, 0, false, .21 - road.width / 2, road.width / 2 - .21)
    else {
      // Keep behind the furnishing strip (tree trunks, lamps, bins).
      const margin = sidewalk(road), line = road.parkway?2.58:Math.min(2.36, margin - .47)
      const offset = road.width * .5 + line, lip = road.parkway ? 1.96 : .23
      lane(a, b, offset, false, lip - line, margin - line - .1)
      lane(a, b, -offset, false, line - margin + .1, line - lip)
    }
  }
  for (let i = 0; i < city.map.areas.length; i++) {
    const a = city.map.areas[i]
    if (a.kind === 'park' || a.kind === 'plaza') parkRoutes(a, i, (p, q) => lane(p, q, 0, true, -1.2, 1.2))
  }
  if(decks&&hasBahar(city)){
    // The stone apron around the fountain has no vehicle lanes. Clip the
    // promenade against shorelines and lots just like ordinary sidewalks.
    const start=walks.length
    const shore=(path:XZ[])=>{
      for(let j=1;j<path.length;j++)lane(path[j-1],path[j],0,false,-.56,.56)
    }
    shore([[52,41],[66,45],[85,41],[109,13],[129,14],[156,32],[187,43],[213,65],[232,107],[236,127],[252,146],[273,151],[293,153],[312,149],[348,172],[379,190]])
    shore([[65,51],[93,46],[107,26],[131,27],[150,41],[181,49],[211,72],[227,106]])
    shore([[173,37],[188,39],[205,51],[220,68],[235,104]])
    shore([[316,155],[334,171],[359,179],[379,197]])
    for(let j=start;j<walks.length;j++){
      walks[j].footfall=5.9
      walks[j].y=.018
    }
    // Separate lanes through the timber arcade keep everyone clear of the
    // gateposts. Height and continued availability come from the live spans.
    for(const offset of [-1.77,0,1.77]){
      const a=corner(...at(baharAxis,.36,offset)),b=corner(...at(baharAxis,68.09,offset))
      const w:Walk={a,b,dx:baharAxis.dx,dz:baharAxis.dz,length:67.73,park:false,y:0,
        minSide:-.557,maxSide:.557,footfall:7.83,deck:true}
      a.exits.push(w);b.exits.push(w);walks.push(w)
    }
  }
  if(decks&&hasSkyway(city)){
    const path=skywayPath.map(([x,z])=>corner(x,z))
    for(let j=1;j<path.length;j++){
      const a=path[j-1],b=path[j],length=Math.hypot(a.x-b.x,a.z-b.z)
      const w:Walk={a,b,length,dx:(b.x-a.x)/length,dz:(b.z-a.z)/length,park:false,
        minSide:-.45,maxSide:.45,y:22,deck:true,footfall:10.7}
      a.exits.push(w);b.exits.push(w);walks.push(w)
    }
  }
  return walks
}
