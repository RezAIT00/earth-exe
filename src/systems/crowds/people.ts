import { clamp, hash, lerp, rng } from '../../core/math'
import type { Context, SimEvent } from '../../core/types'
import { buildWalks, type Corner, type Walk } from './paths'
import { Clearance } from './clearance'

// 10 Hz per resident, spread over the fixed 60 Hz simulation clock. The
// renderer and rescue queries sample the same interpolated world coordinates.
const batches = 6
const tau = 2 * Math.PI
// Ground travel per cycle from each clip's stance ankle, in cast order.
const walking = [1.42, 1.29, 1.38, 1.44]
const running = [2.94, 2.68, 2.91, 3.01]
export interface Person {
  home: Walk
  homeS: number
  homeDir: number
  homePhase: number
  homePause: number
  path: Walk
  s: number
  dir: number
  yaw: number
  x: number
  z: number
  phase: number
  speed: number
  bend: number
  oldX: number
  oldZ: number
  oldYaw: number
  oldPhase: number
  oldSpeed: number
  oldBend: number
  height: number
  build: number
  style: number
  pace: number
  urgency: number
  lane: number
  pause: number
  alert: number
  escapeX: number
  escapeZ: number
  turn: number
  seekCover: boolean
  sheltering: boolean
  rescued: boolean
}

function populate(ctx: Context) {
  const walks = buildWalks(ctx.city,!!ctx.walkSurface)
  const random = rng(hash(ctx.city.map.id) ^ 0xb557b)
  const people: Person[] = []
  // Rescues are scored from this population. Different quality settings
  // may cap visible instances, never the number or location of survivors.
  const max = 4800
  // Stratify by path length across the whole city. A hard cap cannot leave
  // the last district empty, and changing camera position never respawns people.
  // The city centre has the heaviest foot traffic. Taper continuously to
  // neighbourhood density and keep the same budget at every camera position.
  function density(w: Walk) {
    if(w.footfall)return w.footfall
    if (ctx.city.map.radius < 700) return 1
    const x = (w.a.x + w.b.x) * .5, z = (w.a.z + w.b.z) * .5
    const core = Math.max(0, 1 - (x * x + z * z) / (475 * 475))
    return 1 + (ctx.city.map.id==='evanston'?1.45:2.6) * core * core
  }
  let total = 0
  for (const w of walks) total += w.length * density(w)
  const spacing = Math.max(ctx.city.map.id==='evanston'?62:13.8, total / max)
  let next = random() * spacing
  for (const path of walks) {
    const weight = density(path)
    for (; next < path.length * weight && people.length < max; next += spacing) {
      const s = clamp((next + (random() - .5) * spacing * .73) / weight, 1, path.length - 1)
      const dir = random() < .5 ? -1 : 1
      const lane = Math.max(0, Math.min(.295 + random() * .068, path.maxSide, -path.minSide))
      const x = path.a.x + s * path.dx - path.dz * dir * lane
      const z = path.a.z + s * path.dz + path.dx * dir * lane
      if (ctx.city.at(x, z, 1) || (path.deck?ctx.walkSurface?.(x,z)===undefined:ctx.city.waterAt(x, z)) ||
          Math.max(Math.abs(x), Math.abs(z)) > ctx.city.map.radius) continue
      const yaw = Math.atan2(dir * path.dx, dir * path.dz), phase = random()
      const pace = (path.park && random() < .24 ? 2.4 : 1.02) + random() * .61
      const pause = random() < (path.park ? .27 : .1) ? 1 + random() * 8 : 0
      const speed = pause ? 0 : pace
      people.push({
        home: path, homeS: s, homeDir: dir, homePhase: phase, homePause: pause,
        path, dir, s, lane, pace, pause, x, z, yaw, phase, speed, bend: 0,
        oldX: x, oldZ: z, oldYaw: yaw, oldPhase: phase, oldSpeed: speed, oldBend: 0,
        style: Math.floor(random() * 128), height: .915 + .16 * random(), build: .86 + .29 * random(),
        urgency: random(), alert: 0, escapeX: 0, escapeZ: 0, turn: 0, seekCover: false, sheltering: false, rescued: false,
      })
    }
    next -= path.length * weight
  }
  return people
}

interface Warning { x: number; z: number; radius: number; until: number; cover: boolean }

function exit(p: Person, node: Corner, random: () => number) {
  let next = p.path, sign = -p.dir, best = -Infinity
  const afraid = p.alert > 0
  for (const path of node.exits) {
    if (!afraid && path === p.path && node.exits.length > 1) continue
    const dir = path.a === node ? 1 : -1
    const dest = dir > 0 ? path.b : path.a
    const score = afraid
      ? dir * (path.dx * p.escapeX + path.dz * p.escapeZ) +
        (p.seekCover ? (dest.cover ? .51 : 0) : path.park ? .42 : 0)
      : random() + dir * p.dir * (p.path.dx * path.dx + p.path.dz * path.dz) * .35
    if (score > best) { best = score; next = path; sign = dir }
  }
  if (afraid && (best < -.1 || (p.seekCover && node.cover))) {
    // Out of safe exits. Take cover at the edge of the block instead of
    // turning and sprinting back towards the source of danger.
    p.sheltering = true
    p.pause = p.alert
  } else if (!afraid && next === p.path) p.pause = .45 + random() * 2
  const forward = p.dir * sign * (p.path.dx * next.dx + p.path.dz * next.dz)
  const through = forward > .4 && p.pause <= 0
  const excess = through ? Math.max(-p.s, p.s - p.path.length) : 0
  p.path = next
  p.dir = sign
  p.s = sign > 0 ? excess : next.length - excess
  p.turn = through ? .12 : .46
  if (!through) p.speed = 0
}

export class Residents {
  readonly people: Person[]
  evacuated = 0
  private clearance: Clearance
  private previousX = Infinity
  private previousZ = Infinity
  private occupants = new Map<Walk, Person[]>()
  private tick = 0
  private time = 0
  private cursor = 0
  private random: () => number
  private lingering = 0
  private warnings: Warning[] = Array.from({ length: 16 }, () =>
    ({ x: 0, z: 0, radius: 0, until: 0, cover: false }))
  private lastWarning = 0

  constructor(private ctx: Context) {
    this.people = populate(ctx)
    this.clearance = new Clearance(ctx)
    for (const p of this.people) this.enter(p)
    this.random = rng(hash(ctx.city.map.id))
  }

  private enter(p: Person) {
    let residents = this.occupants.get(p.path)
    if (!residents) this.occupants.set(p.path, residents = [])
    residents.push(p)
  }

  get available() { return this.people.length - this.evacuated }
  blend(index: number) { return ((this.tick + batches - 1 - index % batches) % batches + 1) / batches }

  // The prop batches are refreshed after simulation steps, particularly on
  // teleport from orbit. Reconcile first appearances before their first draw.
  refreshStreet() {
    const c = this.ctx.camera.position
    if (c.y > 65) { this.previousX = Infinity; return }
    if ((c.x-this.previousX)**2 + (c.z-this.previousZ)**2 < 25) return
    this.previousX = c.x; this.previousZ = c.z
    this.clearance.sample()
    for (const p of this.people) {
      if (p.rescued || (c.x-p.x)**2 + (c.z-p.z)**2 > 56**2) continue
      const path = p.path
      const side = this.clearance.steer(path,p.s,p.lane*p.dir*Math.min(1,Math.min(p.s,path.length-p.s)*.65))
      const x = path.a.x + p.s*path.dx - side*path.dz
      const z = path.a.z + p.s*path.dz + side*path.dx
      p.oldX += x-p.x; p.oldZ += z-p.z
      p.x = x; p.z = z
    }
  }

  reset() {
    this.evacuated = this.cursor = this.lingering = this.lastWarning = this.time = this.tick = 0
    this.previousX = Infinity
    this.random = rng(hash(this.ctx.city.map.id))
    for (const w of this.warnings) w.until = 0
    for (const list of this.occupants.values()) list.length = 0
    for (const p of this.people) {
      const path = p.path = p.home
      p.dir = p.homeDir; p.s = p.homeS; p.pause = p.homePause
      p.x = p.oldX = path.a.x + p.s * path.dx - path.dz * p.dir * p.lane
      p.z = p.oldZ = path.a.z + p.s * path.dz + path.dx * p.dir * p.lane
      p.yaw = p.oldYaw = Math.atan2(p.dir * path.dx, p.dir * path.dz)
      p.speed = p.oldSpeed = p.pause ? 0 : p.pace
      p.phase = p.oldPhase = p.homePhase
      p.rescued = p.seekCover = p.sheltering = false
      p.bend = p.oldBend = p.alert = p.turn = 0
      this.enter(p)
    }
  }

  event(e: SimEvent) {
    if (e.kind === 'ui' && e.action === 'reset') { this.reset(); return }
    // Reserve four slots for burning districts. A collapsing tower can
    // exhaust the short-lived shock ring in one tick. Evacuation must keep
    // working while the ashes are hot, even with smoke rendering disabled.
    if (e.kind==='hit' && (e.hit.type==='meteor' || (e.hit.type==='atomic'&&!e.hit.innerRadius))
      || e.kind==='start' && (e.disaster.type==='volcano'||e.disaster.type==='ignite')){
      const site=e.kind==='hit'?e.hit:e.disaster
      const w=this.warnings[12+this.lingering]
      this.lingering=(this.lingering+1)%4
      w.x=site.x;w.z=site.z;w.cover=false
      const reach=(e.kind==='hit'?e.hit.reach:undefined)??site.radius
      const blast=site.type==='atomic'
      w.radius=blast?reach*.74:site.type==='ignite'?reach+12:reach*.81
      w.until=this.time+(blast?48:site.type==='volcano'?36:19)
      this.lastWarning=Math.max(this.lastWarning,w.until)
    }
    // Ordinary shocks are kept in a separate, short-lived ring.
    const w = this.warnings[this.cursor]
    if (e.kind === 'break' || e.kind === 'vehicle') {
      w.x = e.x; w.z = e.z
      w.radius = e.kind === 'vehicle' ? 13 : clamp(20 + e.b.height * .33, 24, 106)
      w.cover = false
    } else if (e.kind === 'hit' && e.hit.energy > .11 && e.hit.type !== 'wave') {
      w.x = e.hit.x; w.z = e.hit.z
      w.radius = clamp(e.hit.radius * 1.45, 18, 350)
      w.cover = e.hit.type === 'lightning'
    } else if (e.kind === 'start' && (e.disaster.type === 'meteor' || e.disaster.type === 'lightning')) {
      w.x = e.disaster.x; w.z = e.disaster.z
      w.radius = e.disaster.radius * 1.42
      w.cover = e.disaster.type === 'lightning'
    } else return
    w.until = this.time + .64
    this.lastWarning = Math.max(this.lastWarning,w.until)
    this.cursor = (this.cursor + 1) % 12
  }

  private danger(p: Person) {
    let strongest = 0, ax = 0, az = 0, shelter = false
    for (const d of this.ctx.frame.disasters) {
      let dx = p.x - d.x, dz = p.z - d.z, radius = 1.55 * d.radius + 22
      if (d.type === 'wave') {
        const front = dx * d.dx + dz * d.dz, side = dz * d.dx - dx * d.dz
        if (front < -52 || front > 342 || Math.abs(side) > d.radius + 30) continue
        // Run inland, peeling toward the closer dry edge of the front.
        const leave = side / Math.max(1, d.radius) * 1.6
        dx = d.dx - d.dz * leave; dz = d.dz + d.dx * leave
      } else if (d.type === 'quake') {
        radius = d.radius * clamp((d.age - .12) / 3, 0, 1) + 14
      } else if (d.type === 'tornado') {
        dx -= 38 * d.dx; dz -= 38 * d.dz
      }
      const r2 = dx * dx + dz * dz
      const weight = 1 - r2 / (radius * radius)
      if (weight <= strongest) continue
      const inv = 1 / Math.max(.01, Math.sqrt(r2))
      ax = dx * inv; az = dz * inv; strongest = weight
      shelter = d.type === 'lightning' || d.type === 'tornado'
    }
    if (this.time < this.lastWarning) for (const w of this.warnings) {
      if (this.time >= w.until) continue
      const dx = p.x - w.x, dz = p.z - w.z, r2 = dx * dx + dz * dz
      const weight = 1 - r2 / (w.radius * w.radius)
      if (weight <= strongest) continue
      const inv = 1 / Math.max(.01, Math.sqrt(r2))
      ax = dx * inv; az = dz * inv; strongest = weight; shelter = w.cover
    }
    if (strongest <= 0) return
    if (p.alert <= 0) p.pause = .06 + .32 * (1 - p.urgency)
    p.alert = 3.1 + p.urgency * 4.8
    p.escapeX = ax; p.escapeZ = az; p.seekCover = shelter
    if (p.sheltering) { p.pause = p.alert; return }
    const parallel = p.path.dx * ax + p.path.dz * az
    if (parallel * p.dir < -.08 && p.turn <= 0 && p.pause <= 0) {
      p.dir *= -1
      p.turn = .5
    }
  }

  step(dt: number) {
    if (dt <= 0) return
    this.time += dt
    const start = this.tick++ % batches
    if (!start) this.clearance.sample()
    const delta = dt * batches
    const danger = this.ctx.frame.disasters.length || this.time < this.lastWarning
    for (let i = start; i < this.people.length; i += batches) {
      const p = this.people[i]
      if (p.rescued) continue
      p.oldX = p.x; p.oldZ = p.z; p.oldYaw = p.yaw; p.oldPhase = p.phase
      p.oldBend = p.bend; p.oldSpeed = p.speed
      p.turn -= delta; p.alert -= delta; p.pause -= delta
      if (p.alert <= 0) p.sheltering = false
      if (danger) this.danger(p)
      const afraid = p.alert > 0, stopped = p.pause > 0
      let pace = stopped || p.turn > .28 ? 0 : afraid ? 3.34 + 1.26 * p.urgency : p.pace
      const neighbors = this.occupants.get(p.path)!
      for (let j = 0; j < neighbors.length; j++) {
        const other = neighbors[j]
        if (other === p || other.rescued || other.dir !== p.dir) continue
        const gap = (other.s - p.s) * p.dir
        if (gap > 0 && gap < 3) pace = Math.min(pace, Math.max(0, other.speed + (gap - 1.08) * 2.4))
      }
      p.bend += ((afraid && stopped ? 1 : 0) - p.bend) * Math.min(1, delta * 5)
      p.speed += clamp(pace - p.speed, -delta * 9, delta * (afraid ? 7.1 : 3.1))
      let distance = p.speed * delta
      if(p.path.deck){
        const a=clamp(p.s+p.dir*(distance+.47),0,p.path.length)
        if(this.ctx.walkSurface?.(p.path.a.x+a*p.path.dx,p.path.a.z+a*p.path.dz)===undefined){
          distance=p.speed=0
          if(p.turn<=0){p.dir*=-1;p.turn=.56}
        }
      }
      p.s += p.dir * distance
      if (p.s <= 0 || p.s >= p.path.length) {
        const node = p.s <= 0 ? p.path.a : p.path.b
        if (distance > 0) {
          const previous = p.path
          exit(p, node, this.random)
          if (previous !== p.path) {
            const index = neighbors.indexOf(p)
            neighbors[index] = neighbors[neighbors.length - 1]
            neighbors.pop()
            this.enter(p)
          }
        }
      }
      const { path, dir } = p
      const yaw = Math.atan2(path.dx * dir, path.dz * dir)
      const angle = yaw - p.yaw
      p.yaw += clamp(angle > Math.PI ? angle - tau : angle < -Math.PI ? angle + tau : angle, -delta * 7, delta * 7)
      if (p.yaw > Math.PI) { p.yaw -= tau; p.oldYaw -= tau }
      if (p.yaw < -Math.PI) { p.yaw += tau; p.oldYaw += tau }
      const side = this.clearance.steer(path, p.s, p.lane * dir * Math.min(1, Math.min(p.s, path.length - p.s) * .65))
      p.x = path.a.x + p.s * path.dx - side * path.dz
      p.z = path.a.z + p.s * path.dz + side * path.dx
      const actor = p.style % 4
      p.phase += distance / (p.height * lerp(walking[actor], running[actor], clamp((p.speed - 1.65) / 1.58, 0, 1)))
      if (p.phase >= 1) { p.phase--; p.oldPhase-- }
    }
  }

  within(x: number, z: number, radius: number, remove: boolean) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || radius < 0) return 0
    let count = 0
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i]
      if (p.rescued || Math.abs(p.x - x) > radius + 4) continue
      const t = this.blend(i), px = lerp(p.oldX, p.x, t), pz = lerp(p.oldZ, p.z, t)
      if ((px - x) ** 2 + (pz - z) ** 2 > radius * radius) continue
      const floor = p.path.deck?this.ctx.walkSurface?.(px,pz):this.ctx.groundDamage?.(px, pz) ?? (this.ctx.localWood&&px>=358&&pz>=153?this.ctx.walkSurface?.(px,pz):undefined) ?? p.path.y
      if (floor===undefined || this.ctx.waterHeight(px, pz) > floor + .08 ||
          (!p.path.deck&&this.ctx.city.waterAt(px, pz)) || this.ctx.city.at(px, pz, 1)) continue
      count++
      if (remove) { p.rescued = true; this.evacuated++ }
    }
    return count
  }
}
