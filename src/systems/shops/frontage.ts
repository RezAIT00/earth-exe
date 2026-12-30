import { clamp, rng } from '../../core/math'
import type { Building, City, XZ } from '../../core/types'
import { panelFor } from '../facades/geometry'
import { bayCount } from '../facades/layout'

/** Local +X is right when looking in from the road. +Z points out of the wall. */
export interface Bay {
  building: Building
  x: number
  z: number
  nx: number
  nz: number
  width: number
  portal?: number
  depth: number
  seed: number
  sign: number
  distance: number
  coverage: number
  trim: number
  selected: number
  close: boolean
}

interface Segment {
  x: number
  z: number
  dx: number
  dz: number
  lengthSq: number
  half: number
  street: boolean
}

const cell = 48
const key = (x: number, z: number) => x * 65536 + z
const block = (n: number) => Math.floor(n / cell)
const maxSetback = 19
const roomIndex = (sign: number) => Math.floor(sign / 6) + (sign % 6 >= 3 ? 8 : 0)

function pointToSegment(x: number, z: number, s: Segment) {
  const t = clamp((x * s.dx + z * s.dz) / s.lengthSq, 0, 1)
  return (x - t * s.dx) ** 2 + (z - t * s.dz) ** 2
}

function outside(x: number, h: number) {
  return Math.max(0, Math.abs(x) - h)
}

// Exact distance from the wall interval [-h,h] to a road centreline, in wall space.
function clearance(x: number, z: number, nx: number, nz: number, h: number, s: Segment) {
  const dx = s.x - x, dz = s.z - z
  const u = dx * nz - dz * nx, v = dx * nx + dz * nz
  const endU = u + s.dx * nz - s.dz * nx, endV = v + s.dx * nx + s.dz * nz
  if (v * endV < 0 && Math.abs(u + (endU - u) * v / (v - endV)) <= h) return -s.half
  return Math.sqrt(Math.min(
    pointToSegment(-dx - h * nz, -dz + h * nx, s),
    pointToSegment(-dx + h * nz, -dz - h * nx, s),
    outside(u, h) ** 2 + v * v,
    outside(endU, h) ** 2 + endV * endV
  )) - s.half
}

function orderedRing(points: XZ[]) {
  let area = 0
  for (let i = 0; i < points.length; ++i) {
    const a = points[i], b = points[(i + 1) % points.length]
    area += a[0] * b[1] - b[0] * a[1]
  }
  if (Math.abs(area) < 15) return []
  const ring = area > 0 ? points.slice().reverse() : points.slice()
  // Some tile cuts introduce duplicate ends and many collinear vertices.
  for (let i = ring.length - 1; i >= 0 && ring.length >= 3; --i) {
    const a = ring[(i + ring.length - 1) % ring.length]
    const b = ring[i], c = ring[(i + 1) % ring.length]
    const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]
    if (ux * vx + uz * vz >= 0 && Math.abs(ux * vz - uz * vx) < .002) ring.splice(i, 1)
  }
  return ring
}

export function standing(b: Building) {
  const base = b.sections[0]
  return !b.landmark && !b.collapsed && base?.phase === 'intact' && base.integrity >= (b.style === 0 ? .91 : .84)
}

export class Frontages {
  private segments = new Map<number, Segment[]>()
  private cache = new Map<Building, Bay[]>()
  private signs = new Map<number, Bay[]>()

  constructor(private city: City) {
    for (const road of city.map.roads) {
      if (road.bridge || !(road.width > 0)) continue
      this.index(road.path, road.width * .5, !/motorway|trunk|rail|tunnel|freeway|steps/.test(road.kind))
    }
    // A sliver of water can pass entirely between the access probes. Treat
    // shorelines, including island boundaries, as zero-width obstacles.
    for (const area of city.map.areas) {
      if (area.kind !== 'water') continue
      this.index(area.outline, 0, false)
      if (area.holes) for (const ring of area.holes) this.index(ring, 0, false)
    }
  }

  private index(path: XZ[], half: number, street: boolean) {
    const margin = half === 0 ? 11 : half + maxSetback + 9
    for (let j = half === 0 ? 0 : 1; j < path.length; ++j) {
      const [ax, az] = path[(j + path.length - 1) % path.length], [bx, bz] = path[j]
      const count = Math.ceil(Math.hypot(bx - ax, bz - az) / cell)
      if (!count) continue
      const dx = (bx - ax) / count, dz = (bz - az) / count
      const lengthSq = dx * dx + dz * dz
      for (let i = 0; i < count; ++i) {
        const x = ax + i * dx, z = az + i * dz
        const seg = { x, z, dx, dz, lengthSq, half, street }
        const right = block(Math.max(x, x + dx) + margin)
        const bottom = block(Math.max(z, z + dz) + margin)
        for (let u = block(Math.min(x, x + dx) - margin); u <= right; ++u) {
          for (let v = block(Math.min(z, z + dz) - margin); v <= bottom; ++v) {
            const id = key(u, v)
            const list = this.segments.get(id)
            if (list) list.push(seg)
            else this.segments.set(id, [seg])
          }
        }
      }
    }
  }

  private setback(x: number, z: number, nx: number, nz: number, width: number) {
    const roads = this.segments.get(key(block(x), block(z)))
    if (!roads) return 0
    let depth = 1.62, access = Infinity
    for (const road of roads) {
      const dx = x - road.x, dz = z - road.z
      const t = clamp((dx * road.dx + dz * road.dz) / road.lengthSq, 0, 1)
      const vx = t * road.dx - dx, vz = t * road.dz - dz
      const dist = Math.sqrt(vx * vx + vz * vz)
      if (dist > road.half + maxSetback) continue
      if (dist < road.half + width * .5 + depth + .24) {
        depth = Math.min(depth, clearance(x, z, nx, nz, width * .5, road) - .24)
        if (depth < .58) return 0
      }
      if (!road.street || vx * nx + vz * nz < .8 * dist) continue
      const skew = Math.abs(road.dx * nx + road.dz * nz)
      if (skew * skew > .39 * road.lengthSq) continue
      access = Math.min(access, dist - road.half)
    }
    // No shoreline can pass through the footprint after the clearance test,
    // so one point also rejects a rectangle completely contained in water.
    if (!Number.isFinite(access) || this.city.waterAt(x + nx * .25, z + nz * .25)) return 0
    // Both ends of a canopy must fit. Sample the lot line too, for party walls,
    // courtyard wings and shoreline polygons for which a road is visible across water.
    for (let i = -2; i <= 2; ++i) {
      const px = x + i * width * .25 * nz, pz = z - i * width * .25 * nx
      for (let d = .25; d < depth + .5; d += .5) {
        const a = px + nx * Math.min(d, depth), b = pz + nz * Math.min(d, depth)
        if (this.city.at(a, b, 1.5)) return 0
      }
    }
    for (let d = depth + .8; d < access; d += 2.5) {
      if (this.city.at(x + nx * d, z + nz * d, 1.5) || this.city.waterAt(x + nx * d, z + nz * d)) return 0
    }
    return depth
  }

  private assignSign(bay: Bay, lobby: boolean) {
    const u = block(bay.x), v = block(bay.z)
    const occupied = new Set<number>()
    let nearbyTrades = 0, nearbyRooms = 0
    for (let i = u - 1; i <= u + 1; ++i) {
      for (let j = v - 1; j <= v + 1; ++j) {
        const neighbors = this.signs.get(key(i, j))
        if (!neighbors) continue
        for (const other of neighbors) {
          const dx = other.x - bay.x, dz = other.z - bay.z
          const d = dx * dx + dz * dz
          // A building part and its parent footprint can share the same
          // street edge. Both pass the exterior access probes on that edge.
          if (other.building !== bay.building && d < 17 ** 2 &&
            other.nx * bay.nx + other.nz * bay.nz > .995 &&
            Math.abs(dx * bay.nx + dz * bay.nz) < .34 &&
            Math.abs(dx * bay.nz - dz * bay.nx) < (bay.width + other.width) * .5 - .08) return false
          if (d < 46 ** 2) {
            occupied.add(other.sign)
            nearbyRooms |= 1 << roomIndex(other.sign)
          }
          if (d < 20 ** 2) nearbyTrades |= 1 << Math.floor(other.sign / 6)
        }
      }
    }
    // Each row of six belongs to one trade. The prime stride visits all 48 signs.
    const start = lobby ? 30 + bay.seed % 6 : bay.seed % 48
    // On busy blocks relax the room preference before the trade and name.
    for (let i = 0; i < 144; ++i) {
      bay.sign = (start + i * 17) % 48
      if (i < 48 && (nearbyRooms & (1 << roomIndex(bay.sign)))) continue
      if (i < 96 && (nearbyTrades & (1 << Math.floor(bay.sign / 6)))) continue
      if (!occupied.has(bay.sign)) break
    }
    const id = key(u, v)
    const group = this.signs.get(id)
    if (group) group.push(bay)
    else this.signs.set(id, [bay])
    return true
  }

  get(b: Building) {
    const cached = this.cache.get(b)
    if (cached) return cached
    const bays: Bay[] = []
    this.cache.set(b, bays)
    if (b.landmark || (b.minHeight ?? 0) > .2 || b.sections[0]?.y0 > .2 ||
      Math.min(b.height, b.sections[0]?.y1 ?? 0) < 4.2 ||
      /garage|shed|roof|church|hospital|school|warehouse|hangar|stadium|parking/.test(b.kind ?? '')) return bays
    const ring = orderedRing(b.outline)
    const roll = rng(b.seed ^ 0x138cea7)
    for (let i = 0; i < ring.length; ++i) {
      const [x, z] = ring[i], [ex, ez] = ring[(i + 1) % ring.length]
      const length = Math.hypot(ex - x, ez - z)
      if (length < 5.1) continue
      const nx = (z - ez) / length, nz = (ex - x) / length
      const count = Math.max(1, Math.round((length - .45) / (8.4 + roll() * 2.3)))
      const pitch = (length - .45) / count
      for (let j = 0; j < count; ++j) {
        const offset = .225 + (j + .5) * pitch, width = pitch - .025
        const cx = x + nz * offset, cz = z - nx * offset
        const depth = this.setback(cx, cz, nx, nz, width)
        if (!depth) continue
        const seed = Math.floor(roll() * 2147483647)
        const bay: Bay = { building: b, x: cx, z: cz, nx, nz, width, depth, seed, sign: 0,
          selected: -1, close: false, distance: 0, coverage: 1, trim: 1 }
        if (!this.assignSign(bay, j === (count >> 1) && (b.height > 60 || b.style === 5))) continue
        if (count === 1 && b.height <= 24 && /^(apartments|residential|condominium)$/.test(b.kind ?? '') &&
          bay.sign >= 30 && bay.sign < 36) {
          // Span entire ground-floor openings on a walk-up. The flanking
          // windows stay in the same vertical stacks as the upper floors.
          const columns = bayCount(length, panelFor(b))
          bay.portal = Math.min(width, Math.max(4.6, length * (2 + columns % 2) / columns))
        }
        bays.push(bay)
      }
    }
    return bays
  }
}
