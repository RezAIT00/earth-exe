import type { Area, XZ } from '../../core/types'
import type { Run } from './roads'

export type Surface = {
  kind: Area['kind'] | 'land' | 'asphalt' | 'walk'
  y: number
  run?: Run
  bridge?: boolean
}

export type Layer = Surface & {
  outline: XZ[]
  holes?: XZ[][]
  priority: number
}

export interface Output {
  // Clockwise on XZ, normal up. Either vertical side of a trapezoid can collapse to a point.
  top(surface: Surface, overWater: boolean, a: XZ, b: XZ, c: XZ, d: XZ): void
  // A directed edge. Positive cross product on XZ is the plus side. Null means open water.
  edge(a: XZ, b: XZ, minus: Surface | null, plus: Surface | null, wetMinus: boolean, wetPlus: boolean): void
}

// A slight shear lets the same crossing rule handle north/south edges and shore walls.
const SHEAR = 0.00073268723
const EPS = 1e-9
const OUTSIDE = 0, WATER = -1, LAND = 1

class Edge {
  z = 0
  slope: number
  minZ: number
  maxZ: number
  // Keep emitting a single trapezoid until this boundary or its opposite changes.
  upper?: Edge
  start = 0
  owner = 0
  wallStart = 0
  minus = 0
  plus = 0

  constructor(public id: number, public x0: number, public z0: number, public x1: number, public z1: number) {
    this.slope = (z1 - z0) / (x1 - x0)
    this.minZ = Math.min(z0, z1)
    this.maxZ = Math.max(z0, z1)
  }

  at(x: number) {
    if (x <= this.x0 + EPS) return this.z0
    if (x >= this.x1 - EPS) return this.z1
    return this.z0 + (x - this.x0) * this.slope
  }

  point(x: number, radius: number): XZ {
    const z = this.at(x)
    return [Math.max(-radius, Math.min(radius, x - SHEAR * z)), Math.max(-radius, Math.min(radius, z))]
  }
}

function edgesOf(ring: XZ[], id: number, edges: Edge[]) {
  if (ring.length < 3) return
  let [a, b] = ring[ring.length - 1]
  for (const [c, d] of ring) {
    const x = a + b * SHEAR, y = c + d * SHEAR
    if (x + EPS < y) edges.push(new Edge(id, x, b, y, d))
    if (y + EPS < x) edges.push(new Edge(id, y, d, x, b))
    a = c
    b = d
  }
}

function events(edges: Edge[], end: number) {
  const cuts: number[] = []
  edges.sort((a, b) => a.x0 - b.x0)
  const pending: Edge[] = []
  for (const e of edges) {
    if (e.x1 < -end || e.x0 > end) continue
    if (e.x0 > -end) cuts.push(e.x0)
    if (e.x1 < end) cuts.push(e.x1)
    // Both endpoints and interior crossings can reorder the active edges.
    let n = 0
    for (let i = 0; i < pending.length; i++) {
      const f = pending[i]
      if (f.x1 <= e.x0) continue
      pending[n++] = f
      if (e.maxZ <= f.minZ || e.minZ >= f.maxZ || e.slope === f.slope) continue
      const t = (f.z0 + (e.x0 - f.x0) * f.slope - e.z0) / (e.slope - f.slope)
      const x = e.x0 + t
      if (t > EPS && x < Math.min(e.x1, f.x1) - EPS && x > -end && x < end) cuts.push(x)
    }
    pending.length = n
    pending.push(e)
  }
  cuts.push(-end, end)
  return cuts.sort((a, b) => a - b)
}

/**
 * Boolean union, subtraction and triangulation share one plane sweep. This also handles
 * overlapping water polygons, islands, ribbons crossing at arbitrary angles and map clipping.
 * Each input polygon has independent even/odd fill. The highest visible layer owns a pixel
 * exactly once. Keeping the water bit under a bridge preserves abutments and deck undersides.
 */
export function sweep(radius: number, areas: Layer[], out: Output) {
  // Bands bound the active list, especially on dense orthogonal street networks.
  const count = Math.max(1, Math.min(48, Math.ceil(radius / 94)))
  const bins = Array.from({length: count}, () => [] as Layer[])
  // Keep internal borders away from round map coordinates (especially z = 0), so an
  // axis-aligned quay cannot coincide with a band border and lose its side wall.
  const step = (radius * 2 + .0378091) / count
  const band = (z: number) => Math.floor((z + radius) / step)
  for (const layer of areas.slice().sort((a, b) => a.priority - b.priority)) {
    let min = Infinity, max = -Infinity
    for (const p of layer.outline) {
      min = Math.min(min, p[1])
      max = Math.max(max, p[1])
    }
    const first = Math.max(0, band(min)), last = Math.min(count - 1, band(max))
    for (let i = first; i <= last; i++) {
      const lo = -radius + i * step, hi = Math.min(radius, -radius + (i + 1) * step)
      if (min >= lo && max <= hi) bins[i].push(layer)
      else {
        const clip = (ring: XZ[]) => halfPlane(halfPlane(ring, lo, true), hi, false)
        const outline = clip(layer.outline)
        if (outline.length > 2) bins[i].push({ ...layer, outline, holes: layer.holes?.map(clip) })
      }
    }
  }
  for (let i = 0; i < count; i++) sweepBand(radius, -radius + i * step, Math.min(radius, -radius + (i + 1) * step), bins[i], out)
}

function halfPlane(ring: XZ[], z: number, greater: boolean) {
  const result: XZ[] = []
  let a = ring[ring.length - 1]
  for (const b of ring) {
    if ((a[1] >= z) !== (b[1] >= z)) {
      result.push([a[0] + (b[0] - a[0]) * ((z - a[1]) / (b[1] - a[1])), z])
    }
    if ((b[1] >= z) === greater) result.push(b)
    a = b
  }
  return result
}

function sweepBand(radius: number, lo: number, hi: number, areas: Layer[], out: Output) {
  const r = radius
  const base: Layer = { kind: 'land', y: 0, priority: 0, outline: [[-r, lo], [r, lo], [r, hi], [-r, hi]] }
  const layers = [base, base, ...areas]
  const water = new Uint8Array(layers.length)
  const edges: Edge[] = []
  for (let i = 1; i < layers.length; i++) {
    const layer = layers[i]
    water[i] = +(layer.kind === 'water')
    edgesOf(layer.outline, i, edges)
    if (layer.holes) for (const hole of layer.holes) edgesOf(hole, i, edges)
  }
  const cuts = events(edges, radius * (1 + SHEAR))
  const active: Edge[] = []
  const stack: number[] = []
  const inside = new Uint8Array(layers.length)

  function close(e: Edge, x: number) {
    if (!e.upper) return
    if (x > e.start + EPS) {
      out.top(layers[Math.abs(e.owner)], e.owner < 0, e.point(e.start, r), e.upper.point(e.start, r),
        e.upper.point(x, r), e.point(x, r))
    }
    e.upper = undefined
  }

  function boundary(e: Edge, x: number, minus: number, plus: number) {
    if (e.minus === minus && e.plus === plus) return
    if (e.minus && e.plus && x > e.wallStart + EPS) {
      const a = e.minus === WATER ? null : layers[Math.abs(e.minus)]
      const b = e.plus === WATER ? null : layers[Math.abs(e.plus)]
      if (a?.y !== b?.y || (e.minus < 0) !== (e.plus < 0)) {
        out.edge(e.point(e.wallStart, r), e.point(x, r), a, b, e.minus < 0, e.plus < 0)
      }
    }
    e.wallStart = x
    e.minus = minus
    e.plus = plus
    if (!plus || plus === WATER) close(e, x)
  }

  let cursor = 0, x = cuts[0]
  for (let c = 1; c < cuts.length; c++) {
    const next = cuts[c]
    if (next - x <= EPS) continue
    const mid = (x + next) * 0.5
    let n = 0
    for (let i = 0; i < active.length; i++) {
      const e = active[i]
      if (e.x1 <= x + EPS) boundary(e, x, OUTSIDE, OUTSIDE)
      else active[n++] = e
    }
    active.length = n
    while (cursor < edges.length && edges[cursor].x0 <= x + EPS) {
      const e = edges[cursor++]
      if (e.x1 > x + EPS) active.push(e)
    }
    // Nearly sorted. Insertion sort only moves edges at a crossing or new vertex.
    for (let i = 0; i < active.length; i++) {
      const e = active[i]
      e.z = e.at(mid)
      let j = i
      while (j > 0 && active[j - 1].z > e.z) {
        active[j] = active[j - 1]
        j--
      }
      active[j] = e
    }
    let below = OUTSIDE, lakes = 0
    let lower: Edge | undefined
    for (let i = 0; i < active.length;) {
      const first = active[i]
      // Coincident boundaries (e.g. adjacent OSM tiles) toggle as one.
      do {
        const e = active[i++]
        if (e !== first) boundary(e, x, OUTSIDE, OUTSIDE)
        const id = e.id
        inside[id] ^= 1
        if (water[id]) lakes += inside[id] ? 1 : -1
        else if (inside[id]) {
          let j = stack.length
          while (j > 0 && stack[j - 1] > id) {
            stack[j] = stack[j - 1]
            j--
          }
          stack[j] = id
        } else {
          let j = stack.length - 1
          while (j > 0 && stack[j] !== id) j--
          for (; j < stack.length - 1; j++) stack[j] = stack[j + 1]
          stack.pop()
        }
      } while (i < active.length && active[i].z - first.z < EPS)
      let above = OUTSIDE
      if (inside[LAND]) {
        above = stack[stack.length - 1]
        if (lakes) {
          above = WATER
          for (let j = stack.length - 1; j > 0; j--) {
            if (layers[stack[j]].bridge) {
              above = -stack[j]
              break
            }
          }
        }
      }
      if (below === above) {
        boundary(first, x, OUTSIDE, OUTSIDE)
        continue
      }
      if (lower && below !== WATER && below !== OUTSIDE && (lower.upper !== first || lower.owner !== below)) {
        close(lower, x)
        lower.owner = below
        lower.start = x
        lower.upper = first
      }
      boundary(first, x, below, above)
      lower = first
      below = above
    }
    x = next
  }
  for (const e of active) boundary(e, x, OUTSIDE, OUTSIDE)
}
