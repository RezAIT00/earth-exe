import type { Builder, Home } from '../homes/contract'
import { porchPlan } from './plan'
import { Joinery } from './joinery'
import { platform } from './deck'
import { portico } from './canopy'
import { rails } from './railings'
import { entry } from './entry'
import { furnishings } from './garden'

/** Add one layer to the residential mesh owned by homes. */
export default function build(g: Builder, h: Home): void {
  const plan = porchPlan(h)
  if (!plan) return
  const part = new Joinery(g, plan)
  platform(part)
  portico(part)
  rails(part)
  entry(part)
  furnishings(part)
}
