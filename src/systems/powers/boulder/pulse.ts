import type { Context, Disaster } from '../../../core/types'
import { contact } from '../../fracture/load'

export const DROP = 84, REBOUND = 156, ROLL = 186, STOP = 510
const air = [24, 40, 52, 62, 70, 77, 102, 120, 138, 171]

// Work in radii and ticks. The integral of the rolling velocity gives both
// the swept distance and the rotation. Sampling it needs no previous frame.
export function course(tick: number) {
  const a = Math.min(1, Math.max(0, (tick - DROP) / (REBOUND - DROP)))
  const b = Math.min(1, Math.max(0, (tick - REBOUND) / (ROLL - REBOUND)))
  const u = Math.min(1, Math.max(0, (tick - ROLL) / (STOP - ROLL)))
  const lift = tick < DROP ? 6.6 * (1 - (tick / DROP) ** 2)
    : 3.92 * a * (1 - a) + .68 * b * (1 - b)
  const advance = 3.3 * a + 1.25 * b + 2.33 * (STOP - ROLL) / 60 * (u - u ** 3 / 3)
  const rest = Math.max(0, (tick - STOP) / 60)
  // The first impact converts overspin into forward travel. The heavy
  // mass rocks back on its last edge after the centre has stopped moving.
  const spin = 2.96 * (Math.min(tick, DROP) - DROP) / 60 + .23 * a + .07 * b
    + advance + .07 * Math.sin(10 * rest) * Math.exp(-4.7 * rest)
  return { lift, advance, spin, speed: 1 - u * u }
}

// At a water landing, drag takes the horizontal velocity out of the rock.
// Rendering and replay sample the same continuous trajectory without relying
// on how many frames were actually drawn during the plunge.
export function trajectory(tick:number,plunge?:number){
  if(plunge===undefined||tick<plunge)return course(tick)
  const entry=course(plunge)
  const t=(tick-plunge)/60
  const run=plunge===DROP?0:entry.speed*(1-Math.exp(-3*t))*.81
  return {...entry,advance:entry.advance+run,spin:entry.spin+run,lift:0}
}

export function submergence(tick:number,plunge?:number){
  if(plunge===undefined||tick<=plunge)return 0
  const t=(tick-plunge)/60
  // A falling impact enters fast. A rolling entry first loses support.
  const v=plunge===DROP?7.8:plunge<=ROLL?2.9:0
  return Math.min(3,1.57*t+(v-1.57)*(1-Math.exp(-3.1*t))/3.1)
}

export function pulse(ctx: Context, d: Disaster, tick: number): void {
  const { radius: r, dx, dz, strength } = d
  const { lift, advance, speed } = trajectory(tick,d.plunge)
  const x = d.x = d.ox + dx * advance * r
  const z = d.z = d.oz + dz * advance * r
  const impact = tick === DROP || tick === REBOUND || tick === ROLL
  if(d.plunge!==undefined)return
  // A mapped bridge or dry causeway still supports a rolling rock, even
  // where the underlying water polygon continues beneath its deck.
  const supported=impact||tick>ROLL&&tick<=STOP
  const deck=supported?ctx.walkSurface?.(x,z):undefined
  if(supported&&deck===undefined&&ctx.city.waterAt(x,z)
      &&(ctx.pavingHeight?.(x,z)??-1.8)<0&&(ctx.groundDamage?.(x,z)??-1.8)<0){
    d.plunge=tick
    const weight=tick===DROP?1:tick===REBOUND?.85:tick===ROLL?.76:.47+.23*speed
    ctx.emit({kind:'plunge',x,y:-1.8,z,seed:d.seed,tick,size:r*(1.58+1.13*weight),force:weight*strength})
    if(!ctx.frame.reducedMotion)ctx.shake(.31*weight)
    return
  }
  const rolling = tick > ROLL && ((tick <= 456 && (tick - ROLL) % 15 === 0) || tick === 480 || tick === 504)
  if (!impact && !rolling && !air.includes(tick)) return

  const radius = r * (impact ? 1.28 : rolling ? 1.095 : 1.02)
  // A deck can fail synchronously inside hit(). Keep the elevation that
  // launched this bounce even after its support disappears.
  if(impact)d.reboundGrade=deck
  const y = (deck??0) + r * (impact ? .12 : rolling ? .57 : 1 + lift)
  // The falling rock can punch through a roof or clip a tower on a
  // bounce. Never send an air strike through empty sky to street systems.
  if (!impact && !rolling) {
    const touches = ctx.city.nearby(x, z, radius).some(building => {
      if (building.collapsed || building.height < y - radius) return false
      return building.sections.some(s => {
        const vertical = Math.max(0, s.y0-y, y-s.y1)
        if (s.phase !== 'intact' || vertical >= radius) return false
        const horizontal = contact(building, {x, z, radius}, false, s.plan).distance
        return horizontal*horizontal + vertical*vertical < radius*radius
      })
    })
    if (!touches) return
  }
  const energy = tick === DROP ? 2.19 : tick === REBOUND ? 1.52 : tick === ROLL ? 1.19
    : rolling ? .28 + .88 * speed : tick < DROP ? 1.33 : 1.01
  ctx.hit({type: d.type, x, y, z, radius, dx, dz, energy: energy * strength,
    seed: (d.seed ^ Math.imul(tick, 991)) >>> 0})
  if (impact && !ctx.frame.reducedMotion) {
    const c = ctx.camera.position
    const range = Math.hypot(x - c.x, c.y, z - c.z)
    const kick = tick === DROP ? .72 : tick === REBOUND ? .38 : .18
    ctx.shake(Math.min(1, kick * Math.sqrt(strength) * 800 / (600 + range)))
  }
}
