import { contains } from '../../../core/city'
import type { Context, Disaster, Section } from '../../../core/types'

export const FIRST = 12, INTERVAL = 14, LAST = FIRST + 22 * INTERVAL

// Use one travel distance for damage, the cut and the ejecta.
export function distance(d: Disaster, tick: number) {
  return (tick - FIRST) / INTERVAL * (.48 * d.radius)
}

// A podium can be exposed either by the surveyed setback or by a previous
// cut. For decals, recover the section at the recorded elevation even when
// this very strike has just put it in motion.
export function roof(ctx: Context, x: number, z: number, recordedY?: number) {
  let top: Section | undefined
  for (const b of ctx.city.nearby(x, z, 0)) {
    if (recordedY === undefined && b.collapsed) continue
    for (let i = b.sections.length - 1; i >= 0; i--) {
      const s = b.sections[i]
      if (top && s.y1 <= top.y1) break
      if (recordedY === undefined ? s.phase !== 'intact' : s.y1 !== recordedY) continue
      if (contains(x, z, s.plan ?? b.outline)) {
        top = s
        break
      }
    }
  }
  return top
}

export function pulse(ctx: Context, d: Disaster, tick: number): void {
  if (tick < FIRST || tick > LAST) return
  const { dx, dz, radius, strength } = d
  const travel = distance(d, tick)
  const x = d.x = d.ox + dx * travel
  const z = d.z = d.oz + dz * travel
  // Keep the original pick (including a facade partway up a tower) through
  // the first hit. Thereafter a vertical cut encounters the topmost skin.
  if (tick !== FIRST) {
    d.y = roof(ctx, x, z)?.y1 ?? ctx.groundDamage?.(x, z) ?? ctx.walkSurface?.(x, z)
      ?? ctx.soilHeight?.(x, z) ?? (ctx.city.waterAt(x, z) ? ctx.waterHeight(x, z) : 0)
  }
  if ((tick - FIRST) % INTERVAL !== 0) return
  // Slightly overlapping thermal footprints keep a street pulse from
  // taking out the next tower's foundations well ahead of the beam.
  ctx.hit({ type: d.type, x, y: d.y, z, radius: .40 * radius, dx, dz,
    energy: (tick === FIRST ? 1.36 : 1.17) * strength,
    seed: (d.seed ^ Math.imul(tick, 991)) >>> 0 })
}
