import type { Context, Disaster } from '../../../core/types'
import { count, first, interval, strike, strikeTick } from './track'

export function pulse(ctx: Context, d: Disaster, tick: number): void {
  const i = Math.round((tick - first) / interval)
  if (i < 0 || i >= count || tick !== strikeTick(d, i)) return
  const { hit, giant } = strike(ctx, d, i)
  ctx.hit(hit)
  if (giant && !ctx.frame.reducedMotion) {
    const eye = ctx.camera.position
    const distance = Math.hypot(eye.x - hit.x, eye.y - hit.y, eye.z - hit.z)
    ctx.shake(.115 * Math.sqrt(d.strength) / (1 + distance / 480))
  }
}
