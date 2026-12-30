import { Matrix4, Vector3 } from 'three'
import { contains } from '../../core/city'
import { clamp, saturate } from '../../core/math'
import type { Building, Context, Hit, Section } from '../../core/types'
import { Bearing, RubbleBed, seat } from './bearing'
import { landing, roofSeat, terrainLift } from './landing'
import { contact as closest, variation, waveDepth } from './load'

export type Notify = (kind: 'glass' | 'break' | 'settle', b: Building, s: Section,
  x: number, y: number, z: number, force: number, seed: number) => void

const gravity = 14.8
const twist = new Matrix4()
const point = new Vector3()
const contact = new Vector3()

interface Hinge {
  axis: Vector3
  y: number
  crown: number
  speed: number
  spin: number
  acceleration: number
  gravity: number
  overturn: number
  lean: number
  splice: number
  house: boolean
  canTransfer: boolean
  launch: number
  source: Hit['type']
  force: number
  seed: number
  x: number
  z: number
  strikeY: number
}

function hinge(b: Building, first: Section, h: Hit, x: number, z: number): Hinge {
  const seed = b.seed ^ h.seed
  let dx = h.dx ?? 0, dz = h.dz ?? 0
  if (h.type === 'singularity' || h.type === 'tornado') {
    dx = h.x - b.x
    dz = h.z - b.z
  } else if (h.type === 'quake') {
    // Under shear, prefer the narrow axis of a long frame. Alternate which
    // side loses its columns. A compact footprint can fold either way.
    const a = b.yaw + (variation(seed ^ 193) < 0.5 ? Math.PI : 0)
    dx = Math.sin(a)
    dz = Math.cos(a)
  } else if (h.type === 'meteor' && Math.hypot(b.x - h.x, b.z - h.z) > 0.45 * b.d) {
    dx = b.x - h.x
    dz = b.z - h.z
  } else if ((h.type === 'burn' || h.type === 'lightning') && !dx && !dz) {
    // Heat removes the struck line of columns. Gravity turns the frame
    // toward that edge, unlike a blast pushing the frame away from it.
    dx = x - b.x
    dz = z - b.z
  } else if (!dx && !dz) {
    dx = b.x - h.x
    dz = b.z - h.z
  }
  let a = dx || dz ? Math.atan2(dz, dx) : variation(seed) * 2 * Math.PI
  a += (variation(seed ^ 527) - 0.5) * (h.type === 'wave' ? .12 :
    h.type === 'quake' ? .31 + .95 * b.d / b.w : .49)
  if (h.type === 'meteor') {
    // An oblique blast racks an elongated footprint across its short
    // dimension more readily than along the braced, long wall.
    const across = Math.sin(a + b.yaw)
    const along = Math.cos(a + b.yaw)
    a += across * along * saturate((b.w / b.d - 1) * 2)
  }
  if (h.type === 'tornado') a -= 0.68
  let top = first.index
  while (b.sections[top + 1]?.phase === 'intact') top++
  const crown = b.sections[top].y1
  const height = Math.max(12, crown - first.y0)
  const force = clamp(h.energy, 0.55, 1.6)
  const aspect = saturate((height / Math.max(6, Math.min(b.w, b.d)) - 1) / 4)
  const flexible = b.style === 0 || b.style === 4
  const weak = variation(seed ^ 8725)
  const radial = h.type === 'meteor' && h.radius > 40 ?
    0.29 + 0.77 * saturate(Math.hypot(b.x - h.x, b.z - h.z) / (0.37 * h.radius)) : 1
  // Short masonry buildings telescope. Slender frames rack under lateral
  // load, then the rising overturning moment prises the splice apart.
  const overturn = h.type === 'wave' ? 0.46 + 0.54 * aspect :
    h.type === 'quake' ? aspect * (.19 + .81 * weak) :
    h.type === 'burn' || h.type === 'lightning' ? aspect * 0.27 :
    (0.23 + 0.54 * aspect + (flexible ? 0.14 : 0)) * (0.8 + weak * 0.24) * radial
  const loaded = h.type !== 'wave' && h.type !== 'tornado' && h.type !== 'singularity'
  const house = b.landmark === 'residence' || (b.height < 18 && /^(house|residential|garage)$/.test(b.kind ?? ''))
  // A change in section is a bending joint. Without a survey setback,
  // long frames can yield at the upper transfer floor or spire connection.
  let splice = crown
  if (loaded && top - first.index >= 4) {
    const slender = height / b.d
    const neck = slender > 8 ? top : first.index + Math.ceil((top - first.index) * (.62 + .19 * weak))
    splice = b.sections[neck].y0
    for (let i = top; slender <= 8 && b.sections[i].y0 > first.y0 + .34 * height; i--) {
      if (b.sections[i].plan !== b.sections[i - 1].plan) { splice = b.sections[i].y0; break }
    }
  }
  const thermal = h.type === 'burn' || h.type === 'lightning'
  const lean = house ? .32 + .1 * weak : Math.min((thermal ? .036 : .075) + .38 * overturn,
    (thermal ? .28 * b.d : 133) / height)
  return {
    axis: new Vector3(Math.sin(a), 0, -Math.cos(a)), y: first.y0, crown,
    lean: loaded ? lean : 0, splice, house,
    speed: h.type === 'wave' ? (5.6 + weak * 1.8) * (0.77 + 0.23 * aspect) :
      (h.type === 'meteor' ? 3.3 : h.type === 'collapse' ? 3.6 : 1.8) * force * (0.4 + 0.85 * overturn),
    spin: house ? .14 + .11 * weak : Math.min(0.095, 5 / height) * (0.35 + 0.9 * overturn),
    acceleration: house ? .74 : Math.min(0.24, 11 / height) * (0.19 + 1.22 * overturn),
    gravity: loaded ? gravity * (.92 - .07 * overturn) : gravity * (.87 - .34 * overturn), overturn,
    // The director also delivers a delayed foundation shock after a meteor.
    // Its radius is larger than the 24 m ceiling on secondary contact pulses.
    canTransfer: (h.type !== 'collapse' || h.radius > 24) && h.type !== 'burn',
    launch: h.type === 'tornado' ? 7 : h.type === 'singularity' ? 5 : h.type === 'meteor' ? -2 : 0,
    source: h.type, seed, force, x, z, strikeY: clamp(h.y, first.y0, first.y1)
  }
}

class Slab {
  age = 0
  deferred = 0
  released = false
  pitch = 0
  yaw = 0
  spin = 0
  x: number
  y: number
  z: number
  vx = 0
  vy = 0
  vz = 0
  size = 1
  bottom: number
  floor = 0
  support?: Section
  pad?: Bearing
  below?: Bearing
  start?: Matrix4
  end?: Matrix4
  witness?: Vector3
  impact = 0
  crush = 0
  crushTime = 0
  rack = 0
  endFloor = 0
  lowVertex = 0
  side?: Building
  glanced?: Section
  tipAxis?: Vector3
  tip = 0
  tipRate = 0
  sleepingSince = 0
  sleepOrder = 0
  terrainVersion = 0
  jolt = 0
  readonly mid: number
  release: number
  readonly seed: number
  readonly roll: number
  readonly scatter: number
  readonly mass: number
  readonly turning: number
  readonly cx: number
  readonly cz: number

  constructor(readonly b: Building, readonly s: Section, readonly joint: Hinge) {
    this.x = b.x
    this.z = b.z
    this.y = this.mid = (s.y0 + s.y1) / 2
    this.bottom = s.y0
    this.seed = joint.seed ^ Math.imul(s.id + 1, 1299721)
    this.roll = (variation(this.seed) - 0.5) * 2
    this.scatter = (variation(this.seed ^ 1779) - 0.5) * 2
    this.mass = clamp(Math.sqrt(b.w * b.d) / 28, 0.58, 1.8)
    this.turning = Math.min(1, 48 / Math.max(b.w, b.d))
    this.cx = b.x
    this.cz = b.z
    if (s.plan) {
      // Survey outlines often include many more points along one facade.
      // Use the area centroid so those points cannot trigger a false offset.
      let x = 0, z = 0, area = 0
      const ring = s.plan
      for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
        const a = ring[k], v = ring[i], wedge = a[0] * v[1] - a[1] * v[0]
        x += (a[0] + v[0]) * wedge
        z += (a[1] + v[1]) * wedge
        area += wedge
      }
      if (Math.abs(area) > 1e-6) {
        this.cx = x / (3 * area)
        this.cz = z / (3 * area)
      }
    }
    // A lifted or swept frame unzips under sustained external shear.
    // Gravity-driven failures instead release on approach to the crush front.
    const rise = s.y0 - joint.y
    const splice = s.plan !== b.sections[s.index - 1]?.plan ? 0.10 : 0
    if (rise <= 0) this.release = .055
    else if (!joint.lean) this.release = Math.min(joint.source === 'wave' ? 2.35 : 1.91,
      .29 + Math.sqrt(rise) * (.069 + .038 * joint.overturn) + .049 * this.roll - splice)
    else {
      // Eccentric setbacks overload the transfer beam before the crushing
      // floors reach them. Keep the diaphragm's own pivot on separation.
      const offset = Math.hypot(this.cx - b.x, this.cz - b.z)
      this.release = offset > b.d * .27 ? .42 + Math.sqrt(rise) * .135 : Infinity
    }
  }
}

function bend(p: Slab, t: number) {
  const j = p.joint
  let pivot = j.y, shift = j.speed * t, drift = j.speed
  let drop = t * (j.launch - 0.5 * j.gravity * t), descent = j.launch - j.gravity * t
  if (j.lean) {
    // Continue at terminal speed without a discontinuity in position.
    const excess = Math.max(0, -descent - 83)
    drop += .5 * excess * excess / j.gravity
    descent += excess
    // The lower columns lose leverage as they buckle. Bound the angle
    // smoothly, and take the derivative for a continuous release velocity.
    const angle = t * (j.spin + .5 * j.acceleration * t)
    const k = 1 / Math.sqrt(1 + (angle / j.lean) ** 2)
    p.pitch = angle * k
    p.spin = (j.spin + j.acceleration * t) * k ** 3
    if (p.s.y0 >= j.splice && t > .8) {
      // The crown lags the trunk about their *moving* connection. Both
      // groups remain rigid and their centre lines meet at the splice.
      pivot = j.splice
      const arm = pivot - j.y, sin = Math.sin(p.pitch), cos = Math.cos(p.pitch)
      shift += arm * sin
      drop += arm * (cos - 1)
      drift += arm * cos * p.spin
      descent -= arm * sin * p.spin
      const u = Math.min(1, (t - .8) * .5)
      const lag = .45 * u * u * (3 - 2 * u)
      p.spin = (1 - lag) * p.spin - 1.35 * u * (1 - u) * p.pitch
      p.pitch *= 1 - lag
    }
  } else {
    const torque = j.acceleration * (.66 + .22 * t)
    p.spin = j.spin + t * j.acceleration * (.66 + .33 * t)
    p.pitch = t * (j.spin + .5 * torque * t)
  }
  const h = p.mid - pivot
  const sin = Math.sin(p.pitch), cos = Math.cos(p.pitch)
  const along = j.axis.x * (p.cz - p.b.z) - j.axis.z * (p.cx - p.b.x)
  const speed = drift + (h * cos - along * sin) * p.spin
  p.vx = -j.axis.z * speed
  p.vz = j.axis.x * speed
  p.vy = descent - (h * sin + along * cos) * p.spin
  // Use the shared pivot directly. Even roundoff from subtracting different
  // section centres would cause false seams in the facade's Matrix4.equals.
  const e = p.s.matrix.makeRotationAxis(j.axis, p.pitch).elements
  e[12] = p.b.x - j.axis.z * shift - e[0] * p.b.x - e[4] * pivot - e[8] * p.b.z
  e[13] = pivot + drop - e[1] * p.b.x - e[5] * pivot - e[9] * p.b.z
  e[14] = p.b.z + j.axis.x * shift - e[2] * p.b.x - e[6] * pivot - e[10] * p.b.z
  point.set(p.cx, p.mid, p.cz).applyMatrix4(p.s.matrix)
  p.x = point.x
  p.y = point.y
  p.z = point.z
}

// Build T(current centre) * R * S * T(-rest centre) directly. Coordinates
// sent to renderers, contact tests and FX all pass through the same matrix.
function pose(p: Slab) {
  const m = p.s.matrix
  m.makeRotationAxis(p.joint.axis, p.pitch)
  if (p.yaw) m.multiply(twist.makeRotationY(p.yaw))
  if (p.tipAxis) m.premultiply(twist.makeRotationAxis(p.tipAxis, p.tip))
  const e = m.elements
  for (let i = 0; i < 12; i += 4) {
    e[i] *= p.size
    e[i + 1] *= p.size
    e[i + 2] *= p.size
  }
  e[12] = p.x - e[0] * p.cx - e[4] * p.mid - e[8] * p.cz
  e[13] = p.y - e[1] * p.cx - e[5] * p.mid - e[9] * p.cz
  e[14] = p.z - e[2] * p.cx - e[6] * p.mid - e[10] * p.cz
}

// Exact vertical support of this transformed polygonal prism. A rotated
// bounding box would leave irregular sections suspended above the street.
function lowest(p: Slab) {
  const e = p.s.matrix.elements
  let y = Infinity
  const ring = p.s.plan??p.b.outline
  for (let i = 0; i < ring.length; i++) {
    const v = ring[i], level = e[1] * v[0] + e[9] * v[1]
    if (level < y) { y = level; p.lowVertex = i }
  }
  return y + e[13] + e[5] * (e[5] < 0 ? p.s.y1 : p.s.y0)
}

function foot(p: Slab, i: number) {
  const v = (p.s.plan??p.b.outline)[i]
  return point.set(v[0], p.s.matrix.elements[5] < 0 ? p.s.y1 : p.s.y0, v[1]).applyMatrix4(p.s.matrix)
}

function overRoof(p: Slab, b: Building, s: Section) {
  const ring = p.s.plan??p.b.outline
  const below = s.plan ?? b.outline
  if (contains(p.x, p.z, below)) return true
  // For an L- or U-shaped footprint the box centre can lie in empty air.
  // Check actual underside samples when crossing the remaining roof plane.
  for (let i = 0; i < ring.length; i += Math.ceil(ring.length / 12)) {
    const { x, z } = foot(p, i)
    if (contains(x, z, below)) return true
  }
  return false
}

function roof(b: Building, x?: number, z?: number) {
  for (let i = b.sections.length - 1; i >= 0; i--) {
    const s = b.sections[i]
    if (s.phase === 'intact' && (!s.plan || x === undefined || contains(x, z!, s.plan))) return s
  }
}

function fly(p: Slab, dt: number, ctx: Context) {
  p.vy -= gravity * dt
  const drag = Math.exp(-dt * 0.19)
  p.vx *= drag
  p.vz *= drag
  const t = p.age - p.release
  // Crumbling exposes gaps between tumbling floors. Large floor plates rotate
  // more slowly. Extra compaction only happens under impact or in a vortex.
  let size = 1 - (p.joint.lean ? .043 + .026 * p.scatter : .17 + .07 * p.scatter) * saturate(t / 1.65)
  let swallowed = false
  for (const d of ctx.frame.disasters) {
    if (p.age > 11 || d.age >= d.duration || d.radius <= 0) continue
    if (d.type === 'wave' && p.y < 42) {
      // The passing front continues to drag the lower floors down the street
      // after the frame has torn. The crown gets no underwater impulse.
      const dx = p.x - d.x, dz = p.z - d.z
      const behind = -(dx * d.dx + dz * d.dz)
      const span = Math.abs(dx * d.dz - dz * d.dx)
      if (behind > -16 && behind < 104 && span < d.radius) {
        const flow = saturate((behind + 16) / 25) * saturate((104 - behind) / 76) *
          (1 - span / d.radius) * saturate((42 - p.y) / 32)
        const impulse = 13 * flow * d.strength * dt / p.mass
        p.vx += d.dx * impulse
        p.vz += d.dz * impulse
      }
    }
    if (d.type !== 'tornado' && d.type !== 'singularity') continue
    const x = d.x - p.x, z = d.z - p.z, y = d.y - p.y
    if (d.type === 'tornado') {
      const r = Math.hypot(x, z)
      const f = saturate(1 - r / d.radius) * saturate((220 - p.y) / 100) * d.strength
      if (!f) continue
      const a = f * dt / (Math.max(5, r) * p.mass)
      p.vx += (x * 24 + z * 17) * a
      p.vz += (z * 24 - x * 17) * a
      p.vy += (42 / p.mass - 0.85 * p.vy) * f * dt
      p.yaw += 1.1 * f * dt * p.turning
      size *= 1 - 0.58 * saturate(f) * saturate(t)
    } else if (d.age < 8) {
      const r = Math.hypot(x, y, z)
      const f = saturate(1 - r / d.radius)
      if (!f) continue
      const a = dt * f * d.strength
      const pull = (43 + 7 * d.age) / Math.max(1, r)
      p.vx += (pull * x - p.vx * 0.52) * a
      p.vz += (pull * z - p.vz * 0.52) * a
      p.vy += (pull * y - p.vy * 0.52 + gravity) * a
      size *= 1 - saturate(t * 1.6) * (1 - clamp(r / (0.24 * d.radius), 0.035, 1))
      if (r < Math.max(3, d.radius * 0.021) && t > 0.61) swallowed = true
    }
  }
  p.size = Math.min(p.size, size)
  const limit = Math.min(1, 39 / (Math.hypot(p.vx, p.vz) || 1))
  p.vx *= limit
  p.vz *= limit
  p.vy = clamp(p.vy, -85, 27)
  p.x += p.vx * dt
  p.z += p.vz * dt
  p.y += p.vy * dt
  p.pitch += p.spin * dt
  // Exposed floors shed angular momentum as the frame tears apart. A
  // funnel adds its own sustained rotation above.
  p.spin *= Math.max(0, 1 - .115 * dt)
  p.yaw += p.scatter * (p.joint.lean ? .1 : .28) * dt * p.turning / (p.mass * (1 + .31 * t))
  return swallowed
}

export class Motion {
  private readonly live: Slab[] = []
  private readonly perched = new Map<Section, Slab[]>()
  private readonly bed = new RubbleBed()
  private readonly roofs = new Map<Section, Bearing>()
  private readonly sleeping = new Map<Section, Slab>()
  private sleepOrder = 0
  private terrainVersion = 0
  private resample?: { hit: Hit, items: IterableIterator<Slab>, until: number }
  private readonly budget: number
  private readonly transfers: Uint8Array
  private probes = 0
  private tokens = 5
  private tick = 0

  constructor(private readonly ctx: Context, private readonly notify: Notify) {
    this.budget = ctx.tier === 'low' ? 128 : 384
    this.transfers = new Uint8Array(ctx.city.buildings.length)
  }

  fail(b: Building, first: Section, hit: Hit, x: number, z: number) {
    const joint = hinge(b, first, hit, x, z)
    for (let i = first.index; i < b.sections.length; i++) {
      const s = b.sections[i]
      if (s.phase !== 'intact') break
      s.phase = 'falling'
      s.integrity = Math.min(s.integrity, i === first.index ? 0.08 : 0.48)
      this.live.push(new Slab(b, s, joint))
      this.roofs.delete(s)
      this.unseat(s)
    }
  }

  // Invalidate all dependent surfaces before admitting any new contacts.
  // Pile levels are bounded, and each plate has at most one load path.
  private unseat(s: Section) {
    const resting = this.perched.get(s)
    if (!resting) return
    this.perched.delete(s)
    for (const r of resting) {
      if (r.support === s) this.wake(r)
    }
  }

  private wake(p: Slab) {
    const lost = p.support
    this.sleeping.delete(p.s)
    if (p.support) {
      const peers = this.perched.get(p.support)
      if (peers) {
        const index = peers.indexOf(p)
        if (index >= 0) peers.splice(index, 1)
        if (!peers.length) this.perched.delete(p.support)
      }
    }
    if (p.pad) p.pad.valid = false
    p.pad = p.below = undefined
    p.support = undefined
    p.glanced = undefined
    p.tip = p.tipRate = 0
    p.tipAxis = undefined
    // A plate that was wedged at one end starts to roll when its bearing
    // tears away. Preserve the previous crush and release only a small
    // amount of lateral movement, proportional to the off-centre lever.
    if (lost && p.witness) {
      const dx = p.x - p.witness.x, dz = p.z - p.witness.z
      const lever = Math.hypot(dx, dz)
      if (lever > .25) {
        const speed = Math.min(1.9, .2 * lever) * p.turning
        p.vx = speed * dx / lever
        p.vz = speed * dz / lever
        p.tipAxis = new Vector3(dz / lever, 0, -dx / lever)
        p.tipRate = speed * .15
      }
    }
    p.impact = 0
    p.crush = Math.max(0.001, p.crush)
    p.vy = -1
    p.bottom = lowest(p)
    if (p.s.phase === 'settled') {
      p.deferred = 0
      p.s.phase = 'falling'
      this.live.push(p)
    }
    this.unseat(p.s)
  }

  disturb(hit: Hit) {
    // Scars receives the impact later in the same event dispatch. Wait for
    // the next tick before sampling the new rim and any old rim it replaced.
    // Repeated wave fronts cannot starve a terrain scan or queue a backlog.
    const reshaped = hit.type === 'meteor' || hit.type === 'sinkhole' || hit.type === 'volcano'
    if (reshaped) this.terrainVersion++
    if (!this.sleeping.size || (!reshaped && (this.resample || hit.energy < .19))) return
    this.resample = {hit, items: this.sleeping.values(), until: this.sleepOrder}
  }

  private checkRest() {
    const scan = this.resample!, h = scan.hit
    const wave = h.type === 'wave' && h.radius >= 250 && (h.dx || h.dz)
    let released = 0
    for (let n = 0; n < this.budget / 4 && released < this.budget / 32; n++) {
      const next = scan.items.next()
      // A live Map iterator will see new entries and reinserted dependents.
      // Stop at the last slab that was actually at rest before the strike.
      if (next.done || next.value.sleepOrder > scan.until) { this.resample = undefined; return }
      const p = next.value, pad = p.pad!
      const terrain = p.terrainVersion !== this.terrainVersion && !p.support && this.ctx.groundDamage
      const moved = terrain && Math.abs(terrainLift(this.ctx, pad, p.s.matrix, contact)) > .07
      // Recently arrested quake debris is still absorbing the same train
      // of pulses. Make it eligible again after the front has passed.
      if (!moved && h.type !== 'meteor' && this.ctx.frame.time - p.sleepingSince < 3.1) continue
      const x = pad.cx - h.x, z = pad.cz - h.z
      const dx = h.dx ?? 0, dz = h.dz ?? 0
      const distance = wave ? Math.hypot((x*dx + z*dz) / waveDepth, (x*dz - z*dx) / h.radius) :
        Math.hypot(clamp(h.x, pad.minX, pad.maxX) - h.x, clamp(h.z, pad.minZ, pad.maxZ) - h.z,
          h.type === 'quake' ? 0 : clamp(h.y, pad.minY, pad.maxY) - h.y) / h.radius
      const energy = h.energy * saturate(1 - distance) ** 2 / Math.sqrt(p.mass)
      if (!moved && energy < (h.type === 'meteor' ? .36 : .17)) continue
      this.wake(p)
      released++
      // Strike the rubble where it lies now. Preserve its crushed transform
      // and never issue another structural hit from the resulting skid.
      const angle = wave ? Math.atan2(dz,dx) : h.type === 'quake' || Math.abs(x) + Math.abs(z) < .1
        ? variation(p.seed ^ h.seed) * Math.PI * 2 : Math.atan2(z,x)
      const impulse = h.type === 'sinkhole' ? -Math.min(.55,energy) : Math.min(1, energy * (h.type === 'meteor' ? .63 : 1.6))
      p.vx = Math.cos(angle) * 8 * impulse
      p.vz = Math.sin(angle) * 8 * impulse
      p.vy = 3.4 * impulse
      p.jolt = Math.abs(impulse)
    }
  }

  private transfer(p: Slab, x: number, y: number, z: number, speed: number, wall: boolean) {
    // Only direct failures can seed domino damage. Two pulses per building over
    // its entire lifetime, with a shared burst/rate cap across simultaneous hits.
    if (!p.joint.canTransfer || p.crush > 0 ||
        this.tokens < 1 || this.transfers[p.b.id] >= 2 || speed < (wall ? 4 : 12)) return
    // A tower's low floors reach the pavement long before its crown. Keep a
    // contact pulse in reserve for the crown landing on a neighbouring roof.
    if (!wall && p.b.height > 70 && this.transfers[p.b.id] > 0) return
    const carried = wall ? saturate((p.s.y0 - p.joint.y) / 115) * (p.released ? 0.19 : 0.34) : 0
    const force = clamp(speed * 0.033 * Math.sqrt(p.mass) + carried, 0.18, 1.04)
    this.tokens--
    this.transfers[p.b.id]++
    const n = Math.hypot(p.vx, p.vz) || 1
    this.ctx.hit({
      type: 'collapse', x, y, z, seed: p.seed ^ 51909,
      radius: clamp(Math.min(p.b.w, p.b.d) * 0.51 + 5, 8, 24),
      energy: wall ? force : force * 0.48, dx: p.vx / n, dz: p.vz / n
    })
  }

  private wall(p: Slab) {
    // Probe the leading edge of the transformed facade. Alternate vertices and
    // edge midpoints to handle long wall runs and narrow neighbours.
    const ring = p.s.plan??p.b.outline, m = p.s.matrix, e = m.elements
    const dx = e[0] * p.vx + e[2] * p.vz, dz = e[8] * p.vx + e[10] * p.vz
    let lead = 0, best = -Infinity
    for (let i = 0; i < ring.length; i++) {
      const depth = ring[i][0] * dx + ring[i][1] * dz
      if (depth > best) { best = depth; lead = i }
    }
    const phase = Math.floor(this.tick / 3) + p.s.id
    const a = ring[lead], v = ring[(lead + (phase % 2 ? 1 : ring.length - 1)) % ring.length]
    const mix = phase % 3 ? 0.06 : 0.5
    const lip = Math.sign(e[4] * p.vx + e[6] * p.vz) * (p.s.y1 - p.s.y0) * (phase % 3 ? 0.31 : 0)
    point.set(a[0] + mix * (v[0] - a[0]), p.mid + lip, a[1] + mix * (v[1] - a[1])).applyMatrix4(m)
    const { x, y, z } = point
    this.probes--
    const target = this.ctx.city.at(x, z, y)
    if (!target || target === p.b || target === p.side) return false
    p.side = target
    this.transfer(p, x, y, z, Math.hypot(p.vx, p.vz, p.vy * 0.48), true)
    // The wall catches one end. Resolve the normal component and let the
    // broken edge slide down the facade with some of its tangential momentum.
    const face = target.sections.find(s => s.y1 >= y)?.plan ?? target.outline
    let nx = 0, nz = 0, nearest = Infinity
    for (let i = 0, j = face.length - 1; i < face.length; j = i++) {
      const a = face[j], v = face[i]
      const dx = v[0] - a[0], dz = v[1] - a[1], len = dx * dx + dz * dz
      if (len < 1e-6) continue
      const along = saturate(((x - a[0]) * dx + (z - a[1]) * dz) / len)
      const d = (a[0] + along * dx - x) ** 2 + (a[1] + along * dz - z) ** 2
      if (d < nearest) {
        nearest = d
        nx = dz / Math.sqrt(len)
        nz = -dx / Math.sqrt(len)
      }
    }
    const normal = 1.23 * (p.vx * nx + p.vz * nz)
    p.vx = (p.vx - normal * nx) * 0.59
    p.vz = (p.vz - normal * nz) * 0.59
    // Friction is limited by the lateral impulse. Repeated skims between
    // adjacent towers must not arrest the downward motion of a heavy slab.
    if (p.joint.lean && p.vy < 0) p.vy += Math.min(-.24 * p.vy, .34 * Math.abs(normal))
    else p.vy *= .76
    p.spin *= -0.43
    return true
  }

  // A glancing impact cannot arrest the whole section. The contacted lip
  // slows down, the unsupported mass rotates down and away from it. Keep the
  // original body in flight, including the transform of an already crushed
  // storey, until a new contact can take the load.
  private glance(p: Slab, pad: Bearing, edge: Bearing) {
    if (p.glanced === edge.section) return
    p.glanced = edge.section
    let dx = pad.cx - edge.cx, dz = pad.cz - edge.cz
    if (dx*dx + dz*dz < .25) { dx = p.vx; dz = p.vz }
    const length = Math.hypot(dx,dz)
    if (length < .001) return
    dx /= length
    dz /= length
    const speed = Math.min(9, 2 + .18 * Math.abs(p.vy))
    p.vx = .68 * p.vx + speed * dx
    p.vz = .68 * p.vz + speed * dz
    p.vy *= .57
    p.spin *= .45
    p.tipAxis ??= new Vector3(dz, 0, -dx)
    p.tipRate = (.64 + speed * .085) * p.turning
  }

  // A leaning crown can clear a parapet before descending onto the roof.
  // Use the same swept contact test before and after a splice tears.
  private crossing(p: Slab, last: number, bottom: number) {
    if (this.probes <= 0 || bottom <= 0 || p.vy > 0) return
    this.probes--
    const other = this.ctx.city.at(p.x, p.z, bottom)
    if (!other || other === p.b) return
    const top = roof(other, p.x, p.z)
    if (top && top !== p.glanced && last >= top.y1 - .75 && bottom <= top.y1) return top
  }

  private collide(p: Slab, intercepted?: Section) {
    const last = p.bottom
    p.bottom = lowest(p)
    if (p.vy > 0 && p.bottom > 0) return
    const { b, s, x, z } = p
    const own = b.collapsed ? undefined : roof(b)
    let support = intercepted
    if (own && own !== p.glanced && p.bottom <= own.y1 && last >= own.y1 - 0.75 && overRoof(p, b, own)) support = own
    support ??= this.crossing(p, last, p.bottom)
    // Probe the transformed bottom corner, including per-storey setbacks.
    const tip = foot(p, p.lowVertex)
    const terrain = p.bottom < 12 ? this.ctx.groundDamage?.(tip.x, tip.z) ?? this.ctx.soilHeight?.(tip.x, tip.z) : undefined
    const caught = p.vy <= 0 ? this.bed.catch(x, z, last, p.bottom) : undefined
    const below = caught?.section === p.glanced ? undefined : caught
    if (!support && !below && p.bottom > (terrain ?? 0.12)) {
      if (this.probes > 0 && (s.id + this.tick) % 3 === 0 && Math.abs(p.vx) + Math.abs(p.vz) > 2) {
        this.wall(p)
      }
      return
    }
    const grade = terrain ?? (this.ctx.city.waterAt(tip.x, tip.z) ? -1.8 : 0.12)
    let base = support?.y1 ?? grade
    if (p.vy > 0) {
      const lift = Math.max(0, base - p.bottom)
      p.y += lift
      s.matrix.elements[13] += lift
      p.bottom += lift
      return
    }
    if (!below && p.bottom > base) return
    p.impact = Math.max(1, Math.hypot(p.vy, p.vx * 0.5, p.vz * 0.5))
    const end = new Matrix4()
    let pad: Bearing
    if (p.crush >= 1) {
      const e = end.copy(s.matrix).elements
      const flatten = 1 - .16 * p.jolt
      if (p.jolt && end.determinant() > .008) {
        e[1] *= flatten
        e[5] *= flatten
        e[9] *= flatten
        e[13] = p.y + (e[13] - p.y) * flatten
      }
      pad = new Bearing(s, s.plan ?? b.outline, end)
    } else pad = landing(p, end)
    const witness = new Vector3(x, base, z)
    // Even a genuine vertex/roof contact can be an unstable cantilever.
    // Validate the patch first, then find the exact height on a rigid roof.
    let roofLift: number | undefined
    if (support) {
      const plan = support.plan ?? this.ctx.city.buildings[support.buildingId].outline
      let ledge = this.roofs.get(support)
      if (!ledge) {
        ledge = new Bearing(support, plan, support.matrix)
        this.roofs.set(support, ledge)
      }
      roofLift = roofSeat(pad, ledge, end, witness)
      if (roofLift === undefined) {
        this.glance(p, pad, ledge)
        support = undefined
        base = grade
        if (!below && p.bottom > base) { p.impact = 0; return }
      }
    }
    const stackLift = below && seat(pad, below, contact)
    let lift = roofLift ?? terrainLift(this.ctx, pad, end, witness, stackLift === undefined, p.crush >= 1)
    let floor = base
    if (below) {
      if (stackLift !== undefined && stackLift > lift) {
        lift = stackLift
        witness.copy(contact)
        support = below.section
        p.below = below
        pad.level = below.level + 1
        pad.root = below.root ?? below
        floor = below.surface(x, z) ?? contact.y
      } else if (!support && p.bottom > base) {
        // The centre crossed a narrow ledge, but the footprint will slide off.
        this.glance(p, pad, below)
        p.impact = 0
        return
      } else if (!support && stackLift !== undefined) {
        // A lower pad buried by a new rim cannot hold the slab level.
        lift = terrainLift(this.ctx, pad, end, witness, true, p.crush >= 1)
      }
    }
    pad.lift(end, lift)
    // A newly raised crater lip must not teleport an entire tower upwards.
    const correction = Math.max(0, Math.min(floor - p.bottom, last - p.bottom + 0.22))
    p.y += correction
    s.matrix.elements[13] += correction
    p.bottom += correction
    p.floor = p.bottom
    p.endFloor = pad.minY
    p.start = s.matrix.clone()
    p.end = end
    p.witness = witness
    p.pad = pad
    p.terrainVersion = this.terrainVersion
    p.support = support
    this.bed.add(pad)
    if (support) {
      let list = this.perched.get(support)
      if (!list) this.perched.set(support, list = [])
      list.push(p)
    }
    this.transfer(p, x, floor, z, p.impact, !!support && !p.below && support !== own)
    const travel = Math.abs((p.y - p.floor) - (pad.maxY - pad.minY) / 2) + Math.abs(p.floor - pad.minY)
    p.crushTime = (p.crush ? 0.12 : 0.33 + p.mass * 0.066) + travel / 42
    p.rack = 0
    if (!p.crush && p.joint.lean && (p.joint.house || p.joint.crown > s.y1 || p.impact > 6)) {
      // Short drops cannot crush a complete storey in a fraction of the
      // time the roof takes to fall that distance. At higher speeds several
      // storeys can be folding at once.
      const stroke = Math.max(0, s.y1 - s.y0 - (pad.maxY - pad.minY) * .62)
      const speed = Math.max(0, -p.vy)
      const fall = (Math.sqrt(speed * speed + 2 * p.joint.gravity * stroke) - speed) / p.joint.gravity
      p.crushTime = Math.max(.22 + travel / 47, fall)
      if (p.joint.crown > s.y1) p.rack = (p.joint.house ? 1.24 : .56) * p.turning
    }
    p.crush = 0
    p.jolt = 0
    p.vy = p.vx = p.vz = 0
  }

  private compact(p: Slab, dt: number) {
    p.crush = Math.min(1, p.crush + dt / p.crushTime)
    const u = p.crush
    const t = p.joint.lean && (p.joint.house || p.crushTime > .6 && p.impact < 6)
      ? u * u * (1 + .62 * (1 - u)) : u * u * (3 - 2 * u)
    const a = p.start!.elements, b = p.end!.elements, e = p.s.matrix.elements
    for (let i = 0; i < 15; i++) e[i] = a[i] + (b[i] - a[i]) * t
    if (p.rack) {
      // Columns displace most at the top of the storey while their feet
      // stay planted. The transient shear disappears at the final bearing.
      const shear = u * (1 - u) * p.rack
      const dx = -p.joint.axis.z * shear, dz = p.joint.axis.x * shear
      for (let i = 0; i < 3; i++) {
        const delta = e[i] * dx + e[8 + i] * dz
        e[4 + i] += delta
        e[12 + i] -= delta * p.s.y0
      }
    }
    // The lowest corner can change as a panel tips. Maintain contact through
    // that hand-off instead of hovering between the initial and final poses.
    const floor = p.floor + (p.endFloor - p.floor) * t
    e[13] += floor - lowest(p)
    p.bottom = floor
    point.set(p.cx, p.mid, p.cz).applyMatrix4(p.s.matrix)
    p.x = point.x
    p.y = point.y
    p.z = point.z
    if (p.crush < 1) return false
    p.start = p.end = undefined
    const support = p.support
    // Compaction reserves a contact before the body enters the sleeping
    // index. A second meteor in this interval can invalidate that contact.
    if (!support && p.terrainVersion !== this.terrainVersion && this.ctx.groundDamage &&
        Math.abs(terrainLift(this.ctx, p.pad!, p.s.matrix, contact)) > .07) {
      this.wake(p)
      return false
    }
    if (support && !p.below && !overRoof(p, this.ctx.city.buildings[support.buildingId], support)) {
      // The last bearing edge has slipped off the roof during compaction.
      this.wake(p)
      return false
    }
    this.sleeping.set(p.s, p)
    p.sleepingSince = this.ctx.frame.time
    p.sleepOrder = ++this.sleepOrder
    p.s.phase = 'settled'
    p.s.integrity = 0
    const { x, y, z } = p.witness!
    this.notify('settle', p.b, p.s, x, y, z, clamp(p.impact / 26, 0.25, 1.55), p.seed)
    return true
  }

  private advance(p: Slab, dt: number) {
    if (p.impact) return this.compact(p, dt)
    p.age += dt
    let intercepted: Section | undefined
    if (!p.released) {
      bend(p, Math.min(p.age, p.release))
      const j = p.joint
      if (j.lean && p.s.y0 > j.y && p.age < p.release) {
        // Only the next few unsupported storeys fracture. Their leading
        // corner, downward speed and actual remaining stump determine when.
        // Until then the moving crown transmits its load as a single body.
        const base = p.b.collapsed ? 0 : roof(p.b)?.y1 ?? 0
        const edge = lowest(p)
        const thick = p.s.y1 - p.s.y0
        const lead = j.house ? .17 : .38 + .19 * j.overturn + .08 * p.roll
        const front = base + .42 * thick + Math.max(0, -p.vy) * lead
        if (edge > front && edge < p.bottom &&
            Math.abs(p.x - p.b.x) + Math.abs(p.z - p.b.z) > .25 * p.b.d) {
          intercepted = this.crossing(p, p.bottom, edge)
        }
        if (edge <= front || intercepted) p.release = p.age
        else {
          p.bottom = edge
          // A second power can still tear a plate from the moving crown.
          for (const d of this.ctx.frame.disasters) {
            if ((d.type === 'tornado' || d.type === 'singularity') &&
                (p.x - d.x) ** 2 + (p.z - d.z) ** 2 + (d.type === 'singularity' ? (p.y - d.y) ** 2 : 0) < d.radius ** 2) {
              p.release = p.age
              break
            }
          }
        }
      }
      // A tall crown can reach the tower across the street before its own
      // shear front arrives. The collision tears it free at the actual pose.
      const caught = p.age < p.release && p.age > 0.16 && this.probes > 0 &&
        (p.s.id + this.tick) % 3 === 0 && this.wall(p)
      if (p.age < p.release && !caught) return false
      p.released = true
      if (caught) p.release = p.age
      const seam = p.s.plan && p.s.y0 > j.y
        ? closest(p.b, { x: j.x, z: j.z, radius: 1 }, false, p.s.plan) : j
      point.set(seam.x, Math.max(p.s.y0, j.strikeY), seam.z).applyMatrix4(p.s.matrix)
      const { x, y, z } = point
      this.notify('glass', p.b, p.s, x, y, z, 0.72, p.seed)
      this.notify('break', p.b, p.s, x, y, z, j.force, p.seed)
      p.s.integrity = Math.min(0.16, p.s.integrity)
      const torque = caught ? -0.22 : 0.10 + 0.32 * j.overturn
      if (j.lean) {
        // A freed floor retains its angular momentum. Limit the impulse
        // from tearing columns by the section's radius of gyration.
        const spin = (.06 + .22 * j.overturn + .23 * p.roll) * p.turning / p.mass
        p.spin = clamp(p.spin + (caught ? -.08 : spin), -.38, .54)
      } else p.spin = (p.spin + (torque + 0.39 * p.roll) / p.mass) * p.turning
      // A wide plate has a long lever arm when one corner tears first.
      // Redirect part of the crown's momentum across the fall line.
      const speed = Math.hypot(p.vx, p.vz)
      const lever = saturate((Math.min(p.b.w, p.b.d) - 18) / 32) * saturate(speed / 12)
      const recoil = Math.min(13, speed * .43) * lever * (.83 * p.roll + .17 * p.scatter)
      const lateral = j.lean ? (j.house ? .52 : 1.1 + Math.min(11, -.135 * p.vy)) * p.scatter + recoil :
        (j.source === 'quake' ? 4.4 : 3.1) * p.scatter + recoil
      // Large diaphragms pull against bracing and drag torn columns as
      // the splice unzips. The upper storeys lose more forward momentum.
      const drag = lever * saturate(speed / 21) * (.22 + .39 * variation(p.seed ^ 701))
      const retained = (1 - drag) * Math.sqrt(1 - (recoil / Math.max(speed, 1)) ** 2)
      p.vx *= retained
      p.vz *= retained
      p.vx += j.axis.x * lateral
      p.vz += j.axis.z * lateral
      dt = Math.max(0, p.age - p.release)
    }
    const rotate = p.tipRate * dt
    p.tipRate *= Math.max(0, 1 - 2.1 * dt)
    p.tip += rotate
    if (p.crush) {
      // A previously crushed plate was resting on a roof that just gave way.
      p.vy = Math.max(-85, p.vy - gravity * dt)
      p.vx *= 1 - .56 * dt
      p.vz *= 1 - .56 * dt
      p.y += p.vy * dt
      p.x += p.vx * dt
      p.z += p.vz * dt
      const m = p.s.matrix, e = m.elements
      if (p.tipAxis && rotate) {
        e[12] = e[13] = e[14] = 0
        m.premultiply(twist.makeRotationAxis(p.tipAxis, rotate))
      }
      e[12] = p.x - e[0] * p.cx - e[4] * p.mid - e[8] * p.cz
      e[13] = p.y - e[1] * p.cx - e[5] * p.mid - e[9] * p.cz
      e[14] = p.z - e[2] * p.cx - e[6] * p.mid - e[10] * p.cz
    } else {
      if (fly(p, dt, this.ctx)) {
        p.s.phase = 'gone'
        p.s.heat = p.s.integrity = 0
        return true
      }
      pose(p)
    }
    this.collide(p, intercepted)
    return false
  }

  step(dt: number) {
    if (this.resample) this.checkRest()
    this.tokens = Math.min(5, this.tokens + dt * (this.budget / 12))
    const count = this.live.length
    // Replay trims idle time before the first strike. Probe ordering must not
    // depend on the time spent orbiting an undamaged city.
    if (!count) { this.tick = 0; return }
    this.tick++
    this.probes = this.budget
    // Fixed game-time integration. Stagger excess bodies instead of deleting
    // buildings during large quakes. Substeps bound the swept contact interval.
    const stride = Math.min(6, Math.ceil(count / this.budget))
    let keep = 0
    for (let i = 0; i < count; i++) {
      const p = this.live[i]
      p.deferred += dt
      if ((p.b.id + this.tick) % stride === 0 || p.deferred >= 0.1) {
        let done = false
        while (p.deferred > 1e-8 && !done) {
          const part = Math.min(p.deferred, 1 / 30)
          done = this.advance(p, part)
          p.deferred -= part
        }
        if (done) continue
      }
      this.live[keep++] = p
    }
    // A support lost while a parent was compacting can wake sleeping children
    // during this very pass. Preserve these additions for the following tick.
    for (let i = count; i < this.live.length; i++) this.live[keep++] = this.live[i]
    this.live.length = keep
  }

  clear() {
    this.live.length = 0
    this.perched.clear()
    this.bed.clear()
    this.roofs.clear()
    this.sleeping.clear()
    this.sleepOrder = 0
    this.terrainVersion = 0
    this.resample = undefined
    this.transfers.fill(0)
    this.tokens = 5
    this.tick = 0
  }
}
