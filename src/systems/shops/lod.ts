import { lerp, saturate } from '../../core/math'
import type { Bay } from './frontage'

// Distances are from the eye to the nearest point of the wall interval,
// including height above the storefront. A wide bay fades as one unit.
export const highRange = { far: 105, fade: 23, near: 41, trim: 9 }
export const lowRange = { far: 72, fade: 15, near: 27, trim: 7 }
type Range = typeof highRange

export function distance(b: Bay, x: number, z: number, ySq: number, far: number) {
  const dx = x - b.x, dz = z - b.z
  const normal = dx * b.nx + dz * b.nz
  const along = Math.max(0, Math.abs(dx * b.nz - dz * b.nx) - b.width / 2)
  const d = Math.sqrt(along * along + normal * normal + ySq)
  // Turn the corner without exposing an abrupt cull of projecting signs.
  // Back-facing bays also give up their budget as they recede behind the wall.
  return d >= far ? d : lerp(d, far, saturate(-normal / 8))
}

function coverage(metres: number, width: number) {
  const t = saturate(metres / width)
  return t * t * (3 - 2 * t)
}

function byDistance(a: Bay, b: Bay) {
  return a.distance - b.distance || a.seed - b.seed
}

/** Rank the small working set, independently of the less frequent city query.
 * The first excluded bay defines the zero-coverage edge on a crowded block.
 * A detail slot frees up simple capacity gradually as the extra trim resolves.
 * This keeps the outer radius continuous even as a near slot changes hands. */
export function select(bays: Bay[], epoch: number, near: number, capacity: number, range: Range) {
  bays.sort(byDistance)
  const detailEnd = Math.min(range.near, bays[near]?.distance ?? Infinity)
  let resolved = 0, detailed = 0
  for (; detailed < near && detailed < bays.length; ++detailed) {
    const bay = bays[detailed]
    if (bay.distance >= detailEnd) break
    bay.trim = coverage(detailEnd - bay.distance, range.trim)
    resolved += bay.trim
  }
  const simple = capacity - near
  const edge = simple + Math.floor(resolved)
  const end = lerp(bays[edge]?.distance ?? range.far,
    bays[edge + 1]?.distance ?? range.far, resolved % 1)
  const width = Math.min(range.fade, end * .32)
  const count = Math.min(bays.length, detailed + simple)
  let i = 0
  for (; i < count; ++i) {
    const bay = bays[i]
    if (bay.distance >= end) break
    bay.close = i < detailed
    bay.coverage = coverage(end - bay.distance, width)
    bay.selected = epoch
  }
  bays.length = i
}
