import { clamp, rng } from '../../core/math'
import type { Context, Frame, Hit, System } from '../../core/types'
import { concrete, explode, Fires, vehicle } from './emission'
import { DUST, Particles, smooth } from './particles'
import { createBatches } from './render'
import { flashover } from './flashover'

class Wave {
  active = false
  x = 0; y = 0; z = 0; water = false
  radius = 0; age = 0; duration = 0; power = 0; phase = 0
  seed = 0; swept = 0

  start(ctx: Context, hit: Hit) {
    this.x = hit.x; this.z = hit.z
    this.water = ctx.city.waterAt(hit.x,hit.z)
    this.y = this.water ? ctx.waterHeight(hit.x,hit.z)+.32 : .28
    const height = Math.max(0,hit.y-this.y)
    this.age = -height/343
    this.radius = clamp(hit.radius*1.46, 15, 580)
    this.power = clamp(.52+.38*hit.energy,.36,1.2) / (1+height/this.radius)
    this.duration = .59+this.radius/275
    this.seed = hit.seed
    this.phase = rng(this.seed)()*6.28
    this.swept = 0
    this.active = true
  }

  update(frame: Frame, fx: Particles, low: boolean, out: Float32Array, index: number) {
    if (!this.active) return false
    this.age += frame.dt
    if (this.age >= this.duration) {
      this.active = false
      return false
    }
    if (this.age <= 0 || frame.mode === 'globe') return false
    const t = this.age/this.duration
    const radius = this.radius*t*(1.85-.85*t)
    const fade = this.power*(1-smooth((t-.22)/.78))
    const width = Math.min(.56*radius, .22*this.radius)
    const i = 8*index
    out[i] = this.x; out[i+1] = this.y; out[i+2] = this.z; out[i+3] = radius
    out[i+4] = width; out[i+5] = fade; out[i+6] = this.phase; out[i+7] = this.water ? 1 : 0
    // Leave a wind-driven wake at the points crossed by the ground wave.
    if (!this.water) {
      const num = low ? 13 : 29
      while (this.swept < num && (.16+.61*this.swept/num)*this.radius <= radius) {
        const n = this.swept++
        const random = rng(this.seed ^ Math.imul(n+17,0x1b83d))
        const a = this.phase+2.39996*n+random()*.45
        const dx = Math.sin(a), dz = Math.cos(a)
        const r = this.radius*(.16+.61*n/num)
        const size = this.radius*(.157+.116*random())
        const p = fx.wake.add(DUST,random(),this.x+dx*r,size*.032,this.z+dz*r,size,1.95+random()*2.3)
        p.vx = dx*size*.51; p.vz = dz*size*.51
        p.vy = size*.089; p.buoyancy = .71; p.drag = 1.62
        p.growth = 1.67+random()*2.3; p.density = (.17+random()*.161)*fade
        p.aspect = .21+.17*random(); p.angle *= .19; p.spin *= .23
      }
    }
    return fade > .001
  }
}

export default function create(ctx: Context): System {
  const low = ctx.tier === 'low' || ctx.mobile
  const fx = new Particles(low), sources = new Fires(ctx,low)
  const waves = Array.from({length: low ? 3 : 8}, () => new Wave())
  const batches = createBatches(ctx.root,low,fx.capacity,waves.length)
  const structures=flashover(ctx)
  const dustLimit = low ? 109 : 274, vehicleLimit = low ? 9 : 19
  let waveCursor = 0, dust = dustLimit, cars = vehicleLimit
  // Pulverised earth follows the propagating rupture, even when the
  // earthquake crosses an open street without touching a building.
  ctx.faultDust=vent=>{
    if(dust<1)return
    dust--
    const {x,y,z,dx,dz,seed,size}=vent
    const random=rng(seed),v=(random()-.5)*size*1.47
    const p=fx.dust.add(DUST,random(),x,y+.23,z,2.1+size*(.76+random()*.87),1.41+random()*2.04)
    p.vx=dx*v; p.vz=dz*v; p.vy=1.25+random()*size*.51
    p.aspect=.29+.25*random(); p.drag=1.76; p.density=.29+.28*random()
    p.buoyancy=.47; p.angle*=.29; p.growth=2.27+random()*1.47
  }
  function clear() {
    fx.clear()
    ctx.fireTransfer?.clear()
    sources.clear()
    for (const wave of waves) wave.active = false
    waveCursor = 0
    dust = dustLimit
    cars = vehicleLimit
    batches.puffs.upload(0)
    batches.fronts.upload(0)
  }
  return {
    onEvent(e) {
      structures.onEvent?.(e)
      if (e.kind === 'ui' && e.action === 'reset') {
        clear()
      } else if (e.kind === 'hit' && e.hit.type === 'meteor') {
        const h = e.hit
        if (h.energy <= 0 || h.radius <= 0 || !Number.isFinite(h.x+h.y+h.z+h.energy+h.radius)) return
        sources.ignite(h)
        explode(fx,h,low)
        waves[waveCursor].start(ctx,h)
        waveCursor = (waveCursor+1)%waves.length
      } else if (e.kind === 'hit' && (e.hit.type === 'lightning' || e.hit.type === 'burn' || e.hit.type==='ignite' ||
          e.hit.type==='volcano'||e.hit.type==='atomic'||e.hit.type==='laser')) {
        if(e.hit.type==='atomic'&&!e.hit.innerRadius)sources.ignite(e.hit)
        sources.rescan()
      } else if (e.kind === 'glass') {
        sources.mark(e)
      } else if (e.kind === 'vehicle' && cars >= 1) {
        vehicle(fx,e,low)
        cars--
      } else if ((e.kind === 'break' || e.kind === 'settle') && dust >= 1) {
        dust -= concrete(fx,e,low,Math.floor(dust))
      }
    },
    update(frame) {
      // Rate limit only new bursts. Already airborne effects retain their tails.
      dust = Math.min(dustLimit,dust+frame.dt*dustLimit*.71)
      cars = Math.min(vehicleLimit,cars+frame.dt*vehicleLimit*.43)
      batches.light(frame)
      sources.update(fx,frame)
      structures.update?.(frame)
      let count = 0
      for (const wave of waves) {
        if (wave.update(frame,fx,low,batches.fronts.array,count)) count++
      }
      batches.fronts.upload(count)
      batches.puffs.upload(fx.project(ctx.camera,frame,batches.puffs.array))
      ctx.fireTransfer?.sample(fx,ctx.camera.position,frame)
    },
    dispose() {
      clear()
      ctx.faultDust=undefined
      structures.dispose()
      batches.dispose()
    },
  }
}
