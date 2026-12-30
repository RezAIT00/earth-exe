import type { Context, Disaster } from '../../../core/types'
import { saturate } from '../../../core/math'

export const bandTicks = 6
export const lastTick = 144

// The visual front uses this same curve between the 24 sampled radii.
export function frontFraction(tick: number) {
  const t = saturate(tick / lastTick)
  return t * (1 + .54 * (1 - t))
}

export function pulse(ctx: Context, d: Disaster, tick: number): void {
  if (tick < bandTicks || tick > lastTick || tick % bandTicks !== 0) return
  // The annuli tile the disk. Use the full reach for radial falloff, even
  // while the front is close to the origin.
  const {type, x, y, z, dx, dz, seed} = d
  ctx.hit({type, x, y, z, dx, dz, seed,
    eventId: d.id, reach: d.radius, innerRadius: d.radius * frontFraction(tick - bandTicks),
    radius: d.radius * frontFraction(tick), energy: 3.6 * d.strength})
}
