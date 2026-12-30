import type { Context, Disaster } from '../../../core/types'

export function pulse(ctx: Context, d: Disaster, tick: number): void {
  if (tick !== 1) return
  const { type, x, y, z, radius, strength, dx, dz, seed } = d
  // Even at 1.6x, stay below the .13 threshold for losing a whole shopfront.
  ctx.hit({ type, x, y, z, radius, energy: .075 * strength, seed, dx, dz })
}
