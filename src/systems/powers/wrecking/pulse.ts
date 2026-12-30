import type { Context, Disaster } from '../../../core/types'
import { BLOWS, target } from './swing'

const energy = [.82, .98, 1.18]

export function pulse(ctx: Context, d: Disaster, tick: number): void {
  const i = BLOWS.findIndex(t => t === tick)
  if (i === -1) return
  const { dx, dz } = target(d, ctx.city)
  ctx.hit({
    type: d.type, x: d.ox, y: d.y, z: d.oz, radius: d.radius,
    energy: energy[i] * d.strength, dx, dz, seed: (d.seed ^ Math.imul(tick, 991)) >>> 0,
  })
}
