import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { contains, prepareCity } from '../../src/core/city'
import { Director } from '../../src/core/disasters'
import type { Building, Context, Disaster, Footprint, Frame, Hit, Section, SimEvent, Tier } from '../../src/core/types'
import fracture from '../../src/systems/fracture'

export function block(x = 0, z = 0, height = 105, w = 24, d = 20): Footprint {
  return { height, outline: [
    [x - w / 2, z - d / 2], [x + w / 2, z - d / 2],
    [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]
  ] }
}

export function field(type: 'tornado' | 'singularity', x: number, y: number, z: number): Disaster {
  return { type, x, y, z, radius: type === 'tornado' ? 155 : 310, seed: 9,
    age: 0, duration: type === 'tornado' ? 18 : 10, strength: 1, dx: 1, dz: 0, ox: x, oz: z, id: 13 }
}

export function center(b: Building, s: Section) {
  return new Vector3(b.x, (s.y0 + s.y1) / 2, b.z).applyMatrix4(s.matrix)
}

export function bounds(b: Building, s: Section) {
  const ys: number[] = []
  for (const [x, z] of s.plan??b.outline) {
    for (const y of [s.y0, s.y1]) ys.push(new Vector3(x, y, z).applyMatrix4(s.matrix).y)
  }
  return { min: Math.min(...ys), max: Math.max(...ys) }
}

type Event = Extract<SimEvent, { s: Section }>

// Independent of the solver's vertical ray tests. Invert the final matrix and
// measure distance to either a cap or a wall segment in the rest-space prism.
function onFace(b: Building, s: Section, e: Event) {
  const point = new Vector3(e.x, e.y, e.z).applyMatrix4(s.matrix.clone().invert())
  const { x, y, z } = point, ring = s.plan ?? b.outline
  if (y < s.y0 - 1e-5 || y > s.y1 + 1e-5) return false
  if ((Math.abs(y - s.y0) < 1e-5 || Math.abs(y - s.y1) < 1e-5) && contains(x, z, ring)) return true
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], v = ring[i], dx = v[0] - a[0], dz = v[1] - a[1]
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
    if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 1e-5) return true
  }
  return false
}

// Every elevated section must have an actual shared contact point leading all
// the way down to grade. Touching bounding boxes do not count as support.
export function supported(sim: ReturnType<typeof simulation>) {
  const { b, events } = sim
  const carried = new Set<Section>()
  const contacts = new Map<Section, Event>()
  for (const e of events) if (e.kind === 'settle') contacts.set(e.s, e)
  for (const s of b.sections) {
    const { min } = bounds(b, s)
    assert.equal(s.phase, 'settled')
    assert.ok(min >= 0.12 - 1e-6)
    if (Math.abs(min - 0.12) < 1e-6) carried.add(s)
  }
  const grounded = carried.size
  assert.ok(grounded > 0)
  for (let step = 0; step < 4; step++) {
    const known = [...carried]
    for (const s of b.sections) {
      if (carried.has(s)) continue
      const e = contacts.get(s)
      assert.ok(e && onFace(b, s, e), 'missing bearing on section ' + s.id)
      if (known.some(q => onFace(b, q, e))) carried.add(s)
    }
  }
  assert.equal(carried.size, b.sections.length, 'every plate has a path to the street')
  return carried.size - grounded
}

export function simulation(shapes: Footprint[] = [block()], tier: Tier = 'high') {
  const city = prepareCity({ id: 'test', name: 'fixture', country: 'US', lat: 0, lon: 0,
    radius: 1800, buildings: shapes, roads: [], areas: [], attribution: '' })
  const frame = { dt: 1 / 60, time: 0, disasters: [] } as unknown as Frame
  const events: Event[] = [], hits: Hit[] = [], pending: Hit[] = []
  const ctx: Pick<Context, 'city' | 'tier' | 'frame' | 'camera' | 'shake' | 'emit' | 'hit' | 'groundDamage'> = {
    city, tier, frame, camera: new PerspectiveCamera(), shake() {},
    emit(e) { if ('s' in e) events.push(e) },
    hit(h) { if (h.type === 'collapse') hits.push(h); pending.push(h) }
  }
  const system = fracture(ctx as Context)
  const director = new Director(ctx as Context)
  function hit(h: Partial<Hit> = {}) {
    system.onEvent!({ kind: 'hit', hit: { type: 'meteor', x: 0, y: 0, z: 0,
      radius: 5, energy: 2, seed: 139, ...h } })
  }
  function run(steps: number, scheduled = false) {
    for (let i = 0; i < steps; i++) {
      if (scheduled) director.step()
      else for (const d of frame.disasters) d.age += frame.dt
      for (const h of pending.splice(0)) hit(h)
      frame.time += frame.dt
      system.step!(frame.dt)
    }
  }
  return { city, frame, events, hits, hit, run, director, system, ctx, b: city.buildings[0], sections: city.sections }
}
