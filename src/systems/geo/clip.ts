import type { XZ } from '../../core/types'

export type Box = [number, number, number, number]
export const round = (n: number) => Math.round(n * 10) / 10
export const same = (a: XZ, b: XZ) => a[0] === b[0] && a[1] === b[1]
export const outside = (point: XZ, box: Box) =>
  point[0] < box[0] || point[1] < box[1] || point[0] > box[2] || point[1] > box[3]

function signedArea(points: XZ[]) {
  let sum = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    sum += points[j][0]*points[i][1] - points[i][0]*points[j][1]
  }
  return sum / 2
}

export const area = (points: XZ[]) => Math.abs(signedArea(points))

export function compact(points: XZ[]): XZ[] {
  const out: XZ[] = []
  for (const [x, z] of points) {
    const p: XZ = [round(x), round(z)]
    if (!out.length || !same(p, out[out.length - 1])) out.push(p)
  }
  if (out.length && same(out[0], out[out.length - 1])) out.pop()
  return out
}

// A vector tile contains a buffer beyond its nominal edges. Clip to a common
// boundary before rounding so roads and cover agree on the same seam.
export function clipRing(points: XZ[], bounds: Box) {
  for (let i = 0; i < 4 && points.length; i++) {
    const axis = i % 2
    const edge = bounds[i]
    const out: XZ[] = []
    let a = points[points.length - 1]
    let wasInside = i < 2 ? a[axis] >= edge : a[axis] <= edge
    for (const b of points) {
      const inside = i < 2 ? b[axis] >= edge : b[axis] <= edge
      if (inside !== wasInside) {
        const t = (edge - a[axis]) / (b[axis] - a[axis])
        out.push(axis === 0 ? [edge, a[1]+t*(b[1]-a[1])] : [a[0]+t*(b[0]-a[0]), edge])
      }
      if (inside) out.push(b)
      a = b
      wasInside = inside
    }
    points = out
  }
  return compact(points)
}

export function clipPath(path: XZ[], box: Box): XZ[][] {
  const out: XZ[][] = []
  let chain: XZ[] = []
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]
    let lo = 0, hi = 1
    for (let j = 0; j < 2; j++) {
      const v = b[j] - a[j]
      if (!v) {
        if (a[j] < box[j] || a[j] > box[j+2]) hi = -1
        continue
      }
      const t1 = (box[j]-a[j])/v, t2 = (box[j+2]-a[j])/v
      lo = Math.max(lo, Math.min(t1, t2))
      hi = Math.min(hi, Math.max(t1, t2))
    }
    if (lo >= hi) continue
    const point = (t: number): XZ => [round(a[0]+(b[0]-a[0])*t), round(a[1]+(b[1]-a[1])*t)]
    const p = point(lo), q = point(hi)
    if (same(p, q)) continue
    if (!chain.length || !same(chain[chain.length - 1], p)) {
      chain = [p]
      out.push(chain)
    }
    chain.push(q)
  }
  return out
}

// Match the two opposing, straight cut edges of a footprint across tiles.
// Keep one polygon when the same buffered feature appears several times.
export function stitch(a: XZ[], b: XZ[], tolerance: number): XZ[] | undefined {
  const near = (p: XZ, q: XZ) => Math.abs(p[0]-q[0])+Math.abs(p[1]-q[1]) <= tolerance
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = a[(i+1) % a.length]
    if (p[0] !== q[0] && p[1] !== q[1]) continue
    for (let j = 0; j < b.length; j++) {
      if (!near(b[j], q) || !near(b[(j+1)%b.length], p)) continue
      const other = [...b.slice(j+1), ...b.slice(0, j+1)]
      return compact([...a.slice(i+1), ...a.slice(0, i+1), ...other.slice(1,-1)])
    }
  }
}

export function contains(p: XZ[], x: number, z: number) {
  let inside = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j]
    if ((a[1] > z) !== (b[1] > z) && x < a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1])) inside = !inside
  }
  return inside
}

/**
 * Clipping a concave outline to a tile can separate two lobes. A hole
 * meeting the clip edge becomes an inlet. Take parity along each straight
 * side of the rectangle to remove doubled-back edges, then trace the loops.
 */
export function clipPolygon(rings: XZ[][], bounds: Box): XZ[][][] {
  if (!rings[0].some(p => outside(p, bounds))) return [rings.map(compact)]
  const limits = bounds.map(round)
  const sides: XZ[][] = [[], [], [], []]
  const edges = new Map<string, XZ[]>()
  function add(a: XZ, b: XZ) {
    const key = a.join()
    const next = edges.get(key) ?? []
    next.push(b)
    edges.set(key, next)
  }
  for (let r = 0; r < rings.length; r++) {
    const ring = clipRing(rings[r], bounds)
    if (ring.length < 3) continue
    if ((signedArea(ring)>0) !== (r === 0)) ring.reverse()
    for (let j = ring.length-1, i = 0; i < ring.length; j=i++) {
      const a = ring[j], b = ring[i]
      const side = limits.findIndex((v,k) => a[k%2] === v && b[k%2] === v)
      if (side < 0) add(a,b)
      else sides[side].push(a,b)
    }
  }
  for (let i = 0; i < 4; i++) {
    const side = sides[i], axis = 1-i%2
    side.sort((a,b) => (a[axis]-b[axis]) * (i === 1 || i === 2 ? 1 : -1))
    for (let j = 1; j < side.length; j+=2) {
      if (!same(side[j-1], side[j])) add(side[j-1],side[j])
    }
  }
  const shells: XZ[][][] = [], holes: XZ[][] = []
  for (const [first, dest] of edges) {
    while (dest.length) {
      let links: XZ[] | undefined = dest
      const loop: XZ[] = []
      while (links?.length) {
        const point: XZ = links.pop()!
        loop.push(point)
        if (point.join() === first) break
        links = edges.get(point.join())
      }
      if (loop.length < 3 || loop[loop.length-1].join() !== first) continue
      if (signedArea(loop) > 0) shells.push([loop])
      else holes.push(loop)
    }
  }
  for (const hole of holes) {
    const shell = shells.find(([p]) => contains(p, hole[0][0], hole[0][1]))
    shell?.push(hole)
  }
  return shells
}

// Quantized tiles sometimes double back at narrow features (steps, small
// courtyards) or touch a clip edge twice at the same point. Retain the main
// loop when a sub-metre pinch leaves the ring self-intersecting.
export function simpleRing(input: XZ[]): XZ[] {
  let ring = input
  for (let retry = 0; retry < 12; retry++) {
    const n = ring.length
    let fixed = false
    for (let i = 0; !fixed && i < n-2; i++) {
      const a = ring[i], b = ring[i+1]
      const dx = b[0]-a[0], dz = b[1]-a[1]
      for (let j = i+2; j < n; j++) {
        if (i === 0 && j === n-1) break
        const c = ring[j], d = ring[(j+1)%n]
        if (Math.min(a[0],b[0]) > Math.max(c[0],d[0]) || Math.max(a[0],b[0]) < Math.min(c[0],d[0]) ||
            Math.min(a[1],b[1]) > Math.max(c[1],d[1]) || Math.max(a[1],b[1]) < Math.min(c[1],d[1])) continue
        const ex = d[0]-c[0], ez = d[1]-c[1]
        const denom = dx*ez-dz*ex
        if (Math.abs(denom) < 1e-8) continue
        const t = ((c[0]-a[0])*ez - (c[1]-a[1])*ex) / denom
        const u = ((c[0]-a[0])*dz - (c[1]-a[1])*dx) / denom
        if (t < -1e-8 || t > 1+1e-8 || u < -1e-8 || u > 1+1e-8) continue
        const p: XZ = [round(a[0]+t*dx),round(a[1]+t*dz)]
        const first = compact([...ring.slice(0,i+1), p, ...ring.slice(j+1)])
        const second = compact([p, ...ring.slice(i+1,j+1)])
        ring = area(first)>area(second) ? first : second
        fixed = true
        break
      }
    }
    if (!fixed) break
  }
  return ring
}
