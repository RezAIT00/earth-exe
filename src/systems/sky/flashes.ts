import { Color, MathUtils, PointLight, Vector3 } from 'three'
import type { Context, Frame, SimEvent } from '../../core/types'

const plasma = new Color(1, .365, .113)
const beam = new Color(.72, .84, 1)
const core = new Color(1, .655, .299)
const bolt = new Color(.57, .74, 1)
const fire = new Color(1, .22, .044)

// Fixed light count even when idle. Zero intensity costs far less than
// recompiling the city's materials on the first lightning strike.
export function createFlashes(ctx: Context, low: boolean) {
  const lights = Array.from({ length: low ? 1 : 2 }, () => {
    const light = new PointLight(0xffffff, 0, 1, 2)
    light.name = 'Impact light'
    light.position.y = -1000
    ctx.root.add(light)
    return light
  })
  ctx.impactLights = lights
  const scores = new Float32Array(lights.length)
  const eye = new Vector3()
  const point = new Vector3()
  const events = Array.from({ length: 12 }, () => ({
    x: 0, y: 0, z: 0, start: -Infinity, radius: 0, strength: 0, color: fire,
  }))
  let next = 0

  function queue(x: number, y: number, z: number, radius: number, strength: number, color: Color) {
    const e = events[next]
    next = (next + 1) % events.length
    e.x = x
    e.y = y
    e.z = z
    e.start = ctx.frame.time
    e.color = color
    e.strength = MathUtils.clamp(strength, .15, 1.6)
    e.radius = radius
  }

  function onEvent(event: SimEvent) {
    if (event.kind === 'ui' && event.action === 'reset') {
      for (const e of events) e.start = -Infinity
      for (const light of lights) light.intensity = 0
      return
    }
    if (event.kind === 'vehicle') {
      queue(event.x, event.y, event.z, 14, event.force, fire)
    } else if (event.kind === 'break' && event.s.heat > .42) {
      queue(event.x, event.y, event.z, 34, event.s.heat, fire)
    }
    if (event.kind !== 'hit') return
    const h = event.hit
    if (h.energy <= 0 || h.radius <= 0) return
    if (h.type !== 'burn' && h.type !== 'meteor' && h.type !== 'lightning') return
    // The timeline handles the three lightning strokes and meteor impact.
    // Also accept isolated hits that have no corresponding disaster.
    if (h.type !== 'burn') {
      for (const d of ctx.frame.disasters) {
        if (d.type === h.type && Math.hypot(h.x - d.x, h.z - d.z) < d.radius) return
      }
    }
    if (h.type === 'burn') {
      queue(h.x, h.y, h.z, MathUtils.clamp(h.radius * 2.1, 14, 56), h.energy * 3, fire)
    } else {
      queue(h.x, h.y, h.z, h.radius * 1.25, h.energy, h.type === 'meteor' ? plasma : bolt)
    }
  }

  function offer(x: number, y: number, z: number, radius: number, power: number, color: Color) {
    if (power < .002 || radius <= 0) return
    point.set(x, y + radius * (color === bolt ? .4 : .22), z)
    const distanceSq = eye.distanceToSquared(point)
    const intensity = radius * radius * power
    const score = intensity / (radius * radius + distanceSq)
    if (score < .00012) return
    let index = 0
    for (let i = 0; i < lights.length; i++) {
      // Coalesce repeated burn events at the same window or intersection.
      if (scores[i] > 0 && point.distanceToSquared(lights[i].position) < .04 * radius * radius) {
        index = i
        break
      }
      if (scores[i] < scores[index]) index = i
    }
    if (score <= scores[index]) return
    const light = lights[index]
    scores[index] = score
    light.position.copy(point)
    light.color.copy(color)
    light.intensity = intensity
    light.distance = radius
  }

  function update(frame: Frame) {
    ctx.camera.getWorldPosition(eye)
    scores.fill(0)
    for (const light of lights) light.intensity = 0
    const gain = frame.reducedMotion ? .23 : 1
    for (const d of frame.disasters) {
      if (d.type === 'meteor') {
        const t = d.age - 1.55
        // The short flash outruns the expanding plume. As soon as gas
        // volumes fill the footprint, their own light supplies the tail.
        const power = t < 0 ? .63 * Math.exp(7 * t) :
          3.61 * Math.exp(-7.6 * t)+.51*Math.exp(-2.87*t)
        offer(d.x, d.y+Math.min(85,20+36*Math.max(0,t)), d.z, d.radius * 1.66, gain * d.strength * power, plasma)
      } else if(d.type==='atomic'){
        const t=d.age
        const pulse=(1-Math.exp(-t*28))*(4.4*Math.exp(-3.1*t)+.61*Math.exp(-.86*t))
        offer(d.x,d.y+d.radius*.065,d.z,d.radius*1.39,gain*pulse*d.strength,core)
      } else if(d.type==='laser' && d.age>.16&&d.age<5.47) {
        const power=MathUtils.smoothstep(d.age,.16,.29)*(1-MathUtils.smoothstep(d.age,5.33,5.47))
        offer(d.x,d.y-4,d.z,d.radius*2.3,gain*power*1.75,beam)
      } else if(d.type==='volcano'||d.type==='ignite') {
        const t=d.age,vent=d.type==='volcano'
        const grow=MathUtils.smoothstep(t,.06,vent?1.65:.68)
        const power=grow*(1-MathUtils.smoothstep(t,d.duration*.58,d.duration))*(.95+.05*Math.sin(t*11.7))
        offer(d.x,d.y-(vent?1:2),d.z,d.radius*(vent?.94:.8),gain*power*(vent?.77:.26),fire)
      } else if (d.type === 'lightning' && d.age >= .15) {
        const stroke = frame.reducedMotion || d.age < .42 ? .15 : d.age < .86 ? .42 : .86
        const power = 4.8 * Math.exp((stroke - d.age) * (frame.reducedMotion ? 4 : 18))
        offer(d.x, d.y, d.z, d.radius * 1.5, gain * d.strength * power, bolt)
      }
    }
    for (const e of events) {
      const t = frame.time - e.start
      if (t < 0 || t > 2) continue
      const power = e.color === fire ? .46 * Math.exp(-2.6 * t) :
        e.color === bolt ? 4.8 * Math.exp(-18 * t) : 2.25 * Math.exp(-3.8 * t)
      offer(e.x, e.y, e.z, e.radius, power * gain * e.strength, e.color)
    }
  }

  return {
    update, onEvent,
    dispose() {
      if (ctx.impactLights === lights) delete ctx.impactLights
      for (const light of lights) {
        light.removeFromParent()
        light.dispose()
      }
    },
  }
}
