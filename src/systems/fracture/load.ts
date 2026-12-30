import { clamp, saturate } from '../../core/math'
import type { Building, Hit, Section } from '../../core/types'

// A stateless hash makes variations in construction independent of query / frame order.
export function variation(seed: number) {
  let n = Math.imul(seed ^ (seed >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

export interface Contact {
  x: number
  z: number
  inside: boolean
  distance: number
  span: number
}

/** The visible gap between two legs transmits the blast to the nearest support. */
export function supportContact(b:Building,s:Section,hit:Pick<Hit, 'x' | 'z' | 'radius' | 'dx' | 'dz'>,band:boolean){
  const legs=s.members!
  let best=contact(b,hit,band,legs[0])
  for(let i=1;i<legs.length&&!best.inside;i++){
    const next=contact(b,hit,band,legs[i])
    if(next.distance<best.distance||next.inside)best=next
  }
  return best
}

export const waveDepth = 43

// Distance to the actual extruded polygon, including courtyards / concave bays.
// A wave's front is an ellipse in along-track / cross-track coordinates. Project
// edges in that metric but retain the original segment parameter for world FX.
export function contact(b: Building, hit: Pick<Hit, 'x' | 'z' | 'radius' | 'dx' | 'dz'>,
  band: boolean, points = b.outline): Contact {
  const dx = hit.dx ?? 0, dz = hit.dz ?? 0
  const stretch = band ? hit.radius / waveDepth : 1
  const k = stretch * stretch - 1
  let x = b.x, z = b.z, inside = false, best = Infinity
  let lo = Infinity, hi = -Infinity
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const ax = points[j][0] - hit.x, az = points[j][1] - hit.z
    const bx = points[i][0] - hit.x, bz = points[i][1] - hit.z
    const ex = bx - ax, ez = bz - az
    if ((az > 0) !== (bz > 0) && ax > az * ex / ez) inside = !inside
    const a = dx * ax + dz * az, e = dx * ex + dz * ez
    if (band) {
      lo = Math.min(lo, a)
      hi = Math.max(hi, a)
    }
    const ee = ex * ex + ez * ez + k * e * e
    if (ee <= 1e-12) continue
    const t = saturate(-(ax * ex + az * ez + k * a * e) / ee)
    const u = ax + t * ex, v = az + t * ez, w = a + t * e
    const d2 = u * u + v * v + k * w * w
    if (d2 < best) {
      best = d2
      x = hit.x + u
      z = hit.z + v
    }
  }
  return { x, z, inside, distance: inside ? 0 : Math.sqrt(best), span: band ? hi - lo : 0 }
}

// Unit energy is approximately one storey's load capacity. The leading face of
// a large building experiences a longer wave pulse, so normalize its exposure.
export function pressure(h: Hit, p: Contact, b: Building, s: Section) {
  const y = Math.max(s.y0 - h.y, h.y - s.y1, 0)
  const horizontal = p.distance / h.radius
  const surface = 1 - horizontal
  const height = s.y0 - b.sections[0].y0
  switch (h.type) {
    case 'atomic': {
      const distance=Math.hypot(p.distance,y*.61)/Math.max(.001,h.reach??h.radius)
      return Math.max(0,1-distance)**1.61 * (.903+.17*saturate(height/76))
    }
    case 'sinkhole': {
      // A partially undermined footprint loads the first standing section.
      // Once the central support is lost, gravity causes progressive failure.
      if(s.index!==0)return 0
      const toCore=Math.hypot(h.x-b.x,h.z-b.z)
      return .39*surface+1.47*saturate((h.radius+.16*Math.min(b.w,b.d)-toCore)/Math.max(1,Math.min(b.w,b.d)*.34))
    }
    case 'geyser':return .28*surface**2*Math.exp(-y/10)
    case 'shatter':return (1-saturate(Math.hypot(horizontal,y/h.radius)))**3
    case 'wrecking':return Math.max(0,1-Math.hypot(horizontal,y*1.9/h.radius))**2*1.18
    case 'laser':return Math.max(0,1-Math.hypot(horizontal,y*.47/h.radius))**1.66
    case 'ignite':return Math.max(0,1-Math.hypot(horizontal,y/h.radius))**2.9
    case 'boulder':return Math.max(0,1-Math.hypot(horizontal,y/h.radius))**1.54
    case 'quake': {
      // Base shear plus vulnerable joints higher in the frame.
      const joint = variation(b.seed ^ Math.imul(s.index + 7, 93911))
      return surface ** 1.55 * (0.58 + 0.47 * Math.exp(-height / 28)) * (0.72 + 0.47 * joint)
    }
    case 'wave':
      return surface ** 2 * (p.span ? 53 / (29 + p.span) : 1) * Math.exp(-y / 17)
    case 'tornado':
      return surface ** 2 * (0.71 + 0.48 * saturate(height / 65))
    case 'singularity':
      return Math.max(0, 1 - Math.hypot(horizontal, y * 0.72 / h.radius)) ** 2
    default: {
      const r = Math.hypot(horizontal, y / h.radius)
      if (r >= 1) return 0
      if (h.type === 'lightning') return (1 - r) ** 3.4
      if (h.type === 'meteor') return (1 - r) ** 2 * (1 + 0.28 * r)
      return (1 - r) ** 2
    }
  }
}

const fragility = [1.03, 0.94, 1.12, 0.89, 0.92, 1.05, 1.08]

export function vulnerability(b: Building) {
  const footprint = Math.sqrt(Math.max(1, b.w * b.d))
  return (fragility[b.style] ?? 1) * (0.88 + 0.24 * variation(b.seed)) *
    clamp(1.1 - 0.004 * footprint, 0.84, 1.08)
}

export function failed(b: Building, s: Section) {
  const overburden = b.sections[b.sections.length - 1].y1 - s.y1
  // Load-bearing columns can buckle before all the material is destroyed.
  return s.integrity <= 0.07 + 0.14 * saturate(overburden / 85) +
    0.07 * variation(b.seed ^ Math.imul(s.index + 1, 72091))
}
