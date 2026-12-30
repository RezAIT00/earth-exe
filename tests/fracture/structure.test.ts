import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Vector3 } from 'three'
import type { Footprint, XZ } from '../../src/core/types'
import { block, bounds, center, simulation, supported } from './city'

test('concave bays, winding and repeated survey points do not receive phantom impacts', () => {
  const outline: XZ[] = [[0, 0], [35, 0], [35, 10], [10, 10], [10, 10], [10, 35], [0, 35], [0, 0]]
  for (const ring of [outline, outline.slice().reverse()]) {
    const sim = simulation([{ outline: ring, height: 65 }])
    sim.hit({ x: 20, y: 31, z: 26, radius: 9.99 })
    assert.equal(sim.b.integrity, 1)
    assert.equal(sim.events.length, 0)
    sim.hit({ x: 10.8, y: 31, z: 26, radius: 3, energy: 0.88 })
    assert.equal(sim.events.length, 1)
    const e = sim.events[0]
    assert.deepEqual([e.kind, e.x, e.y, e.z, e.s.index], ['glass', 10, 31, 26, 2])
    assert.ok(e.s.integrity < 0.75 && e.s.heat > 0.2)
    assert.ok(sim.sections.every(s => s === e.s || (s.heat === 0 && s.integrity === 1)))
    assert.ok(sim.sections.every(s => s.phase === 'intact' && s.matrix.equals(new Matrix4())))
    sim.hit({ x: 10, y: 31, z: 26, radius: 2, energy: 0.12 })
    assert.equal(sim.events.length, 1, 'the same pane must only shatter once')
  }
})

test('closest face and local damage follow an oblique wall in world coordinates', () => {
  const shape: Footprint = { height: 65, outline: [[505, 505], [515, 495], [525, 505], [515, 515]] }
  const sim = simulation([shape])
  sim.hit({ x: 509, z: 499, y: 17, radius: 7, energy: 0.64 })
  assert.equal(sim.events.length, 1)
  assert.deepEqual([sim.events[0].x, sim.events[0].z], [510, 500])
  assert.ok(sim.sections[1].integrity < sim.sections[0].integrity)
  assert.ok(sim.sections[0].integrity < 1)
  assert.equal(sim.sections[2].integrity, 1)
})

test('a roof strike keeps the intact stump pickable, rubble drops if the roof later fails', () => {
  const sim = simulation()
  const top = sim.sections.at(-1)!
  sim.hit({ type: 'lightning', x: 2, y: top.y1, z: 4, radius: 6 })
  assert.deepEqual([sim.events[0].x, sim.events[0].y, sim.events[0].z], [2, top.y1, 4])
  assert.equal(sim.b.collapsed, false)
  assert.equal(top.phase, 'falling')
  assert.equal(sim.city.at(0, 0, top.y0 - 1), sim.b)
  assert.equal(sim.city.at(0, 0, top.y0 + 1), undefined)
  sim.run(120)
  assert.equal(top.phase, 'settled')
  assert.ok(Math.abs(bounds(sim.b, top).min - top.y0) < 1e-6)
  assert.equal(sim.sections[0].integrity, 1)
  sim.hit()
  assert.equal(sim.b.collapsed, true)
  assert.ok(sim.sections.every(s => s.phase === 'falling'))
  sim.run(600)
  assert.ok(sim.sections.every(s => s.phase === 'settled'))
  assert.ok(bounds(sim.b, top).max < top.y0 / 2)
  supported(sim)
})

test('loss of a middle storey detaches the complete upper stack in the same tick', () => {
  const sim = simulation([block(0, 0, 320)])
  const cut = sim.sections[6]
  sim.hit({ x: 12, y: (cut.y0 + cut.y1) / 2, radius: 3 })
  assert.ok(sim.sections.slice(0, 6).every(s => s.phase === 'intact' && s.integrity === 1))
  assert.ok(sim.sections.slice(6).every(s => s.phase === 'falling'))
  assert.equal(sim.b.integrity, cut.y0 / sim.b.height)
  sim.run(24)
  const top = sim.sections.at(-1)!
  assert.ok(sim.sections.slice(8).every(s => s.matrix.equals(top.matrix)))
  assert.ok(!cut.matrix.equals(top.matrix))
  assert.ok(center(sim.b, top).x < -0.5)
  sim.run(600)
  assert.ok(sim.sections.slice(6).every(s => s.phase === 'settled'))
  assert.ok(sim.sections.every((s, i) => i >= 6 || s.phase === 'intact'))
})

test('a skyscraper leans as one mass, tears, accelerates and leaves a supported pile', () => {
  const sim = simulation([block(1041, -512, 405, 34, 30)])
  const top = sim.sections.at(-1)!
  sim.hit({ x: 1040, z: -512, dx: 1, dz: 0 })
  assert.ok(sim.b.collapsed && sim.b.integrity === 0)
  assert.ok(sim.sections.every(s => s.phase === 'falling'))
  sim.run(20)
  const c = center(sim.b, top)
  assert.ok(c.x > 1042 && c.x < 1050 && c.y > 390)
  assert.ok(sim.sections.slice(1).every(s => s.matrix.equals(top.matrix)))
  assert.ok(sim.events.filter(e => e.kind === 'break').length < 4)
  sim.run(100)
  const p2 = center(sim.b, top)
  assert.ok(p2.y > 340 && top.phase === 'falling')
  assert.ok(sim.sections[0].phase === 'settled')
  assert.ok(!top.matrix.equals(sim.sections.at(-2)!.matrix))
  sim.run(60)
  const p3 = center(sim.b, top)
  sim.run(60)
  const p4 = center(sim.b, top)
  assert.ok(p3.y - p4.y > p2.y - p3.y + 9)
  assert.ok(p4.x - p3.x > 2 && p4.x - p3.x < 39)
  sim.run(420)
  assert.ok(supported(sim) >= 3)
  for (const s of sim.sections) {
    const box = bounds(sim.b, s)
    assert.equal(s.phase, 'settled')
    assert.ok(box.max - box.min < 8)
    assert.ok(s.matrix.determinant() > 0 && s.matrix.determinant() < 0.18)
    for (const kind of ['glass', 'break', 'settle']) {
      const emitted = sim.events.filter(e => e.s === s && e.kind === kind)
      assert.equal(emitted.length, 1)
      const [e] = emitted
      assert.ok(Number.isFinite(e.x + e.y + e.z + e.seed + e.force) && e.force > 0)
      assert.ok(Math.abs(e.x - sim.b.x) < 190 && Math.abs(e.z - sim.b.z) < 80)
    }
  }
  const saved = top.matrix.clone()
  sim.run(240)
  assert.ok(top.matrix.equals(saved))
})

test('a translated irregular prism settles with its base planted and all other sections supported', () => {
  const sim = simulation([{ height: 60, outline: [[-201, 419], [-165, 427], [-169, 439], [-188, 444], [-207, 432]] }])
  sim.hit({ x: -200, z: 420 })
  sim.run(360)
  assert.ok(Math.abs(bounds(sim.b, sim.sections[0]).min - 0.12) < 1e-6)
  supported(sim)
  for (const s of sim.sections) {
    assert.equal(s.phase, 'settled')
    const world = new Vector3(-190, s.y0, 425).applyMatrix4(s.matrix)
    assert.ok(world.distanceTo(new Vector3(-190, 0, 425)) < 90)
  }
})

test('an L-shaped roof stays on its supporting walls even with an empty box centre', () => {
  const sim = simulation([{ height: 65, outline: [[0, 0], [40, 0], [40, 12], [12, 12], [12, 40], [0, 40]] }])
  assert.equal(sim.city.at(sim.b.x, sim.b.z, 20), undefined)
  sim.hit({ x: 8, y: 65, z: 16 })
  sim.run(360)
  const top = sim.sections.at(-1)!
  assert.equal(top.phase, 'settled')
  assert.ok(Math.abs(bounds(sim.b, top).min - top.y0) < 1e-6)
})

test('very wide plates compact without snapping, launching or leaving huge upright blocks', () => {
  const sim = simulation([block(0, 0, 480, 250, 75)])
  sim.hit({ dx: 1, dz: 0 })
  const last = sim.sections.map(s => center(sim.b, s))
  for (let frame = 0; frame < 1000; frame++) {
    sim.run(1)
    for (const s of sim.sections) {
      const pos = center(sim.b, s)
      assert.ok(pos.distanceTo(last[s.id]) < 1.6)
      last[s.id] = pos
    }
  }
  for (const s of sim.sections) {
    const box = bounds(sim.b, s)
    assert.equal(s.phase, 'settled')
    assert.ok(box.max - box.min <= 6.00001)
  }
})

test('heat weakens the struck storey over time and spreads upwards before cooling', () => {
  const sim = simulation()
  const s = sim.sections[2]
  sim.hit({ x: -12, y: (s.y0 + s.y1) / 2, radius: 2, energy: 0.65, type: 'lightning' })
  const hp = s.integrity, heat = s.heat
  assert.equal(sim.sections[3].heat, 0)
  sim.run(120)
  assert.ok(s.integrity < hp && s.heat < heat)
  assert.ok(sim.sections[3].heat > sim.sections[1].heat)
  assert.equal(sim.sections[4].heat, 0)
  assert.ok(sim.sections.every(q => q.phase === 'intact'))
  sim.run(1800)
  assert.ok(sim.sections.every(q => q.heat === 0))
  assert.ok(s.integrity < hp && s.integrity > 0)
})

test('a fire can buckle a damaged column after the initial strike', () => {
  const sim = simulation()
  const s = sim.sections[2]
  sim.hit({ type: 'burn', x: -12, y: (s.y0 + s.y1) / 2, radius: 2, energy: 0.65 })
  assert.equal(s.phase, 'intact')
  sim.run(60)
  assert.equal(s.phase, 'intact')
  sim.run(300)
  assert.ok(sim.sections.slice(2).every(q => q.phase !== 'intact'))
  assert.equal(sim.sections[0].phase, 'intact')
  assert.equal(sim.hits.length, 0)
})
