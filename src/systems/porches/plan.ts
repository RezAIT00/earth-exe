import { clamp, rng } from '../../core/math'
import { Finish as F, type Home } from '../homes/contract'
import { maxWidth } from './setbacks'

export const sides = [-1, 1] as const
export const ground = .156

export function shade(rgb: number, amount: number) {
  const scale = (v: number) => Math.min(255, Math.round((v & 255) * amount))
  return (scale(rgb >> 16) << 16) | (scale(rgb >> 8) << 8) | scale(rgb)
}

type Order = 'craftsman' | 'colonial' | 'prairie' | 'victorian' | 'iron'
type Canopy = 'gable' | 'hip' | 'shed' | 'open'

// Dimensions shared by all three passes. Local X is measured from the door,
// Z from the front wall and Y from grade zero, in metres.
export function porchPlan(h: Home, widthLimit = maxWidth.get(h.seed) ?? Infinity) {
  if (h.garage || h.porchWidth < 1.76 || h.porchDepth < .12 || h.front <= .5) return
  const half = Math.min(h.porchWidth * .5, widthLimit * .5, h.w * .5 - Math.abs(h.doorX) - .07)
  if (half < .88) return
  const random = rng(h.seed ^ 0x633fae)
  const pick = (values: number[]) => values[Math.floor(random() * values.length)]
  const floor = h.foundation - .024
  if (floor < ground + .08) return
  const clearance = h.front - .19
  // A riser at the landing itself counts toward the rise. A thin plot
  // sometimes has room for just the threshold and one short masonry step.
  const count = clamp(Math.round((floor - ground) / .163) - 1, 1, 4)
  const depth = Math.min(h.porchDepth, Math.max(.12, clearance - .32 * count))
  const run = Math.min(.32 * count, clearance - depth - .057)
  const treads = clamp(Math.floor(run / .19), 1, count)
  const riser = (floor - ground) / (treads + 1)
  const brick = h.wall === F.Brick
  const dice = random()
  const style: Order = depth < .74 || half < 1.075 || half < 2.7 && dice < (brick ? .25 : .115) ? 'iron'
    : dice < .38 ? 'craftsman' : dice < .635 ? 'colonial'
    : brick || h.floors === 1 || dice > .87 ? 'prairie' : 'victorian'
  const covered = style !== 'iron'
  const masonry = style === 'craftsman' || style === 'prairie'
  const wood = style === 'victorian' || style === 'craftsman' && !brick || style === 'colonial' && random() < .39
  const cream = h.trim
  const stone = pick([0xb5aa97,0xbdb9ac,0xb6ac99,0xc6bead,0xb9b3a6])
  const earth = brick ? h.paint : pick([0x9b604b,0x935745,0xa27255,0x805444,0x985b46])
  const timber = pick([0x896349,0x835644,0x98745d,0x746054,0x8c644a,0x706056])
  const dark = pick([0x302f2b,0x393935,0x292a29,0x443d35])
  const rail = style === 'iron' ? dark : style === 'prairie' ? h.accent : cream
  const stained = style === 'prairie' || style === 'craftsman' && random() < .44
  const post = stained ? timber : cream
  const base = style === 'iron' && !brick ? F.Concrete
    : masonry && !brick && random() < .59 ? F.Stone : F.Brick
  const baseColor = base === F.Brick ? earth : stone

  const roofHalf = Math.min(half + (style === 'prairie' ? .26 : .175), h.w / 2 - Math.abs(h.doorX) - .026)
  const reach = Math.min(clearance - .025, depth + (masonry ? .257 : .178))
  // A front gable has room to tie in below the house ridge. A side ridge or
  // a hip on a one-storey house leaves only the gap below the main cornice.
  const lowEave = h.floors === 1 && (h.roof !== 'gable' || Math.abs(h.doorX) + roofHalf > h.w * .385)
  const spring = h.foundation + (lowEave ? 2.495 : 2.49 + .085 * random())
  const head = spring - .242
  const limit = lowEave ? h.eave - .185 : h.foundation + h.floorHeight + (h.floors > 1 ? -.05 : .414)
  const peakRoom = limit - spring
  const canopy: Canopy = !covered ? 'open'
    : peakRoom > .30 && style !== 'prairie' && roofHalf < 3.2 && random() < (style === 'colonial' ? .94 : .72) ? 'gable'
    : roofHalf > reach + .13 && (style === 'prairie' || random() < .52) ? 'hip' : 'shed'
  const rise = Math.min(peakRoom, canopy === 'gable' ? roofHalf * (.32 + .17 * random())
    : reach * (.155 + .157 * random()))
  const axis = Math.max(.929,half - (masonry ? .216 : .153))
  const line = depth - (masonry ? .207 : .149)
  const pier = Math.min(.376, 2 * (axis - .803), 2 * (half - axis - .019))
  const inner = .992
  const span = axis - inner
  const divisions = Math.max(1, Math.ceil(span / 3.11))
  const posts = covered && axis > 2.65 ? divisions + 1 : 1
  const postStep = span / divisions
  const iron = !covered || style === 'colonial' && random() < .26
  const guard = style === 'iron' || floor > .717 || !masonry || random() < .67
  return { h, half, floor, depth, run, treads, riser, style, masonry, wood, cream, stone, earth,
    timber, dark, rail, stained, post, base, baseColor, roofHalf, reach, spring, head, canopy, rise,
    axis, line, pier, inner, span, posts, postStep, iron, guard }
}
export type Porch = NonNullable<ReturnType<typeof porchPlan>>
