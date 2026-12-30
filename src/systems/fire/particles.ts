import type { PerspectiveCamera, Vector3 } from 'three'
import { clamp, rng, saturate } from '../../core/math'
import type { Frame, Section } from '../../core/types'

export const SMOKE = 0, DUST = 1, FLAME = 2, EMBER = 3, WISP = 4
export const BLAST_LOW = 22, BLAST_HIGH = 43

export function smooth(t: number) {
  t = saturate(t)
  return t*t*(3-2*t)
}

// Continuous gusts shared by neighbouring parcels. Advect the gas with the
// field rather than wobbling its centre around a straight trajectory.
const sequence = rng(0x57a89b)
const noise = Float32Array.from({length:256},() => 2*sequence()-1)
function gust(t: number) {
  const i = Math.floor(t), f = t-i
  const a = noise[i&255]
  return a+(noise[(i+1)&255]-a)*f*f*(3-2*f)
}

class Puff {
  x = 0; y = 0; z = 0
  vx = 0; vy = 0; vz = 0
  drag = 0; buoyancy = 0; wind = 1
  kind = 0; seed = 0; size = 0; aspect = 0; spin = 0; angle = 0
  age = 0; life = 0; growth = 0; heat = 0; cool = 0; density = 0
  floor = 0; radiation = 0; aligned = false
  shadow = 1; bounce = 0; shear = 0; bound = 0
  // Cached draw data, reused across projections and both sorts.
  depth = 0; width = 0; height = 0; roll = 0; opacity = 0; temperature = 0
  coverage = 0; priority = 0
  section?: Section
  private lx = 0; private ly = 0; private lz = 0
  private ax = 0; private ay = 0; private az = 0

  // A flame follows its sill through a collapse. Dust only follows the
  // fracture until it is released. Save the local point before a vent moves.
  attach(s: Section, point: Vector3) {
    this.section = s
    this.lx = point.x; this.ly = point.y; this.lz = point.z
    this.follow(true)
  }

  follow(initial = false) {
    const m = this.section!.matrix.elements
    const x = m[0]*this.lx + m[4]*this.ly + m[8]*this.lz + m[12]
    const y = m[1]*this.lx + m[5]*this.ly + m[9]*this.lz + m[13]
    const z = m[2]*this.lx + m[6]*this.ly + m[10]*this.lz + m[14]
    if (!initial) {
      this.x += x-this.ax; this.y += y-this.ay; this.z += z-this.az
    }
    this.ax = x; this.ay = y; this.az = z
  }
}

// Separate rings reserve capacity for impacts even in a city-wide collapse.
export class Pool {
  readonly items: Puff[]
  private cursor = 0
  constructor(capacity: number, readonly weight: number, private readonly recycle = false) {
    this.items = Array.from({length: capacity}, () => new Puff())
  }

  add(kind: number, seed: number, x: number, y: number, z: number,
      size: number, life: number, delay = 0) {
    let p = this.items[this.cursor]
    // Mixed rings contain both short flashes and long smoke trails. Prefer
    // free or fading slots in a fixed sample, keeping impact clusters intact.
    if (this.recycle && p.life > 0) {
      for (let i = 1; i <= 12; i++) {
        const q = this.items[(this.cursor+31*i)%this.items.length]
        if (q.life <= 0) { p = q; break }
        if (q.age*p.life > p.age*q.life) p = q
      }
    }
    this.cursor = (this.cursor+1)%this.items.length
    p.kind = kind; p.seed = seed
    p.x = x; p.y = y; p.z = z
    p.vx = p.vy = p.vz = 0
    p.size = size; p.life = life; p.age = -delay
    p.drag = 1.3; p.buoyancy = 2; p.wind = .94
    p.aspect = 1; p.spin = (seed-.5)*.67; p.angle = (seed-.5)*1.28
    p.growth = 1; p.heat = 0; p.cool = 1; p.density = .94
    p.floor = p.radiation = p.bound = 0
    p.aligned = false; p.section = undefined
    return p
  }

  clear() {
    for (const p of this.items) { p.life = 0; p.section = undefined }
    this.cursor = 0
  }
}

function advance(p: Puff, frame: Frame, time: number) {
  if (p.life <= 0) return false
  p.age += frame.dt
  if (p.age >= p.life) {
    p.life = 0; p.section = undefined
    return false
  }
  if (p.section && frame.dt > 0) {
    if (p.section.phase !== 'gone') p.follow()
    if (p.section.phase === 'gone' || (p.kind === DUST && p.age >= 0)) p.section = undefined
  }
  if (p.age < 0) return false
  const dt = Math.min(frame.dt,p.age)
  if (dt > 0) {
    // Exact exponential approach to the moving air mass, including travel
    // during the step. The wind can change while a column is still rising.
    const k = (1-Math.exp(-p.drag*dt))/p.drag
    let wx = frame.wind.x*p.wind, wz = frame.wind.y*p.wind, rise = p.buoyancy
    const age = p.age-.5*dt
    if (p.kind === SMOKE || p.kind === WISP) {
      // The fast, hot column entrains air before it yields to the wind.
      // Intersect two broad travelling gusts with finer local fluctuations.
      const mix = smooth(age*.48), cool = smooth(age/p.life)
      const a = gust(.059*p.x+.041*p.z+.104*p.y-.92*time)
      const b = gust(.037*p.x-.066*p.z-.087*p.y+1.13*time+53)
      const eddy = gust(83*p.seed+age*1.67)
      const strength = (.82+Math.min(8,.29*p.size))*(.43+.57*mix)
      const wind = (.63+.37*mix)*(1+.18*b)
      wx = wx*wind+strength*(a+.68*eddy)
      wz = wz*wind+strength*(b-.53*eddy)
      rise *= (1-.61*cool)*(1+.23*a-.14*b+.2*eddy)
    } else if (p.kind === FLAME || (p.kind === EMBER && rise > 0)) {
      const flick = gust(71*p.seed+age*5.2)
      const lift = gust(.24*p.x-.21*p.z+.33*p.y-3.7*time)
      const spread = Math.min(5,.46+p.size)*smooth(age*4)
      wx += spread*(lift+.71*flick)
      wz += spread*(.86*flick-.57*lift)
      rise *= 1+.27*lift+.17*flick
    } else if (p.kind === DUST) {
      const roll = gust(.081*p.x+.072*p.z-1.07*time)
      const turn = Math.min(p.size*.23,3)*roll
      wx += turn; wz -= turn*.67
      rise += .67*turn - smooth(age/p.life)*1.25
    }
    p.x += wx*dt + (p.vx-wx)*k
    p.y += rise*dt + (p.vy-rise)*k
    p.z += wz*dt + (p.vz-wz)*k
    p.vx += (wx-p.vx)*k*p.drag
    p.vy += (rise-p.vy)*k*p.drag
    p.vz += (wz-p.vz)*k*p.drag
  }
  return true
}

const byPriority = (a: Puff,b: Puff) => b.priority-a.priority
const byDepth = (a: Puff,b: Puff) => b.depth-a.depth

export class Particles {
  readonly impact: Pool
  readonly trails: Pool
  readonly vents: Pool
  readonly wake: Pool
  readonly vehicles: Pool
  readonly dust: Pool
  readonly plumes: Pool
  readonly embers: Pool
  readonly capacity: number
  private readonly pools: Pool[]
  private readonly visible: Puff[] = []
  private readonly budget: number
  private readonly cluster: number
  private time = 0

  constructor(low: boolean) {
    // Eight active disasters can hit in the same simulation tick.
    this.cluster = low ? BLAST_LOW : BLAST_HIGH
    this.impact = new Pool(8*this.cluster, 1.28)
    this.trails = new Pool(low ? 8*16 : 8*54, 1.05)
    this.vents = new Pool(low ? 178 : 456, 1.12, true)
    this.wake = new Pool(low ? 3*13 : 8*29, .52)
    this.vehicles = new Pool(low ? 76 : 216, .93, true)
    this.dust = new Pool(low ? 310 : 840, .76, true)
    this.plumes = new Pool(low ? 396 : 1152, 1, true)
    this.embers = new Pool(low ? 235 : 680, 1.7, true)
    this.pools = [this.impact,this.trails,this.vents,this.wake,this.vehicles,this.dust,this.plumes,this.embers]
    this.capacity = this.pools.reduce((sum,p) => sum+p.items.length,0)
    this.budget = low ? 3.25 : 6.25
  }

  clear() {
    this.time = 0
    for (const pool of this.pools) pool.clear()
    this.visible.length = 0
  }

  // Approximate the optical depth from one lobe to the sun through the rest
  // of its cloud. Adjacent hot gas scatters orange light onto the soot.
  // Work stays bounded per blast, regardless of how many city sections burn.
  private shadowClouds(frame: Frame, camera: PerspectiveCamera) {
    const items = this.impact.items, n = this.cluster
    const {x:sx,y:sy,z:sz} = frame.sun
    const view = camera.matrixWorldInverse.elements
    for (let start = 0; start < items.length; start += n) {
      for (let j = start; j < start+n; j++) {
        const p = items[j]
        if (p.bound === 0 || p.kind === FLAME) continue
        let depth = 0, glow = 0, opening = 0
        for (let k = start; k < start+n; k++) {
          const q = items[k]
          if (j === k || q.bound === 0) continue
          const dx = q.x-p.x, dy = q.y-p.y, dz = q.z-p.z
          const along = dx*sx+dy*sy+dz*sz
          const dist2 = dx*dx+dy*dy+dz*dz
          const radius = q.bound+p.bound*.37
          const radius2 = radius*radius
          const thick = 1-(dist2-along*along)/radius2
          if (thick>0 && along>0 && q.kind===SMOKE) depth += thick*thick*Math.min(1,along/radius)
          if (q.temperature>.3) glow += q.temperature*radius2/(radius2+dist2*1.81)
          // A hot updraft piercing the cold skin must show through gradually.
          // Open the cooler lobe as their depths converge, before the two
          // transparent instances swap draw order under camera motion.
          if (q.kind===SMOKE && q.temperature>Math.max(.78,p.temperature)) {
            const span = p.bound+q.bound
            const gap = Math.abs(dx*view[2]+dy*view[6]+dz*view[10])
            if (gap < .31*span && dist2 < span*span) {
              const overlap = smooth(1.6*(1-dist2/(span*span)))*smooth(2*q.bound/q.size)
              const hot = smooth((q.temperature-.78)*1.96)*smooth((q.temperature-p.temperature)*1.81)
              opening = Math.max(opening,hot*overlap*smooth(1-gap/(.31*span)))
            }
          }
        }
        p.shadow = .11+.89*Math.exp(-1.04*depth)
        p.bounce += Math.min(1.36,.22*glow)
        p.opacity *= 1-.91*opening
      }
    }
  }

  project(camera: PerspectiveCamera, frame: Frame, output: Float32Array) {
    const {visible,budget} = this
    visible.length = 0
    const m = camera.matrixWorldInverse.elements
    const px = camera.projectionMatrix.elements[0], py = camera.projectionMatrix.elements[5]
    const up = Math.sqrt(m[4]*m[4]+m[5]*m[5])
    this.time += frame.dt
    let area = 0, active = false
    for (const pool of this.pools) {
      for (const p of pool.items) {
        p.bound = 0
        if (!advance(p, frame, this.time-.5*frame.dt)) continue
        active = true
        if (frame.mode === 'globe') continue
        const ember = p.kind === EMBER, flame = p.kind === FLAME
        const soot = p.kind === SMOKE || p.kind === WISP
        const fraction = p.age/p.life
        const flutter = flame || ember ? gust(169*p.seed+p.age*(ember ? 12 : 6.8)) : 0
        p.temperature = p.heat*(1-smooth((p.age/p.cool-.12)/.88))*(1+.085*flutter)
        p.shadow = 1
        p.bounce = p.radiation*(1-smooth(p.age/Math.min(3.8,p.life)))
        if (pool===this.impact) p.bound = .75*p.size*(1-Math.exp(-p.growth*p.age))*
          (1-smooth((p.age/p.life-.53)/.47))
        const z = -(m[2]*p.x+m[6]*p.y+m[10]*p.z+m[14])
        if (z <= camera.near || z >= camera.far) continue
        // Once pressure equalises, entrainment keeps broadening the cloud.
        // Flames instead stretch and pinch out as they exhaust their fuel.
        let size = ember ? p.size : p.size*(1-.81*Math.exp(-p.age*p.growth))
        if (soot) size *= 1+fraction*(.23+.22*p.seed)
        if (flame) size *= (1+.085*flutter)*(1-.36*smooth(fraction))
        const scale = z/py
        const threshold = scale*(ember ? .00007 : .0013)
        if (size < threshold) continue
        let w = size, h = size*(1+(p.aspect-1)*up)
        let roll = p.angle+p.spin*p.age/(1+.45*p.age)
        let alpha = p.density * smooth(size/threshold-1)
        if (soot) alpha *= 1-.42*smooth(fraction)
        if (p.kind===DUST && p.aspect<.7) {
          // Sheet jets lose their horizontal coherence as they entrain air.
          // Preserve their thin fronts initially, then swell and disperse.
          const mix=smooth(Math.min(1,p.age*(.67+.39*p.seed)))
          h+=(size*(.77+.21*p.seed)-h)*up*mix
          roll*=1-.47*mix
          alpha*=1-.49*mix
        }
        if (flame) h *= .84+.47*smooth(fraction*1.8)
        if (ember || p.aligned) {
          const dx = m[0]*p.vx+m[4]*p.vy+m[8]*p.vz
          const dy = m[1]*p.vx+m[5]*p.vy+m[9]*p.vz
          const speed = Math.sqrt(dx*dx+dy*dy)
          if (ember) {
            roll = Math.atan2(-dx,dy)
            w = Math.max(w,.0025*scale)
            alpha *= Math.min(1,2.2*size/w)*(.88+.32*flutter)
            h = Math.min(11*w,w+speed*.023)
          } else {
            // Near head-on flow the projected velocity can reverse in a
            // single frame. Ease back to vertical and shorten the trail.
            const factor = speed/Math.sqrt(p.vx*p.vx+p.vy*p.vy+p.vz*p.vz+.01)
            const stretch = factor*(flame ? 1 : 1-.54*smooth(fraction))
            roll += Math.atan2(-dx,Math.max(.7,dy))*smooth(factor*2.6)*(flame ? .74 : .81)
            h = w*(1+(p.aspect-1)*stretch)
          }
        }
        const r = Math.max(w,h)
        const x = m[0]*p.x+m[4]*p.y+m[8]*p.z+m[12]
        const y = m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13]
        if (Math.abs(x) > z/px+1.1*r || Math.abs(y) > scale+1.1*r) continue
        // Feather a near pass instead of covering the lens with a giant quad.
        alpha *= smooth((z-camera.near)/(.96*r))
        const fade = flame ? .31 : ember ? .42 : .5
        alpha *= 1-smooth((fraction-fade)/(1-fade))
        alpha *= smooth(p.age*(ember ? 54 : Math.max(6,p.growth*2.5)))
        if (alpha < .008) continue
        p.depth = z; p.width = w; p.height = h; p.roll = roll; p.opacity = alpha
        p.shear = clamp((m[0]*p.vx+m[4]*p.vy+m[8]*p.vz)/(w*2.7+5)+.16*flutter,-.6,.6)
        // Approximate the projected area of the octagon, allowing for roll.
        p.coverage = Math.min(1,.87*px*py*w*h/(z*z))
        p.opacity *= 1-.42*smooth((p.coverage-.13)/.81)
        area += p.coverage
        p.priority = pool.weight + .52*p.seed + .4*alpha + .58*p.temperature - .38*p.coverage
        visible.push(p)
      }
    }
    if (!active) this.time = 0
    this.shadowClouds(frame,camera)
    if (area > budget*.73) {
      // Deterministic importance order. Fade out the last quarter of the
      // allocation so the shell thins gradually on a rapid camera approach.
      visible.sort(byPriority)
      let used = 0, count = 0
      for (const p of visible) {
        if (used+p.coverage > budget) continue
        used += p.coverage
        p.opacity *= 1-smooth((used/budget-.73)/.27)
        if (p.opacity > .007) visible[count++] = p
      }
      visible.length = count
    }
    visible.sort(byDepth)
    let i = 0
    for (const p of visible) {
      const flame = p.kind === FLAME
      const age = p.age/p.life
      const start = flame ? (p.seed<.5 ? 32 : 40) : p.kind===WISP ? 24 : 8*Math.floor(3*p.seed)
      const phase = flame ? age : (1.85*age-.85*age*age)
      output[i++] = p.x; output[i++] = p.y; output[i++] = p.z; output[i++] = p.width
      output[i++] = p.height; output[i++] = p.roll; output[i++] = p.opacity; output[i++] = p.kind
      output[i++] = p.temperature
      output[i++] = start+clamp(phase*6.25+.71*p.seed,0,6.99)
      output[i++] = p.age*(flame ? 3.5+1.65*p.seed : .59+.67*p.seed)
      output[i++] = p.seed
      output[i++] = p.shadow; output[i++] = p.bounce; output[i++] = p.shear; output[i++] = p.floor
    }
    return visible.length
  }
}
