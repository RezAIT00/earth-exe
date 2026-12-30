import { Quaternion, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import type { Area, City, Context, Disaster, Frame } from '../../core/types'
import { bounds, containsArea } from '../../core/city'
import { clamp } from '../../core/math'

type Segment = {
  x:number; z:number; dx:number; dz:number; invLengthSq:number
  halfWidthSq:number; marginSq:number; bridge:boolean
}
const key = (x: number, z: number) => x + z * 65536
function index<T>(cells: Map<number,T[]>, item: T, x0: number, z0: number, x1: number, z1: number) {
  for (let j=Math.floor(z0/32); j<=Math.floor(z1/32); j++) {
    for (let k=Math.floor(x0/32); k<=Math.floor(x1/32); k++) {
      const id = key(k,j)
      const cell = cells.get(id)
      if (cell) cell.push(item)
      else cells.set(id,[item])
    }
  }
}

// Query the street centreline only on a prospective contact. Expanding its
// index by half the road width avoids scanning the district for every chip.
export class Pavement {
  private cells = new Map<number, Segment[]>()
  private raised = new Map<number, Area[]>()
  constructor(private city: City, private ctx?: Pick<Context,'groundDamage'>) {
    for (const road of city.map.roads) {
      if (!(road.width > 0 && Number.isFinite(road.width))) continue
      // Match the curb bands in ground/roads. The circular end caps are a
      // cheap approximation at mitred corners and cul-de-sacs.
      const walk = /^(pedestrian|footway|path|cycleway|sidewalk|walkway|steps|trail)$/.test(road.kind)
      const express = /^(motorway|trunk|motorway_link|trunk_link)$/.test(road.kind)
      const service = /^(service|living_street)$/.test(road.kind)
      const r = road.width*.5, outer = r + (walk ? 0 : express ? .66 : service ? 1.05 : clamp(.8+r*.36,1.8,3.6))
      for (let i = 1; i < road.path.length; i++) {
        const [x,z] = road.path[i-1], [x1,z1] = road.path[i]
        if (!Number.isFinite(x+z+x1+z1)) continue
        const dx = x1-x, dz = z1-z
        const line = { x,z,dx,dz,invLengthSq:1/(dx*dx+dz*dz || 1),
          halfWidthSq:walk ? -1 : r*r,marginSq:outer*outer,bridge:!!road.bridge }
        index(this.cells,line,Math.min(x,x1)-outer,Math.min(z,z1)-outer,Math.max(x,x1)+outer,Math.max(z,z1)+outer)
      }
    }
    for (const a of city.map.areas) if (a.kind === 'park' || a.kind === 'plaza') {
      const {x1,z1,x2,z2} = bounds(a.outline)
      index(this.raised,a,x1,z1,x2,z2)
    }
  }
  damage(x: number, z: number) {
    return this.ctx?.groundDamage?.(x,z)
  }
  level(x: number, z: number) {
    return this.damage(x,z) ?? this.paving(x,z)
  }
  // Dry impact basins can be below sea level. Water uses a distinct sentinel.
  water(y: number, x: number, z: number) {
    return y === -1.8 && this.damage(x,z) === undefined
  }
  normal(x:number, z:number, span:number, out:Vector3) {
    if (this.damage(x,z) === undefined) return out.set(0,1,0)
    const d = clamp(span*.36,.3,2.5)
    return out.set(this.level(x-d,z)-this.level(x+d,z),2*d,
      this.level(x,z-d)-this.level(x,z+d)).normalize()
  }
  paving(x: number, z: number) {
    const id = key(Math.floor(x/32),Math.floor(z/32))
    const water = this.city.waterAt(x,z)
    const lines = this.cells.get(id)
    let walk = false
    if (lines) for (const l of lines) {
      if (water && !l.bridge) continue
      const u = x-l.x, v = z-l.z
      const t = clamp((l.dx*u+l.dz*v)*l.invLengthSq,0,1)
      const d2 = (u-t*l.dx)**2+(v-t*l.dz)**2
      if (d2 <= l.halfWidthSq) return .025
      if (d2 <= l.marginSq) walk = true
    }
    if (walk) return .16
    if (water) return -1.8
    const areas = this.raised.get(id)
    if (areas) for (const a of areas) if (containsArea(x,z,a)) return .16
    return 0
  }

  // Only the heavier pieces probe neighbouring intact shells. Use the
  // closest point on the actual ring for the impulse, including inside
  // corners. A fragment already leaving a wall is never reflected back in.
  deflect(body: Body, interval: number) {
    const p = body.p, v = body.v
    const b = this.city.at(p.x,p.z,p.y)
    if (!b) return
    let nx = 0, nz = 0, dist = Infinity
    const ring = b.sections.find(s=>s.y0<=p.y && s.y1>=p.y)?.plan ?? b.outline
    for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
      const x = ring[j][0]-p.x, z = ring[j][1]-p.z
      const dx = ring[i][0]-ring[j][0], dz = ring[i][1]-ring[j][1]
      const t = clamp(-(x*dx+z*dz)/(dx*dx+dz*dz || 1),0,1)
      const u = x+dx*t, w = z+dz*t, d2 = u*u+w*w
      if (d2 < dist) { dist=d2; nx=u; nz=w }
    }
    const d = Math.sqrt(dist)
    if (d < 1e-6 || d > .5+Math.sqrt(v.x*v.x+v.z*v.z)*interval) return
    nx /= d
    nz /= d
    const vn = v.x*nx+v.z*nz
    if (vn >= 0) return
    const clearance = d+.04+body.size.z*.5
    p.x += nx*clearance
    p.z += nz*clearance
    v.x = .82*v.x - 1.12*vn*nx
    v.z = .82*v.z - 1.12*vn*nz
    v.y *= .9
    body.spin.x += vn*nz*.19
    body.spin.z -= vn*nx*.19
  }
}

export function supportPoints(g: BufferGeometry) {
  const p = g.getAttribute('position'), seen = new Set<string>(), points: number[] = []
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = x+','+y+','+z
    if (seen.has(key)) continue
    seen.add(key)
    points.push(x,y,z)
  }
  return new Float32Array(points)
}

export class Body {
  p = new Vector3()
  v = new Vector3()
  size = new Vector3()
  rotation = new Quaternion()
  spin = new Vector3()
  age = 0
  hits = 0
  radius = 0
  resistance = 0
  color = 0
  keep = false
  yaw = 0
  ground = 0
}

// Dot all unique vertices against row Y of rotation * scale. AABB or sphere
// contacts leave a lying beam suspended by as much as half its length.
export function support(b: Body, points: Float32Array) {
  const { x,y,z,w } = b.rotation
  const a = 2*(x*y+z*w)*b.size.x, c = (1-2*(x*x+z*z))*b.size.y, d = 2*(y*z-x*w)*b.size.z
  let lo = Infinity
  for (let i=0; i<points.length; i+=3) lo = Math.min(lo, a*points[i]+c*points[i+1]+d*points[i+2])
  return -lo
}

const up = new Vector3(0,1,0)
const slope = new Vector3()
const flat = new Quaternion().setFromAxisAngle(new Vector3(1,0,0), -Math.PI/2)
const rest = new Quaternion()
const impulse = new Quaternion()

// Wind is in m/s. External fields are evaluated once per fixed step, restricted
// to active pieces and to the nearest relevant extents of each moving disaster.
export class Air {
  private fields: Disaster[] = []
  private windX = 0
  private windZ = 0
  constructor(private ctx: Context) {}
  read(frame: Frame) {
    this.windX = frame.wind.x
    this.windZ = frame.wind.y
    this.fields.length = 0
    for (const d of frame.disasters) {
      if (d.radius <= 0 || d.age > d.duration) continue
      if (d.type === 'tornado' || d.type === 'wave' || (d.type === 'singularity' && d.age < 8))
        this.fields.push(d)
      if (this.fields.length === 6) break
    }
  }
  advect(b: Body, dt: number, glass = false) {
    const v = b.v, p = b.p
    const u = this.windX-v.x, w = this.windZ-v.z
    const drag = Math.min(.35, b.resistance * Math.sqrt(1 + u*u + v.y*v.y + w*w) * dt)
    if (glass) {
      // Split relative wind into skin friction and pressure normal to the
      // shard. Broadside panes catch the wind, then dive as they turn edge on.
      const q = b.rotation
      const nx = 2*(q.x*q.z+q.y*q.w), ny = 2*(q.y*q.z-q.x*q.w), nz = 1-2*(q.x*q.x+q.y*q.y)
      const pressure = 1.33*(nx*u-ny*v.y+nz*w)
      v.x += (.38*u+nx*pressure)*drag
      v.y += (-.38*v.y+ny*pressure)*drag
      v.z += (.38*w+nz*pressure)*drag
    } else {
      v.x += u*drag
      v.z += w*drag
      v.y -= v.y*drag
    }
    v.y -= 9.81*dt
    for (let i=0; i<this.fields.length; i++) {
      const d = this.fields[i], dx = d.x-p.x, dz = d.z-p.z, r = d.radius
      if (d.type === 'wave') {
        if (p.y > 45 || Math.abs(dx*d.dz-dz*d.dx) > r || Math.abs(dx*d.dx+dz*d.dz) > 180) continue
        const depth = this.ctx.waterHeight(p.x,p.z) - p.y
        if (depth > 0) {
          const w = Math.min(.32, dt*(2+depth))
          v.x += (d.dx*38 - v.x)*w
          v.z += (d.dz*38 - v.z)*w
          v.y += (Math.min(depth*3,17) - v.y)*w
        }
        continue
      }
      const dy = d.type === 'singularity' ? d.y-p.y : 0
      const distSq = dx*dx + dz*dz + dy*dy
      if (distSq > r*r) continue
      const dist = Math.sqrt(distSq), inv = 1/Math.max(1,dist)
      const intensity = (1-dist/r)*d.strength
      if (d.type === 'singularity') {
        if (dist < .048*r) return false
        const k = dt * (55+22*d.age) * intensity
        v.x += (dx-.28*dz)*inv*k
        v.z += (dz+.28*dx)*inv*k
        v.y += dy*inv*k
      } else {
        const k = Math.min(.28, dt*intensity*(2.4+22*b.resistance))
        const spin = 64*inv*intensity
        v.x += (d.dx*22 + (.42*dx+dz)*spin-v.x)*k
        v.z += (d.dz*22 + (.42*dz-dx)*spin-v.z)*k
        v.y += (46*intensity-v.y)*k
      }
    }
    return true
  }
}

export type Flight = 'moving' | 'park' | 'remove'

export function integrate(b: Body, dt: number, air: Air, ground: Pavement, points: Float32Array, glass: boolean): Flight {
  b.age += dt
  if (b.age > 23 || !air.advect(b,dt,glass)) return 'remove'
  const q = b.rotation, p = b.p, v = b.v, s = b.spin
  p.addScaledVector(v,dt)
  // Quaternion integration in world space. Constant angular momentum in
  // free flight, with explicit losses from the air and each ground impulse.
  const h = .5*dt
  impulse.set(h*s.x,h*s.y,h*s.z,1)
  q.premultiply(impulse).normalize()
  s.multiplyScalar(1 - dt*(glass ? .16 : .035))
  if (b.hits) q.slerp(rest.setFromAxisAngle(up,b.yaw).multiply(flat), Math.min(1,dt*8))
  if (p.y > 12+b.radius) return 'moving'
  const damaged = ground.damage(p.x,p.z)
  const ceiling = damaged ?? .16
  if (p.y > ceiling+b.radius) return 'moving'
  const extent = support(b,points)
  if (p.y > ceiling+extent) return 'moving'
  const y = damaged ?? ground.paving(p.x,p.z)
  if (p.y > y+extent) return 'moving'
  if (ground.water(y,p.x,p.z)) return 'remove'
  p.y = y+extent
  if (v.y > 0) return 'moving'

  if (!b.hits) b.yaw = Math.atan2(2*(q.y*q.w-q.x*q.z),1-2*(q.y*q.y+q.z*q.z))
  const bounce = -v.y * (glass ? .12 : b.size.x>1 ? .19 : .29)
  if (bounce > .65 && ++b.hits <= (glass ? 2 : 3)) {
    v.y = Math.min(bounce, glass ? 1.55 : b.size.x>1 ? 2.4 : 4.8)
    v.x *= .54
    v.z *= .54
    s.multiplyScalar(.39)
    s.x += v.z*.22
    s.z -= v.x*.22
    return 'moving'
  }
  if (!b.keep) return 'remove'
  q.copy(rest.setFromAxisAngle(up,b.yaw).multiply(flat))
  b.ground = y
  const thickness = support(b,points) + .001
  p.y = y+thickness
  if (damaged !== undefined) {
    ground.normal(p.x,p.z,b.size.x,slope)
    q.premultiply(rest.setFromUnitVectors(up,slope))
    p.y = y+thickness/slope.y
  }
  return 'park'
}
