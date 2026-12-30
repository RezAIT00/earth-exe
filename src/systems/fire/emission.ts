import { Matrix4, Vector3 } from 'three'
import { clamp, rng, saturate } from '../../core/math'
import type { Building, Context, Frame, Hit, Section, SimEvent } from '../../core/types'
import { moduleSize, ring, styleKey } from '../facades/geometry'
import { bayCount, measured, packLayer } from '../facades/layout'
import { BLAST_HIGH, BLAST_LOW, DUST, EMBER, FLAME, Particles, SMOKE, WISP, smooth } from './particles'

const tau = 2*Math.PI
type Collision = Extract<SimEvent, {kind: 'vehicle'}>
type Fracture = Extract<SimEvent, {s: Section}>

function sparks(fx: Particles, random: () => number, count: number,
                x: number, y: number, z: number, speed: number, size: number) {
  for (let i = 0; i < count; i++) {
    const coal = random() < .36, a = tau*random()
    const s = speed*(coal ? .08+.27*random() : .34+.79*random())
    const p = fx.embers.add(EMBER,random(),x,y,z,size*(.56+random()),
      (coal ? 1.72 : .53)+random()*1.42,random()*(coal ? .21 : .075))
    p.vx = s*Math.sin(a); p.vz = s*Math.cos(a)
    p.vy = speed*(.22+.8*random())
    p.drag = coal ? 1.91+random() : .64+.89*random()
    p.buoyancy = coal ? 2.6+random()*3.4 : -9.8/p.drag
    p.wind = coal ? .84 : .22
    p.heat = (coal ? 1.2 : 1.54)+.41*random(); p.cool = p.life*1.29
  }
}

// A short, bright pressure pulse drives an uneven skirt out along the surface.
// Secondary gas rises through breaches in the cooler, opaque outer layer.
export function explode(fx: Particles, hit: Hit, low: boolean) {
  const random = rng(hit.seed), {x,y,z} = hit
  const r = clamp(hit.radius*(.313+.063*Math.sqrt(hit.energy)),6,168)
  const vents = low ? 6 : 13, lobes = (low ? BLAST_LOW : BLAST_HIGH)-vents
  const offset = random()*tau
  for (let i = 0; i < lobes; i++) {
    const core = i < 3, rising = i >= lobes*.62
    const a = offset+2.39996*i+random()*.73
    const ridge = .5+.32*Math.sin(a*3+offset)+.18*Math.sin(5*a)
    const outer = !core && !rising
    const push = core ? .11+random()*.15 : rising ? .14+.38*random() : .36+.49*ridge+.36*random()
    const delay = core ? 0 : rising ? .24+random()*1.26 : .015+random()*.22
    const radius = r*(core ? .64+.28*random() : .3+.28*random()+.17*ridge)
    const p = fx.impact.add(SMOKE,random(),x,y+r*.055,z,radius,
      (rising ? 9.2 : 6.41)+random()*5.33,delay)
    p.drag = core ? 6.8 : rising ? 1.47+random() : 2.62+random()*1.79
    p.growth = core ? 16.8 : rising ? 2.1+random()*1.61 : 4.1+random()*3.5
    p.vx = Math.cos(a)*r*push*p.drag
    p.vz = Math.sin(a)*r*push*p.drag
    p.vy = r*p.drag*(core ? .21+.18*random() : rising ? .38+.7*ridge+.34*random() : .05+.42*ridge)
    p.buoyancy = (r*.14+3.6)*(rising ? 1.24+.85*random() : .47+.87*random())
    const charred = outer && ridge<.41
    p.heat = core ? 2.09 : charred ? .44+.62*random() : rising ? 1.54+.24*random() : 1.29+.51*random()
    p.cool = core ? 1.19+.67*random() : rising ? 2.58+random()*1.51 : 1.24+random()*2.16
    p.aspect = outer ? .55+.47*ridge+.23*random() : .92+.61*random()
    p.spin *= outer ? .41 : .78
    p.angle *= outer ? .36 : .74
    p.density = .91+.33*random(); p.wind = .84+random()*.63
  }
  for (let i = 0; i < vents; i++) {
    const a = random()*tau, d = r*(.24+random()*.59)
    const late = i >= vents*.55
    const p = fx.impact.add(FLAME,random(),x+Math.cos(a)*d,y+r*.09,z+Math.sin(a)*d,
      r*(.17+.17*random()),.87+random()*1.08,late ? .89+random()*1.64 : .04+random()*.69)
    p.vx = Math.cos(a)*r*.56; p.vz = Math.sin(a)*r*.56
    p.vy = r*(.34+random()*.41); p.buoyancy = 4+r*.1
    p.growth = 5.7; p.drag = 2.3; p.wind = .46
    p.aspect = 1.11+random()*.61; p.angle *= .71; p.spin *= .49
    p.heat = 1.27+random()*.35; p.cool = p.life*1.31
  }
  sparks(fx,random,low ? 16 : 37,x,y+r*.03,z,2.17*r,r*.0074)

  // Sample a decelerating fragment's trajectory. Hot tips lead the smoke,
  // which carries a fraction of their momentum before peeling into the wind.
  const jets = low ? 4 : 9, samples = low ? 4 : 6
  for (let j=0; j<jets; j++) {
    const a = offset+2.39996*j+random()*.81, dx = Math.cos(a), dz = Math.sin(a)
    const speed = r*(1.96+random()*2.43), rise = r*(.78+random()*2.62)
    const lag = random()*.17, width = r*(.055+random()*.068)
    const hot = random()<.61, drag = 1.54+random()*.43
    for (let k=0; k<samples; k++) {
      const f = (k+random()*.48)/samples, t = .098+.68*f
      const travel = (1-Math.exp(-t*drag))/drag
      const tail = speed*travel, altitude = rise*travel-9.8*(t-travel)/drag
      const p = fx.trails.add(k%3===1 ? WISP : SMOKE,random(),
        x+dx*tail,y+altitude,z+dz*tail,width*(1.68-.97*f),
        (2.61+random()*1.98)*(1-.39*f),lag+t)
      const drift = .29*(1-travel*drag)
      p.vx = dx*speed*drift; p.vz = dz*speed*drift
      p.vy = rise*drift+3; p.buoyancy = 2.1+random()*3.8
      p.growth = 7.4; p.aspect = 1.72+random()*1.09; p.aligned = true
      p.drag = 1.9; p.angle *= .16; p.density = .76-.37*f
      p.heat = hot ? .74+.52*f : .24; p.cool = .39+.53*random()
      p.radiation = hot ? .82 : .19
      const spread = k===0 ? 0 : random()-.5
      const spark = fx.embers.add(EMBER,random(),x,y+.018*r,z,
        r*(k===0 ? .016 : .007+random()*.006),1.23+random()*.91,lag+.04*f)
      spark.vx = speed*(dx-.16*spread*dz); spark.vz = speed*(dz+.16*spread*dx)
      spark.vy = rise*(1+spread*.31)
      spark.drag = drag+.25*f; spark.buoyancy = -9.8/spark.drag
      spark.wind = .16; spark.heat = hot ? 1.86 : 1.31; spark.cool = spark.life*1.16
    }
  }
}

export function vehicle(fx: Particles, e: Collision, low: boolean) {
  const random = rng(e.seed), force = clamp(e.force,.18,1.8)
  const r = 1.12+2.04*force
  const count = low ? 4 : 8
  for (let i = 0; i < count; i++) {
    const a = random()*tau, d = r*random()
    const late = i >= count*.6
    const p = fx.vehicles.add(late ? FLAME : SMOKE,random(),e.x,e.y+.42,e.z,
      r*(.51+.58*random()),late ? 1.61 : 4.3+random()*2.2, i===0 ? 0 : random()*(late ? .65 : .15))
    p.vx = d*Math.sin(a)*1.92; p.vz = d*Math.cos(a)*1.92
    p.vy = r*(.73+1.4*random()); p.buoyancy = late ? 1.2 : 3.5
    p.growth = late ? 4 : 8
    p.drag = 2.7; p.aspect = late ? 1.92 : 1.19
    p.heat = .93+.45*random()+.14*force
    p.cool = late ? 1.81 : .69+random()*1.42
    if (late) { p.angle *= .38; p.spin *= .48; p.wind = .23 }
    else { p.radiation = .67; p.density = .85 }
  }
  sparks(fx,random,low ? 6 : 16,e.x,e.y+.58,e.z,6+9*force,.094)
}

const inverse = new Matrix4(), seam = new Vector3()
export function concrete(fx: Particles, e: Fracture, low: boolean, remaining: number) {
  const random = rng(e.seed ^ (e.kind==='settle' ? 0x8472 : 0xa387))
  const ground = e.kind === 'settle', force = clamp(e.force,.2,1.65)
  const r = clamp(Math.sqrt(e.b.w*e.b.d)*.34,5,23)*(.71+force*.37)
  const count = Math.min(remaining,ground ? low ? 9 : 16 : low ? 5 : 9)
  const angle = random()*tau
  if (!ground) seam.set(e.x,e.y,e.z).applyMatrix4(inverse.copy(e.s.matrix).invert())
  for (let i = 0; i < count; i++) {
    const a = angle + tau*(i+random()*.92)/count
    const dx = Math.cos(a), dz = Math.sin(a)
    const delayed = i >= count*.59, thick = !delayed && i%3 === 0
    const d = ground ? r*(.16+random()*.83) : r*.29*random()
    const radius = r*(ground ? 1.34 : .91)*(.68+.73*random())*(delayed ? .73 : 1)
    const delay = i===0 ? 0 : delayed ? .23+random()*(ground ? .84 : 1.2) : random()*.16
    const p = fx.dust.add(DUST,random(),e.x+d*dx,e.y+.12*radius,e.z+d*dz,
      radius,(ground ? 4.7 : 3.36)+random()*2.11,delay)
    if (!ground && delayed) p.attach(e.s,seam)
    const velocity = (.64+random())*(7+12*force)*(delayed ? .36 : ground ? 1.67 : 1)
    p.vx = dx*velocity; p.vz = dz*velocity
    p.vy = delayed && !ground ? -4-11*random() : (thick ? 8.4 : 2.4)*random()+force*2.14+(delayed ? 5.3 : 0)
    p.buoyancy = ground ? .69+random()*1.51 : -.84+random()*1.43
    p.aspect = delayed ? 1.09+.78*random() : thick ? .87 : .31+.19*random()
    p.drag = delayed ? .85 : 1.31+.54*random()
    p.growth = 2.13+random()*3.1; p.angle *= .21; p.spin *= .41
    p.wind = delayed ? .93 : .41
    p.density = (delayed ? .58 : ground ? .84 : .69)*(.76+random()*.42)
    p.floor = Math.min(e.y,0)
    p.radiation = .51*e.s.heat
  }
  return count
}

class Source {
  section?: Section
  local = new Vector3()
  normal = new Vector3()
  second = new Vector3()
  sideNormal = new Vector3()
  hasSecond = false
  next = 0
  tick = 0
  age = 0
  sootAt = 0
  sparkAt = 0
  sideAt = 0
  scale = 1
  neighbor = 0
}

// Find the actual impacted edge on a setback or podium. A propagated fire may
// have no glass event. In that case choose an edge weighted by perimeter length.
function vent(b: Building, s: Section, source: Source, contacts: Float32Array) {
  const random = rng(b.seed ^ Math.imul(s.id+1,0x81a9b))
  // Match the facade's survey simplification, winding and actual glass bounds.
  // Several claddings have nonuniform windows within a repeated texture.
  const outline = ring(s.plan ?? b.outline)
  const id = s.id*4, hit = contacts[id+3] > 0
  let length = 0
  for (let i = 0, j = outline.length-1; i < outline.length; j=i++) {
    const a = outline[j], c = outline[i]
    length += Math.hypot(c[0]-a[0],c[1]-a[1])
  }
  const {level,levels} = moduleSize(b)
  const packed = packLayer(styleKey(b)), layer = Math.floor(packed/16)
  const bay = packed%16, modern = layer===4 || layer===6 || layer===7
  const [xs,ys] = measured[layer]
  const along = (col: number) => col+(modern ? .5 : xs[col%xs.length].center)
  const base = b.sections[0].y0
  const height = (row: number) => base+(row+(modern ? .5 : ys[row%ys.length].center))*level
  let offset = length*random(), best = Infinity
  source.local.set(b.x,s.y1,b.z)
  source.normal.set(0,1,0)
  source.hasSecond = false
  source.neighbor = 0
  source.scale = clamp(bay*.61,1.1,2.3)
  const floorY = hit ? contacts[id+1] : s.y0+(.24+.59*random())*(s.y1-s.y0)
  const row = clamp(clamp(Math.floor((floorY-base)/level),Math.ceil((s.y0-base)/level-.48),
    Math.floor((s.y1-base)/level-.48)),0,levels-1)
  const windowY = clamp(height(row),s.y0+.26,s.y1-.19)
  for (let i = 0, j = outline.length-1; i < outline.length; j=i++) {
    const a = outline[j], c = outline[i]
    const dx = c[0]-a[0], dz = c[1]-a[1], l = Math.hypot(dx,dz)
    if (l<.005) continue
    const tx = dx/l, tz = dz/l
    const hx = contacts[id]-a[0], hz = contacts[id+2]-a[1]
    const u = hit ? clamp(hx*tx+hz*tz,0,l) : offset
    offset -= l
    const cost = hit ? (tx*u-hx)**2+(tz*u-hz)**2+Math.max(0,1.3-l) : u>=0 && u<=l ? 0 : Infinity
    if (cost >= best) continue
    best = cost
    const cols = bayCount(l,packed), width = l/cols
    const col = Math.min(cols-1,Math.floor(u/width))
    const center = along(col)*width
    source.normal.set(tz,0,-tx)
    source.local.set(a[0]+center*tx,windowY,a[1]+center*tz).addScaledVector(source.normal,.22)
    source.neighbor = cols<2 ? 0 : along(col+(center<l*.5 ? 1 : -1))*width-center
  }
  if (hit && s.index===b.sections.length-1 && floorY>=s.y1-.1 && best>1.6) {
    source.local.set(contacts[id],s.y1+.18,contacts[id+2])
    source.normal.set(0,1,0)
    source.neighbor = 0
    return
  }
  // An adjacent wall can vent the same compartment. Pick a different face
  // near the damaged opening, avoiding tiny bevels and interior lot returns.
  best = Infinity
  for (let i = 0, j = outline.length-1; i < outline.length; j=i++) {
    const a = outline[j], c = outline[i]
    const dx = c[0]-a[0], dz = c[1]-a[1], l = Math.hypot(dx,dz)
    if (l<Math.max(3.8,1.51*bay)) continue
    const tx = dx/l, tz = dz/l
    if (Math.abs(source.normal.x*tz-source.normal.z*tx)>.69) continue
    const hx = source.local.x-a[0], hz = source.local.z-a[1]
    const width = l/bayCount(l,packed)
    const u = clamp(tx*hx+tz*hz,width*.66,l-width*.66)
    const d2 = (tx*u-hx)**2+(tz*u-hz)**2
    if (d2>=best || d2>26**2) continue
    best = d2
    const center = along(Math.floor(u/width))*width
    const h = height(row+1)<s.y1-.76 ? height(row+1) : windowY
    source.sideNormal.set(tz,0,-tx)
    source.second.set(a[0]+center*tx,h,a[1]+center*tz).addScaledVector(source.sideNormal,.21)
    source.hasSecond = true
  }
}

// A few hot pockets remain beneath the head of the cloud. Their gas stretches
// into a wind-sheared stem while the distinct luminous vents stay on the rubble.
class Pocket {
  age = 0; life = 0; seed = 0; next = 0; tick = 0
  sootAt = 0; sparkAt = 0
  x = 0; z = 0; size = 0
}

// Unequal flame-front pulses, with a separate phase for every opening.
function flare(time: number, seed: number) {
  const phase = (seed&1023)*.006136
  return smooth(.34+.41*Math.sin(time*(3.1+phase*.36)+phase)+.38*Math.sin(time*7.3-phase*2.73))
}

export class Fires {
  private readonly sources: Source[]
  private readonly pockets: Pocket[]
  private pocketCursor = 0
  private readonly current = { x:0,z:0 }
  private readonly contacts: Float32Array
  private readonly scores: Float32Array
  private readonly heat: Float32Array
  private readonly peak: Float32Array
  private readonly cooling: Float32Array
  private readonly candidates: number[] = []
  private readonly point = new Vector3()
  private readonly normal = new Vector3()
  private refresh = 0

  constructor(private readonly ctx: Context, private readonly low: boolean) {
    this.sources = Array.from({length:low ? 20 : 57},() => new Source())
    this.pockets = Array.from({length:low ? 6 : 16},() => new Pocket())
    const n = ctx.city.sections.length
    this.scores = new Float32Array(n)
    this.contacts = new Float32Array(4*n)
    this.heat = new Float32Array(n)
    this.peak = new Float32Array(n)
    this.cooling = new Float32Array(n)
  }

  clear() {
    this.refresh = this.pocketCursor = 0
    this.contacts.fill(0)
    this.peak.fill(0)
    this.cooling.fill(0)
    this.heat.fill(0)
    for (const source of this.sources) source.section = undefined
    for (const pocket of this.pockets) pocket.life = 0
  }

  mark(e: Fracture) {
    if (e.s.phase !== 'intact') return
    const id = e.s.id*4
    this.contacts[id] = e.x; this.contacts[id+1] = e.y; this.contacts[id+2] = e.z
    this.contacts[id+3] = 1
    for (const source of this.sources) {
      if (source.section === e.s) vent(e.b,e.s,source,this.contacts)
    }
  }

  ignite(h: Hit) {
    this.refresh = 0
    const blast=h.type==='atomic'
    if (!blast&&this.ctx.city.waterAt(h.x,h.z)) return
    const random = rng(h.seed ^ 0x8f31), count = blast ? (this.low?6:14) : this.low ? 2 : 4
    const scale = clamp(h.reach??h.radius,32,blast?840:360)
    for (let i=0; i<count; i++) {
      const a = i*tau/count+random()*.97
      const d = scale*(blast?.118+.469*random()**1.36:.24+.17*random())
      const x = h.x+Math.cos(a)*d, z = h.z+Math.sin(a)*d
      if (this.ctx.city.waterAt(x,z)) continue
      const pocket = this.pockets[this.pocketCursor]
      this.pocketCursor = (this.pocketCursor+1)%this.pockets.length
      pocket.x = x; pocket.z = z; pocket.seed = h.seed^(i*6419)
      // A few banks of rubble reignite well after the pressure front.
      // Delays and lifetimes come from the replay seed, never wall time.
      pocket.size = blast?scale*(.004+.012*random()**1.7):scale*(.029+.029*random())
      pocket.age = blast?-d/173-1.21-random()**2*12:-.27-random()*.72-Math.max(0,h.y)/343
      pocket.life = blast?24+random()*25:12.3+random()*6.8
      pocket.next = pocket.tick = pocket.sootAt = pocket.sparkAt = 0
    }
  }

  private updatePockets(fx: Particles, frame: Frame) {
    for (const a of this.pockets) {
      if (!a.life) continue
      a.age += frame.dt
      if (a.age>=a.life) { a.life = 0; continue }
      if (a.age<a.next) continue
      const tick = a.tick++, random = rng(a.seed^Math.imul(2671,tick+1))
      const surge = flare(a.age*.71,a.seed)
      const delay = Math.max(0,frame.dt+a.next-a.age)
      a.next += (.13+random()*.12)*(1.2-.39*surge)*(this.low ? 1.23 : 1)
      const t = a.age/a.life, q = 1-smooth((t-.23)/.69)
      const r = a.size*(.73+.27*q)
      const x = a.x+(random()-.5)*1.64*r, z = a.z+(random()-.5)*1.33*r
      const floor = this.ctx.groundDamage?.(x,z) ?? 0
      if ((this.ctx.floodFlow?.(a.x,a.z,this.current)??0)>.41) { a.life=0;continue }
      if (floor< -1.3 || this.ctx.city.waterAt(x,z)) continue
      if (q>.07) {
        const p = fx.vents.add(FLAME,random(),x,floor+.24*r,z,
          r*(.58+.56*random()+.26*surge),.78+random()*.52,delay)
        p.growth = 8.4; p.angle *= .35; p.spin *= .51; p.wind = .24
        p.vy = r*(.36+.46*surge); p.buoyancy = 1.51+r*.38
        p.aspect = 1.25+.59*random()+.51*surge
        p.heat = .91+.49*q+.24*surge; p.cool = p.life*1.38
        p.density = (.71+.33*surge)*smooth(q*2.7); p.floor = floor
      }
      if (a.age >= a.sootAt) {
        a.sootAt = a.age+(.24+.23*random())*(this.low ? 1.27 : 1)
        const wisp = tick>0 && random()<.21+.22*(1-q)
        const p = fx.vents.add(wisp ? WISP : SMOKE,random(),x,floor+r*.61,z,
          r*(2.09+random()*1.32),7.26+random()*2.85,delay)
        p.vy = r*(.83+q*.86); p.buoyancy = (7.1+random()*4.3)*(1+.57*q)
        p.wind = 1.09+random()*.56
        p.angle *= .42; p.spin *= .54; p.aspect = 1.29+.51*random(); p.aligned = wisp
        p.growth = .46+.51*random(); p.drag = .61+random()*.23
        p.heat = q*(.59+.34*surge); p.cool = 1.26+random()*.53
        p.density = (.53+.41*q)*(1-smooth((t-.68)/.32)); p.radiation = q; p.floor = floor
      }
      if (q>.14 && a.age >= a.sparkAt) {
        a.sparkAt = a.age+.41+random()*.98
        sparks(fx,random,this.low ? 3 : 5,x,floor+r*.42,z,r*(1.33+surge),.09+.026*r)
      }
    }
  }

  rescan() { this.refresh = 0 }

  private select(time: number) {
    const {camera,city} = this.ctx
    const {candidates,scores,sources,point} = this
    const m = camera.matrixWorldInverse.elements
    const projection = camera.projectionMatrix.elements
    candidates.length = 0
    for (const s of city.sections) {
      if (s.phase === 'gone') continue
      const id = s.id
      // Preserve a cooling tail on the crushed, still-visible section. This
      // changes only the visual emission, never the structural heat.
      if (s.phase==='falling' || s.phase==='settled') this.peak[id] = Math.max(this.peak[id],s.heat)
      let q = s.heat
      if (s.phase==='settled' && this.peak[id]>.29) {
        if (this.cooling[id]===0) this.cooling[id] = time+7+this.peak[id]*6
        q = Math.max(q,.74*this.peak[id]*smooth((this.cooling[id]-time)/11))
      }
      this.heat[id] = q
      if (q<.083) continue
      const b = city.buildings[s.buildingId]
      point.set(b.x,s.y1,b.z).applyMatrix4(s.matrix)
      const z = -(m[2]*point.x+m[6]*point.y+m[10]*point.z+m[14])
      const x = m[0]*point.x+m[4]*point.y+m[8]*point.z+m[12]
      const y = m[1]*point.x+m[5]*point.y+m[9]*point.z+m[13]
      const margin = 48+.5*b.w
      const visible = Math.abs(x)<z/projection[0]+margin && Math.abs(y)<z/projection[5]+margin
      const distanceSq = camera.position.distanceToSquared(point)
      scores[id] = (.12+q)*(visible ? 1 : .14)/(18000+distanceSq)
      candidates.push(id)
    }
    candidates.sort((a,b) => scores[b]-scores[a])
    candidates.length = Math.min(candidates.length,sources.length)
    for (const source of sources) {
      if (!source.section) continue
      const i = candidates.indexOf(source.section.id)
      if (i < 0) source.section = undefined
      else candidates[i] = -1
    }
    let cursor = 0
    for (const id of candidates) {
      if (id < 0) continue
      while (sources[cursor].section) cursor++
      const source = sources[cursor++], s = city.sections[id], b = city.buildings[s.buildingId]
      source.section = s
      source.next = source.tick = source.age = 0
      source.sootAt = source.sideAt = source.sparkAt = 0
      vent(b,s,source,this.contacts)
    }
  }

  update(fx: Particles, frame: Frame) {
    if (frame.dt <= 0 || frame.mode === 'globe') return
    this.updatePockets(fx,frame)
    this.refresh -= frame.dt
    if (this.refresh <= 0) {
      this.select(frame.time)
      this.refresh = .21
    }
    for (const source of this.sources) {
      const s = source.section
      if (!s || s.phase === 'gone' || this.heat[s.id]<.076) continue
      source.age += frame.dt
      source.next -= frame.dt
      if (source.next > 0) continue
      const tick = source.tick++
      const random = rng(Math.imul(s.id+3,0x712bcd)^Math.imul(tick+7,0x137ba))
      const q = saturate(this.heat[s.id])
      const surge = flare(source.age,Math.imul(s.id+5,751))
      const pos = this.point.copy(source.local).applyMatrix4(s.matrix)
      const normal = this.normal.copy(source.normal).transformDirection(s.matrix)
      const nearby = pos.distanceToSquared(this.ctx.camera.position) < (this.low ? 58**2 : 152**2)
      const rubble = s.phase==='settled'
      const floor = rubble ? this.ctx.groundDamage?.(pos.x,pos.z) ?? 0 : 0
      if (rubble && (floor< -1.3 || pos.y< -1.1 || this.ctx.city.waterAt(pos.x,pos.z) ||
        (this.ctx.floodFlow?.(pos.x,pos.z,this.current)??0)>Math.max(.48,pos.y-floor))) continue
      const r = source.scale*(.67+.68*q)*(rubble ? 1.83 : 1.)
      const delay = Math.max(0,frame.dt+source.next)
      const interval = (.114+.08*random())*(1.36-.39*q-.21*surge)*(nearby ? .71 : 1.28)
      source.next = Math.max(0,source.next+interval)
      const side = (random()-.5)*.58*r
      const x = pos.x-side*normal.z, z = pos.z+side*normal.x
      const y = Math.max(floor+.13,pos.y)
      if (q>.14) {
        // A hot jet first travels out through the broken bay, then turns up.
        const adjacent = nearby && s.phase==='intact' && source.neighbor && q>.53 && (tick===0 || random()<.21+.29*surge)
        const tongues = adjacent ? 2 : 1
        for (let i=0; i<tongues; i++) {
          const offset = i*source.neighbor
          const p = fx.plumes.add(FLAME,random(),x-normal.z*offset,y+.09*r,z+normal.x*offset,
            r*(.67+.46*random()+.18*surge)*(i ? .73 : 1),.52+random()*.35+.14*surge,delay)
          p.attach(s,source.local)
          p.angle *= .27; p.spin *= .49; p.aspect = 1.41+random()*.61+.59*surge
          p.growth = 13.6; p.drag = 3.41; p.wind = .13
          const speed = (rubble ? .36 : 1)*r*(1.26+.61*random()+.73*surge)
          p.vx = normal.x*speed; p.vz = normal.z*speed
          p.vy = .48+r*.32; p.buoyancy = 1.67+r*(1.03+.74*surge)
          p.heat = .99+.41*q+.19*surge+random()*.11; p.cool = p.life*1.46
          p.density = (.46+.49*smooth((q-.14)*2.4))*smooth((q-.14)*8); p.floor = floor
        }
        if (source.age >= source.sparkAt) {
          source.sparkAt = source.age+(.47+.72*random())*(1.21-.63*surge)
          sparks(fx,random,tick===0 ? 5 : nearby ? 3 : 2,x,y+.33*r,z,4+q*7,.069+.026*q)
        }
      }
      if (source.age >= source.sootAt) {
        source.sootAt = source.age+(.22+.19*random())*(nearby ? .94 : 1.29)*(this.low ? 1.21 : 1)
        const wisp = tick>0 && random()<.19+.17*(1-q)
        const p = fx.plumes.add(wisp ? WISP : SMOKE,random(),x,y+.54*r,z,
          r*(2.14+random()*1.48),6.1+random()*2.45,delay)
        const speed = (rubble ? .63 : 1)*(2.38+r+.96*surge)
        p.vx = normal.x*speed; p.vz = normal.z*speed
        p.vy = 3.8+r*(.73+.49*surge); p.buoyancy = 4.27+random()*2.5+1.76*q
        p.drag = .72+random()*.42; p.growth = .54+random()*.48
        p.heat = q*(.47+random()*.37); p.cool = .86+random()*.79
        p.density = (.42+.55*q)*smooth(q*6.1); p.radiation = .89*q; p.floor = floor
        p.aligned = wisp; p.aspect = 1.19+random()*.62; p.wind = 1.08+.37*random()
        p.angle *= .36
      }
      if (nearby && s.phase==='intact' && q>.26) {
        // Fast tongues bridge the gap between each successive parcel and its
        // sill. Their direction starts normal to the wall, then bends upward.
        const sideJet = source.hasSecond && tick>0 && random()<.43
        if (sideJet) {
          pos.copy(source.second).applyMatrix4(s.matrix)
          normal.copy(source.sideNormal).transformDirection(s.matrix)
        }
        const jet = fx.vents.add(FLAME,random(),pos.x,pos.y,pos.z,
          r*(sideJet ? .79 : .56)*(1+.23*surge),(sideJet ? .67 : .39)+.13*random(),delay)
        jet.attach(s,sideJet ? source.second : source.local)
        jet.vx = normal.x*r*2.21; jet.vz = normal.z*r*2.21
        jet.vy = .36; jet.buoyancy = r*(1.51+.54*surge); jet.drag = 4.1
        jet.heat = 1.12+.41*q+.13*surge; jet.growth = 17.2; jet.cool = jet.life*1.47
        jet.aligned = true; jet.wind = .08; jet.angle *= .16
        jet.aspect = 1.29+.57*random(); jet.density = .34+.53*q
        if (sideJet && source.age>=source.sideAt) {
          source.sideAt = source.age+.36+.29*random()
          const soot = fx.vents.add(SMOKE,random(),pos.x,pos.y+.56,pos.z,r*(1.74+random()),4.8+random()*1.4,delay)
          soot.vx = normal.x*r*2.38; soot.vz = normal.z*r*2.38
          soot.vy = 3.27; soot.buoyancy = 4.65; soot.wind = .62; soot.drag = .8
          soot.growth = 1.42; soot.aspect = 1.61; soot.density = .24+.56*q
          soot.heat = .51*q; soot.cool = .91; soot.radiation = .63*q
          soot.aligned = true; soot.angle *= .24
        }
      }
    }
  }
}
