import { contains } from '../../../core/city'
import { clamp, rng } from '../../../core/math'
import type { Context, Disaster, Hit, Section } from '../../../core/types'

export const count = 27, first = 67, interval = 19
const middle = (count - 1) / 2
const halfPass = middle * interval
export const sweepSpeed = .64 * 60 / halfPass

export function strikeSeed(d: Disaster, i: number) {
  return (d.seed ^ Math.imul(i + 1, 0x9e3779b9)) >>> 0
}

export function strikeTick(d: Disaster, i: number) {
  return first + i * interval + (i === middle ? 0 : strikeSeed(d, i) % 11 - 5)
}

// A diagonal pass across the view. The gust front and the large stones
// advance together, passing through the cursor halfway along the track.
export function bearing(d: Disaster) {
  const side = d.seed & 1 ? .8 : -.8
  return { dx: .6 * d.dx - side * d.dz, dz: .6 * d.dz + side * d.dx }
}

export function along(d: Disaster, seconds: number) {
  return d.radius * .64 * clamp((seconds * 60 - first - halfPass) / halfPass, -1, 1)
}

export interface Surface {
  y: number
  roof?: Section
  water: boolean
}

export function surface(ctx: Context, x: number, z: number): Surface {
  let roof: Section | undefined
  // Include elevated buildings and the exposed lower terraces of stepped
  // towers, even when several mapped footprints overlap at the same point.
  for (const b of ctx.city.nearby(x, z, 0)) {
    if (b.collapsed || !contains(x, z, b.outline)) continue
    for (let i = b.sections.length - 1; i >= 0; --i) {
      const s = b.sections[i]
      if (roof && roof.y1 >= s.y1) break
      if (s.phase === 'intact' && (!s.plan || contains(x, z, s.plan))) {
        roof = s
        break
      }
    }
  }
  if (roof) return { y: roof.y1, roof, water: false }
  const ground = ctx.groundDamage?.(x, z) ?? ctx.walkSurface?.(x, z) ?? ctx.soilHeight?.(x, z)
  const water = ground === undefined && ctx.city.waterAt(x, z)
  return { y: ground ?? (water ? ctx.waterHeight(x, z) : .12), water }
}

// Choose the column by its permanent footprint, then resolve its current
// support separately. Losing a roof in flight must never move a hit sideways.
export function strike(ctx: Context, d: Disaster, i: number) {
  const tick = strikeTick(d, i), seed = strikeSeed(d, i), random = rng(seed)
  const { dx, dz } = bearing(d)
  const reach = along(d, tick / 60), giant = i % 4 === 1
  const mass = random(), scale = d.radius / 163
  let x = d.ox, z = d.oz
  if (i !== middle) {
    const preferRoof = giant || i % 3 === 0
    for (let trial = 0; trial < (giant ? 10 : 4); ++trial) {
      const a = reach + (random() - .5) * d.radius * .18
      const b = (random() - .5) * d.radius * .63
      x = d.ox + dx * a - dz * b
      z = d.oz + dz * a + dx * b
      const covered = ctx.city.nearby(x, z, 0).some(building => contains(x, z, building.outline))
      if (covered === preferRoof) break
    }
  }
  const site = surface(ctx, x, z)
  const hit: Hit = {
    type: d.type, x, y: site.y, z, dx, dz, seed,
    energy: (giant ? .82 + .30 * mass : .23 + .15 * mass) * d.strength,
    radius: (giant ? 16 + 6 * mass : 8 + 3 * mass) * scale,
  }
  const size = (giant ? 3.35 + 1.48 * mass : 1.04 + .68 * mass) * Math.sqrt(scale)
  return { tick, hit, size, giant, site }
}
