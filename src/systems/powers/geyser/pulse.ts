import type { Context, Disaster } from '../../../core/types'

export const rupture = 9
export const shutoff = 8.4

// Seconds since the pavement gave way. The hammer surge damps out before
// the main loses its supply. Water already in flight retains its launch head.
export function discharge(t: number) {
  if (t < 0 || t >= shutoff) return 0
  const valve = Math.min(1, (shutoff - t) / 3.4)
  return valve * (1 + .13 * Math.exp(-2.4 * t) + .045 * Math.sin(5.1 * t) + .023 * Math.sin(12.3 * t))
}

export function pulse(ctx: Context, d: Disaster, tick: number): void {
  const step = tick - rupture
  if (step < 0 || step > 468 || step % 18 !== 0) return
  const head = discharge(step / 60)
  // One pavement failure, followed by smaller impulses confined to the
  // upwelling. The weak sputter and falling rain do no additional damage.
  ctx.hit({
    type: d.type, x: d.x, y: d.y, z: d.z, dx: d.dx, dz: d.dz,
    radius: d.radius * (step === 0 ? .62 : .16 + .225 * head),
    energy: d.strength * (step === 0 ? .92 : .117 * head),
    seed: (d.seed ^ Math.imul(tick, 991)) >>> 0,
  })
}
