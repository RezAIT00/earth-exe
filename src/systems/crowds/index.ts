import type { Context, System } from '../../core/types'
import { Residents } from './people'
import { crowdRenderer } from './render'

export interface CrowdSystem extends System {
  /** Residents still in the district, including those sheltering off camera. */
  readonly available: number
  /** Running total of successful rescues since creation or reset. */
  readonly evacuated: number
  /** Survivors on dry, accessible ground in this horizontal circle, in metres. */
  availableWithin(x: number, z: number, radius: number): number
  /** Remove and count those survivors once, even across overlapping calls. */
  evacuate(x: number, z: number, radius: number): number
}

export default function create(ctx: Context): CrowdSystem {
  const residents = new Residents(ctx)
  const view = crowdRenderer(ctx, residents)
  return {
    get available() { return residents.available },
    get evacuated() { return residents.evacuated },
    availableWithin: (x, z, radius) => residents.within(x, z, radius, false),
    evacuate: (x, z, radius) => residents.within(x, z, radius, true),
    step: dt => residents.step(dt),
    onEvent: e => residents.event(e),
    update: view.draw,
    dispose: view.dispose,
  }
}
