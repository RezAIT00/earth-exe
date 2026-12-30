import { clamp, rng, saturate } from '../../core/math'
import type { Context, Frame, Hit, Road } from '../../core/types'
import { impact } from '../streets/fall'
import type { Site } from '../streets/layout'

export const dryTime = 27
export const gravity = 9.81
export function smooth(t: number) {
  const u = saturate(t)
  return u*u*(3-2*u)
}

// The same site and fatigue law as the street prop. Only a mechanical hit
// ruptures the main. The site remains spent after the pressure reaches zero.
export class Main {
  damage = 0
  start = Infinity
  distance = 0
  head = 0
  lifetime = 0
  pitch = 0
  skew = 0
  seed = 0
  readonly sin: number
  readonly cos: number
  curb = 0
  width = 0
  constructor(readonly site: Site) {
    this.sin = Math.sin(site.curbYaw)
    this.cos = Math.cos(site.curbYaw)
  }

  strike(h: Hit, time: number) {
    if (this.start !== Infinity || this.damage>=1) return false
    this.damage = impact(this.site,h,this.damage)
    if (this.damage < 1 || h.type === 'burn') return false
    const random = rng(this.site.seed ^ h.seed)
    this.seed = random()
    this.start = time+.065+.12*random()
    this.lifetime = 22+random()*17
    this.head = 10.8+random()*3.1+Math.min(1.1,h.energy*.46)
    // The broken flange tends to spray out over the roadway.
    this.pitch = .091+.162*random()
    this.skew = (random()-.5)*.26
    return true
  }

  // Recover the offset of this hydrant along the normal of its original
  // road segment. The layout places it 88-104 cm behind the curb.
  locate(roads: Road[]) {
    if (this.curb) return
    const {x,z} = this.site, {sin,cos} = this
    this.curb = .96
    this.width = 8.4
    for (const r of roads) {
      const half = r.width*.5
      for (let i=1; i<r.path.length; i++) {
        const [a,b] = r.path[i-1], [c,d] = r.path[i]
        const along = (x-a)*cos-(z-b)*sin, length = (c-a)*cos-(d-b)*sin
        if (along*length<0 || Math.abs(along)>Math.abs(length) || Math.abs((c-a)*sin+(d-b)*cos)>.001) continue
        const curb = (a-x)*sin+(b-z)*cos-half
        if (curb < .8799 || curb > 1.0401) continue
        this.curb = curb
        this.width = r.width
        return
      }
    }
  }

  // Positive local Z crosses the gutter. Only damaged surfaces override it.
  floor(ctx: Context, x: number, z: number) {
    const scar = ctx.groundDamage?.(x,z)
    if (scar !== undefined) return scar
    const across = (x-this.site.x)*this.sin+(z-this.site.z)*this.cos-this.curb
    return across >= 0 && across < this.width ? .025 : .16
  }

  // The initial hammer pulse settles into a falling pressure head. Velocity
  // varies with sqrt(pressure). Parcels retain the speed at their launch.
  speed(age: number) {
    if (age<0 || age>=this.lifetime) return 0
    const p = age/this.lifetime
    const pulse = 1+.091*Math.exp(-age*2.8)+.027*Math.sin(4.6*age+this.seed*29)
    return this.head*Math.sqrt(1-p)*pulse*smooth((this.lifetime-age)/2.6)
  }
}

// Exact trajectory under gravity and linear drag toward the moving air mass.
// Coherent water entrains little wind, while mist quickly travels with it.
export class Drop {
  x = 0; y = 0; z = 0
  vx = 0; vy = 0; vz = 0
  fly(t: number, vx: number, vy: number, vz: number, drag: number, wind: Frame['wind']) {
    const f = Math.exp(-t*drag), k = (1-f)/drag
    this.x = vx*k+wind.x*(t-k)
    this.z = vz*k+wind.y*(t-k)
    this.y = vy*k-gravity*(t-k)/drag
    this.vx = vx*f+wind.x*(1-f)
    this.vz = vz*f+wind.y*(1-f)
    this.vy = vy*f-gravity*k
    return this
  }
}

export function discharge(main: Main, ctx: Context, age: number) {
  const {x,z} = main.site
  const bed = ctx.groundDamage?.(x,z) ?? .16
  const depth = Math.max(0,ctx.waterHeight(x,z)-bed)
  return {
    bed, speed: main.speed(age),
    air: 1-smooth((depth-.045)/.26),
    wet: smooth(age/1.4)*(1-smooth((age-main.lifetime)/dryTime)),
  }
}

