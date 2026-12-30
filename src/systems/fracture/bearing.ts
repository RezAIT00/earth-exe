import { Matrix4, Ray, Vector3 } from 'three'
import { rayPrism } from '../../core/city'
import type { Section, XZ } from '../../core/types'

const ray = new Ray()
const v = new Vector3()
const loads = new Float64Array(25)
const points = new Float64Array(75)
const cell = 22
const key = (x: number, z: number) => x * 65536 + z

// The bearing surface is the actual transformed section. A height map of
// bounding boxes would support floors over empty bays and between piles.
export class Bearing {
  readonly inverse = new Matrix4()
  minX = Infinity
  minZ = Infinity
  minY = Infinity
  maxX = -Infinity
  maxZ = -Infinity
  maxY = -Infinity
  readonly cx: number
  readonly cz: number
  readonly area: number
  level = 1
  root?: Bearing
  valid = true

  constructor(readonly section: Section, readonly plan: XZ[], m: Matrix4) {
    this.inverse.copy(m).invert()
    // The mass centre of a setback can lie far from the bounding box
    // centre (and in a courtyard). Compute it before projecting the prism.
    let area = 0, x = 0, z = 0
    for (let j = plan.length - 1, k = 0; k < plan.length; j = k++) {
      const a = plan[k], b = plan[j]
      const wedge = a[0] * b[1] - a[1] * b[0]
      area += wedge
      x += (a[0] + b[0]) * wedge
      z += (a[1] + b[1]) * wedge
      for (let i = 0; i < 2; i++) {
        v.set(a[0], i ? section.y0 : section.y1, a[1]).applyMatrix4(m)
        this.minX = Math.min(this.minX, v.x)
        this.maxX = Math.max(this.maxX, v.x)
        this.minZ = Math.min(this.minZ, v.z)
        this.maxZ = Math.max(this.maxZ, v.z)
        this.minY = Math.min(this.minY, v.y)
        this.maxY = Math.max(this.maxY, v.y)
      }
    }
    const e = m.elements
    this.area = Math.abs(area * (e[0] * e[10] - e[2] * e[8])) * .5
    if (Math.abs(area) > 1e-6) {
      v.set(x / (3 * area), (section.y0 + section.y1) / 2, z / (3 * area)).applyMatrix4(m)
      this.cx = v.x
      this.cz = v.z
    } else {
      this.cx = (this.minX + this.maxX) / 2
      this.cz = (this.minZ + this.maxZ) / 2
    }
  }

  lift(m: Matrix4, dy: number) {
    m.elements[13] += dy
    this.minY += dy
    this.maxY += dy
    this.inverse.copy(m).invert()
  }

  // Racking about the mass centre leaves the footprint, projected area
  // and determinant unchanged. Recompute the extrema on the tilted slab.
  incline(m: Matrix4, x: number, z: number) {
    const e = m.elements
    for (let i = 0; i < 16; i += 4) e[i + 1] += x * e[i] + z * e[i + 2]
    e[13] -= x * this.cx + z * this.cz
    let lo = Infinity, hi = -Infinity
    for (const a of this.plan) {
      const y = e[1] * a[0] + e[9] * a[1] + e[13]
      lo = Math.min(lo, y)
      hi = Math.max(hi, y)
    }
    this.minY = lo + e[5] * (e[5] < 0 ? this.section.y1 : this.section.y0)
    this.maxY = hi + e[5] * (e[5] < 0 ? this.section.y0 : this.section.y1)
    this.inverse.copy(m).invert()
  }

  surface(x: number, z: number, up = false) {
    if (x < this.minX || x > this.maxX || z < this.minZ || z > this.maxZ) return
    const y = up ? this.minY - 1 : this.maxY + 1
    const e = this.inverse.elements
    ray.origin.set(x, y, z).applyMatrix4(this.inverse)
    // Preserve world metres on the ray even with nonuniform crush and shear.
    ray.direction.set(e[4], e[5], e[6]).multiplyScalar(up ? 1 : -1)
    const depth = this.maxY - this.minY + 2
    const t = rayPrism(ray, this.plan, this.section.y0, this.section.y1, depth)
    if (t < depth) return up ? y + t : y - t
  }
}

// Find a patch carrying weight, using opposed vertical rays on the actual two
// faces. A single corner touching the other section is an unstable overhang.
export function seat(upper: Bearing, lower: Bearing, support: Vector3, rigid = false) {
  const x0 = Math.max(upper.minX, lower.minX), z0 = Math.max(upper.minZ, lower.minZ)
  const w = Math.min(upper.maxX, lower.maxX) - x0
  const d = Math.min(upper.maxZ, lower.maxZ) - z0
  const spanX = upper.maxX - upper.minX, spanZ = upper.maxZ - upper.minZ
  const supportRatio = rigid ? .35 : .34 + .072 * lower.level
  if (w < supportRatio * spanX || d < supportRatio * spanZ) return
  // Local overlaps alone allow a staircase of floors to walk out beyond
  // the original bearing. Limit the overturning moment at the bottom too.
  const base = lower.root
  if (base) {
    const dx = (upper.cx - base.cx) / (base.maxX - base.minX)
    const dz = (upper.cz - base.cz) / (base.maxZ - base.minZ)
    if ((dx * dx + dz * dz) * (lower.level - 1) > .125) return
  }
  // A corner or thin diagonal strip can have a very large bounding box.
  // Bound the support polygon in four directions around the centre of mass.
  let left = 0, right = 0, front = 0, back = 0, ne = 0, sw = 0, nw = 0, se = 0
  let contacts = 0
  // Bound the expense on highly detailed survey outlines.
  const n = upper.plan.length + lower.plan.length > 90 ? 3 : 5
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + w * (0.08 + 0.84 * i / (n - 1))
      const z = z0 + d * (0.08 + 0.84 * j / (n - 1))
      const y = lower.surface(x, z)
      if (y === undefined) continue
      const underneath = upper.surface(x, z, true)
      if (underneath === undefined) continue
      const dx = (x - upper.cx) / spanX, dz = (z - upper.cz) / spanZ
      left = Math.max(left, -dx)
      right = Math.max(right, dx)
      front = Math.max(front, dz)
      back = Math.max(back, -dz)
      ne = Math.max(ne, dx + dz)
      sw = Math.max(sw, -dx - dz)
      nw = Math.max(nw, dz - dx)
      se = Math.max(se, dx - dz)
      let pos = contacts++
      const lift = y - underneath
      while (pos > 0 && loads[pos - 1] > lift) {
        loads[pos] = loads[pos - 1]
        points[3 * pos] = points[3 * pos - 3]
        points[3 * pos + 1] = points[3 * pos - 2]
        points[3 * pos + 2] = points[3 * pos - 1]
        pos--
      }
      loads[pos] = lift
      points[3 * pos] = x
      points[3 * pos + 1] = y
      points[3 * pos + 2] = z
    }
  }
  if (contacts < n) return
  const margin = rigid ? .025 : .025 + .035 * lower.level
  const footprint = Math.max(upper.area, spanX * spanZ * .29)
  if (Math.min(left, right, front, back, ne, sw, nw, se) < margin ||
      w * d * contacts / (n * n) < footprint * (rigid ? .29 : .31 + .075 * lower.level)) return
  // Broken edges and exposed beams crush into one another until a patch of
  // the slab carries load. Balancing on the tallest corner leaves a wedge of
  // empty space. Higher layers require more embedment to arrest a fall.
  const pos = rigid ? contacts - 1 : Math.floor((contacts - 1) * (0.61 - lower.level * 0.095))
  support.fromArray(points, 3 * pos)
  return loads[pos]
}

// Only impacted slabs enter this index. They reserve their compacted volume
// while crushing, so fast successive impacts do not all pass through to grade.
export class RubbleBed {
  private readonly bins = new Map<number, Bearing[]>()
  private ceiling = -Infinity

  add(body: Bearing) {
    this.ceiling = Math.max(this.ceiling, body.maxY)
    // Extremely broad survey polygons and thin fragments cannot form towers.
    const x0 = Math.floor(body.minX / cell), x1 = Math.floor(body.maxX / cell)
    const z0 = Math.floor(body.minZ / cell), z1 = Math.floor(body.maxZ / cell)
    if (body.level >= 4 || (x1 - x0 + 1) * (z1 - z0 + 1) > 64 || body.maxY - body.minY < 0.55) return
    for (let i = x0; i <= x1; i++) {
      for (let j = z0; j <= z1; j++) {
        const id = key(i, j)
        let bin = this.bins.get(id)
        if (!bin) this.bins.set(id, bin = [])
        if (bin.length >= 20) bin.shift()
        bin.push(body)
      }
    }
  }

  catch(x: number, z: number, last: number, bottom: number) {
    if (bottom > this.ceiling || bottom > last) return
    const bin = this.bins.get(key(Math.floor(x / cell), Math.floor(z / cell)))
    if (!bin) return
    let candidate: Bearing | undefined, height = -Infinity
    for (const pad of bin) {
      if (!pad.valid || pad.maxY < bottom || pad.minY > last + 0.45 || pad.maxY <= height) continue
      const y = pad.surface(x, z)
      if (y !== undefined && bottom <= y && last >= y - 0.45 && y > height) {
        height = y
        candidate = pad
      }
    }
    return candidate
  }

  clear() {
    this.bins.clear()
    this.ceiling = -Infinity
  }
}
