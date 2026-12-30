import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { block, bounds, center, simulation, supported } from './city'

test('upper floors rack side to side and distribute their weight across rubble', () => {
  const sim = simulation([block(0, 0, 196, 55, 55)])
  sim.hit({ type: 'burn', radius: 3, dx: 1, dz: 0 })
  sim.run(600)
  assert.ok(supported(sim) >= 4)
  const normals = sim.sections.map(s => {
    const e = s.matrix.elements
    return new Vector3(e[0], e[1], e[2]).cross(new Vector3(e[8], e[9], e[10])).normalize()
  })
  assert.ok(normals.filter(n => Math.abs(n.y) < 0.997).length >= 4)
  assert.ok(normals.some(n => n.x > 0.02) && normals.some(n => n.x < -0.02))
  const heights = sim.sections.map(s => bounds(sim.b, s).max)
  assert.ok(Math.max(...heights) > 8 && Math.max(...heights) < 23)
  const saved = sim.sections.map(s => s.matrix.clone())
  sim.run(180)
  assert.ok(sim.sections.every(s => s.matrix.equals(saved[s.id])))
})

test('a standing roof carries multiple layers, then releases every dependent in one tick', () => {
  const sim = simulation([block(0, 0, 196, 55, 55)])
  const cut = sim.sections[5]
  sim.hit({ type: 'burn', x: 0.5, y: (cut.y0 + cut.y1) / 2, radius: 2, dx: 1, dz: 0 })
  sim.run(540)
  const above = sim.sections.slice(5)
  assert.ok(above.every(s => s.phase === 'settled' && bounds(sim.b, s).min > cut.y0 - 1e-5))
  assert.ok(above.filter(s => bounds(sim.b, s).min > cut.y0 + 2).length >= 2)
  sim.hit()
  assert.ok(sim.sections.every(s => s.phase === 'falling'))
  sim.run(720)
  supported(sim)
  assert.ok(above.every(s => bounds(sim.b, s).max < 23))
})

test('a moving crown hits the facing tower before its own shear front reaches the roof', () => {
  const sim = simulation([block(0, 0, 240), block(35, 0, 265), block(70, 0, 265)])
  const [, near, far] = sim.city.buildings
  sim.hit({ type: 'wave', dx: 1, dz: 0 })
  while (!sim.hits.length && sim.frame.time < 1) sim.run(1)
  sim.run(1) // the director delivers queued impacts on the following tick
  const h = sim.hits[0]
  assert.ok(h && h.x >= 23 && h.x <= 47 && h.y > 165)
  assert.ok(h.energy > 0.7)
  assert.ok(near.integrity < 0.99)
  assert.ok(sim.events.filter(e => e.b === sim.b && e.kind === 'break').length < sim.b.sections.length / 2)
  sim.run(660)
  assert.ok(near.sections.some(s => s.phase === 'settled'))
  assert.equal(far.integrity, 1)
  assert.ok(sim.hits.length <= 2)
})

test('a crown loads a distant roof even after a pavement impact, and drops when that roof fails', () => {
  const sim = simulation([block(0, 0, 200), block(106, 0, 30, 36, 76)])
  sim.hit({ type: 'wave', dx: 1, dz: 0 })
  sim.run(700)
  assert.equal(sim.hits.length, 2)
  assert.ok(sim.hits[0].y < 1 && sim.hits[1].y === 30)
  const roof = sim.city.buildings[1]
  assert.ok(roof.integrity > 0 && roof.integrity < 0.9)
  const riders = sim.b.sections.filter(s => Math.abs(bounds(sim.b, s).min - roof.height) < 1e-5)
  assert.ok(riders.length >= 2)
  sim.hit({ x: 106, y: 1 })
  assert.ok(riders.every(s => s.phase === 'falling'))
  sim.run(480)
  for (const s of riders) {
    assert.equal(s.phase, 'settled')
    assert.ok(bounds(sim.b, s).max < 20)
  }
})

test('a wave overturns a slender frame faster than a fire-induced column buckle', () => {
  function displacement(type: 'burn' | 'wave', height: number) {
    const sim = simulation([block(0, 0, height, 27, 25)])
    sim.hit({ type, dx: 1, dz: 0 })
    sim.run(45)
    const top = sim.sections.at(-1)!
    const early = center(sim.b, top).x
    sim.run(45)
    return { early, late: center(sim.b, top).x }
  }
  const tower = displacement('wave', 180)
  assert.ok(tower.late > 2.1 * tower.early)
  assert.ok(tower.late > 1.5 * displacement('burn', 180).late)
  assert.ok(tower.late > 1.6 * displacement('wave', 39).late)
})

test('sustained wave drag reverses with the water and does not push the crown', () => {
  function sample(dx: number) {
    const sim = simulation([block(0, 0, 152)])
    sim.hit({ type: 'wave', dx: 1, dz: 0 })
    if (dx) sim.frame.disasters.push({
      id: 14, type: 'wave', x: 30 * dx, y: 0, z: 0, radius: 460, strength: 1,
      ox: 0, oz: 0, dx, dz: 0, age: 1, duration: 18, seed: 1
    })
    sim.run(72)
    return [center(sim.b, sim.sections[1]).x, center(sim.b, sim.sections.at(-1)!).x]
  }
  const [lower, top] = sample(0)
  const [pushed, forward] = sample(1)
  const [pulled, reverse] = sample(-1)
  assert.ok(pushed > lower + 1 && pulled < lower - 1)
  assert.equal(forward, top)
  assert.equal(reverse, top)
})

test('reset removes all reserved bearing surfaces and reproduces a pile exactly', () => {
  const sim = simulation([block(0, 0, 196, 55, 55)], 'low')
  sim.ctx.groundDamage = () => undefined
  function run() {
    sim.hit({ type: 'burn', dx: 1, dz: 0 })
    sim.run(720)
    return sim.sections.map(s => [s.phase, ...s.matrix.elements])
  }
  const first = run()
  sim.system.onEvent!({ kind: 'ui', action: 'reset' })
  assert.deepEqual(run(), first)
  sim.system.onEvent!({ kind: 'ui', action: 'reset' })
  sim.hit({ type: 'burn', dx: 1, dz: 0 })
  sim.run(104)
  sim.system.onEvent!({ kind: 'ui', action: 'reset' })
  assert.deepEqual(run(), first)
})

test('an off-centre setback pivots about the upper plan and breaks on its own facade', () => {
  const sim = simulation([{ ...block(0, 0, 142, 100, 62), steps: [[100, block(31, 9, 142, 14, 12).outline]] }])
  const top = sim.sections.at(-1)!
  sim.hit({ type: 'lightning', x: 31, z: 9, y: 142, radius: 2 })
  sim.run(100)
  const pt = new Vector3(31, (top.y0 + top.y1) / 2, 9).applyMatrix4(top.matrix)
  assert.ok(Math.abs(pt.x - 31) < 3 && Math.abs(pt.z - 9) < 3)
  assert.ok(Math.abs(bounds(sim.b, top).min - top.y0) < 1e-5)
  sim.system.onEvent!({ kind: 'ui', action: 'reset' })
  sim.events.length = 0
  sim.hit({ x: -50, y: 2 })
  let seam = false
  for (let i = 0; i < 150; i++) {
    sim.run(1)
    const e = sim.events.find(e => e.kind === 'break' && e.s === top)
    if (!e) continue
    const local = new Vector3(e.x, e.y, e.z).applyMatrix4(top.matrix.clone().invert())
    assert.ok(Math.abs(local.x - 24) < 0.6 && Math.abs(local.z - 9) <= 6.6)
    seam = true
    break
  }
  assert.ok(seam)
})

test('the new crater floor releases an existing pile after hit dispatch', () => {
  const sim = simulation([block(0, 0, 36)])
  let level = 1.8
  sim.ctx.groundDamage = () => level
  sim.hit()
  sim.run(360)
  assert.ok(Math.abs(bounds(sim.b, sim.sections[0]).min - level) < 1e-6)
  assert.ok(sim.sections.some(s => bounds(sim.b, s).min > level + 0.7))
  sim.hit()
  level = -0.9
  sim.system.step!(0)
  assert.ok(sim.sections.every(s => s.phase === 'settled'))
  sim.run(1)
  assert.ok(sim.sections.every(s => s.phase === 'falling'))
  sim.run(240)
  assert.ok(sim.sections.every(s => s.phase === 'settled'))
  assert.ok(Math.abs(bounds(sim.b, sim.sections[0]).min - level) < 1e-6)
})

test('a raised crater edge supports the true underside, not the original box centre', () => {
  const sim = simulation([block(0, 0, 14, 22, 19)])
  const terrain = (x: number, z: number) => 0.9 + 0.14 * x + 0.085 * z
  sim.ctx.groundDamage = terrain
  sim.hit()
  sim.run(180)
  const s = sim.sections[0]
  const clearance = sim.b.outline.map(([x, z]) => {
    const p = new Vector3(x, s.y0, z).applyMatrix4(s.matrix)
    return p.y - terrain(p.x, p.z)
  })
  assert.ok(Math.abs(Math.min(...clearance)) < 1e-6)
  const event = sim.events.find(e => e.kind === 'settle')!
  assert.ok(Math.abs(event.y - terrain(event.x, event.z)) < 1e-6)
})
