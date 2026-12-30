import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Vector3 } from 'three'
import { powers } from '../../src/core/disasters'
import { block, bounds, center, field, simulation } from './city'

test('a wide wave has a narrow moving front and pushes the upper floors along its travel axis', () => {
  const sim = simulation([block(), block(160, 0), block(0, 385), block(0, 560)])
  const [target, downstream, fringe, beyond] = sim.city.buildings
  for (let i = -3; i <= 3; i++) {
    sim.hit({ type: 'wave', x: 19 * i, dx: 1, dz: 0, energy: 0.445, radius: 530 })
    sim.run(12)
  }
  assert.equal(target.collapsed, true)
  assert.equal(downstream.integrity, 1)
  assert.equal(beyond.integrity, 1)
  assert.ok(fringe.integrity < 1 && fringe.integrity > 0.85)
  assert.ok(fringe.sections[0].integrity < fringe.sections.at(-1)!.integrity)
  const pos = center(target, target.sections.at(-1)!)
  assert.ok(pos.x > 4 && Math.abs(pos.z) < pos.x * 0.25)
})

test('quake pulses accumulate foundation damage without setting the structure alight', () => {
  const sim = simulation([block(), block(430, 0)])
  sim.director.trigger(sim.director.plan('quake', 0, 0, 0, 1, 0, 1, 0))
  sim.run(10, true)
  assert.ok(sim.b.integrity > 0.5 && sim.b.integrity < 1)
  assert.ok(sim.sections.every(s => s.phase === 'intact'))
  assert.equal(sim.city.buildings[1].integrity, 1)
  sim.run(360, true)
  assert.ok(sim.b.collapsed)
  assert.ok(sim.sections.every(s => s.heat === 0))
  assert.ok(!sim.city.buildings[1].collapsed && sim.city.buildings[1].integrity < 1)
})

test('a moving singularity draws slabs toward the current centre and consumes them only up close', () => {
  const sim = simulation([block(0, 0, 32)])
  const well = field('singularity', -10, 70, 0)
  sim.frame.disasters.push(well)
  sim.hit({ type: 'singularity' })
  const s = sim.sections[0]
  sim.run(30)
  assert.ok(center(sim.b, s).x < 0)
  assert.equal(s.phase, 'falling')
  well.x = 43
  sim.run(90)
  const p = center(sim.b, s)
  assert.ok(p.x > 10 && p.y > 40)
  assert.equal(s.phase, 'falling')
  sim.run(210)
  assert.equal(s.phase, 'gone')
  assert.ok(center(sim.b, s).distanceTo(new Vector3(well.x, well.y, well.z)) < 8)
  assert.ok(s.matrix.determinant() < 0.005)
  assert.equal(s.heat, 0)
  assert.equal(sim.events.filter(e => e.kind === 'settle' && e.s === s).length, 0)
})

test('tornado lifts and spins compacted sections, gravity resumes when the funnel moves away', () => {
  const sim = simulation([block(0, 0, 32)])
  const funnel = field('tornado', 12, 0, 0)
  sim.frame.disasters.push(funnel)
  sim.hit({ type: 'tornado' })
  const base = sim.sections[0]
  let prev = center(sim.b, base)
  for (let i = 0; i < 150; i++) {
    sim.run(1)
    const pos = center(sim.b, base)
    assert.ok(pos.distanceTo(prev) < 0.86)
    prev = pos
  }
  assert.ok(prev.y > 35 && Math.abs(prev.z) > 2)
  assert.ok(base.matrix.determinant() < 0.3)
  funnel.x = 980
  sim.run(720)
  for (const s of sim.sections) {
    assert.equal(s.phase, 'settled')
    assert.ok(Math.abs(bounds(sim.b, s).min - 0.12) < 1e-5)
  }
})

test('a falling tower can shear a neighbour, but the second impact cannot start another chain', () => {
  const sim = simulation([block(0, 0, 240), block(40, 0, 265), block(80, 0, 265)])
  const [, neighbour, last] = sim.city.buildings
  sim.hit({ type: 'wave', dx: 1, dz: 0 })
  assert.equal(neighbour.integrity, 1)
  sim.run(600)
  assert.ok(sim.hits.length >= 1 && sim.hits.length <= 2)
  for (const h of sim.hits) {
    assert.equal(h.type, 'collapse')
    assert.ok(h.x >= 28 && h.x <= 52 && h.y > 0 && h.y < neighbour.height)
    assert.ok(h.energy > 0 && h.energy <= 1.04 && h.radius <= 24)
  }
  assert.ok(neighbour.sections.some(s => s.phase === 'settled'))
  assert.ok(neighbour.sections.some(s => s.phase === 'intact'))
  assert.equal(last.integrity, 1)
})

test('a collapse-only hit can still break a building without generating more hits', () => {
  const sim = simulation([block(), block(32, 0)])
  sim.hit({ type: 'collapse', dx: 1, dz: 0 })
  sim.run(600)
  assert.ok(sim.b.collapsed)
  assert.equal(sim.hits.length, 0)
  assert.equal(sim.city.buildings[1].integrity, 1)
})

test('all scheduled powers are finite and local in a dense synthetic district', () => {
  const shapes = Array.from({ length: 441 }, (_, i) =>
    block((i % 21 - 10) * 45, (Math.floor(i / 21) - 10) * 45, 72))
  shapes.push(block(1030, -820, 72)) // Beyond the largest nominal blast.
  for (const power of powers) {
    const sim = simulation(shapes)
    sim.director.trigger(sim.director.plan(power, 0, 0, 0, 1, 0, 1, 0))
    sim.run(1800, true)
    const count = sim.city.buildings.filter(b => b.collapsed).length
    const center = sim.city.buildings[220]
    const distant = sim.city.buildings.at(-1)!
    assert.equal(distant.integrity, 1, power + ' damaged an out-of-range building')
    assert.equal(distant.brokenPanes ?? 0, 0)
    if (power === 'shatter') {
      assert.equal(count, 0)
      assert.equal(center.brokenPanes, 1)
      assert.equal(sim.city.buildings.reduce((sum,b)=>sum+(b.brokenPanes??0),0),1)
      assert.ok(sim.sections.every(s=>s.integrity===1&&s.heat===0))
      assert.equal(sim.hits.length,0)
      sim.system.onEvent!({ kind: 'ui', action: 'reset' })
      assert.equal(center.brokenPanes,0)
    } else if (power === 'hail') {
      assert.ok(center.integrity < 1 && !center.collapsed)
      const damaged = sim.city.buildings.filter(b=>b.integrity<1).length
      assert.ok(damaged > 4 && damaged < 40)
    } else if (power === 'atomic') {
      assert.ok(center.collapsed && count > shapes.length / 2 && count < .8 * shapes.length)
    } else {
      assert.ok(count > 0 && count < shapes.length / 2, power + ' collapsed ' + count)
      assert.ok(center.collapsed, power)
    }
    assert.ok(sim.hits.length <= 2 * shapes.length)
    if (power === 'lightning') assert.ok(count < 4)
    if (power === 'singularity') assert.ok(sim.sections.some(s => s.phase === 'gone'))
    for (const b of sim.city.buildings) {
      assert.ok(b.integrity >= 0 && b.integrity <= 1)
      let unsupported = false
      for (const s of b.sections) {
        assert.notEqual(s.phase, 'falling', power)
        if (s.phase !== 'intact') unsupported = true
        else assert.equal(unsupported, false, power + ' left a floating storey')
        assert.ok(s.matrix.elements.every(Number.isFinite))
        assert.ok(s.integrity >= 0 && s.integrity <= 1 && s.heat >= 0 && s.heat <= 1)
      }
    }
  }
})

test('simultaneous low-tier failures respect event and probe budgets without freezing sections', () => {
  const shapes = Array.from({ length: 240 }, (_, i) => block((i % 20 - 10) * 30, (Math.floor(i / 20) - 6) * 30, 65))
  const sim = simulation(shapes, 'low')
  let probes = 0
  const query = sim.city.at
  sim.city.at = (...args) => { probes++; return query(...args) }
  sim.hit({ type: 'quake', radius: 1300, energy: 4 })
  assert.ok(sim.sections.length > 1000 && sim.sections.every(s => s.phase === 'falling'))
  assert.ok(sim.events.length <= 10)
  for (let i = 0; i < 420; i++) {
    probes = 0
    const before = sim.events.length
    sim.run(1)
    assert.ok(probes <= 128)
    assert.ok(sim.events.length - before <= 30)
  }
  assert.ok(sim.sections.every(s => s.phase === 'settled'))
  assert.ok(sim.hits.length < 80)
})

test('pause is motionless and a reset makes the seeded run reproducible', () => {
  const sim = simulation()
  sim.hit()
  sim.run(28)
  const snapshot = sim.sections.map(s => [s.phase, s.integrity, s.heat, ...s.matrix.elements])
  for (let i = 0; i < 30; i++) sim.system.step!(0)
  assert.deepEqual(sim.sections.map(s => [s.phase, s.integrity, s.heat, ...s.matrix.elements]), snapshot)
  sim.system.onEvent!({ kind: 'ui', action: 'reset' })
  assert.ok(!sim.b.collapsed && sim.b.integrity === 1)
  assert.ok(sim.sections.every(s => s.phase === 'intact' && s.matrix.equals(new Matrix4()) && s.heat === 0))
  sim.hit()
  sim.run(28)
  assert.deepEqual(sim.sections.map(s => [s.phase, s.integrity, s.heat, ...s.matrix.elements]), snapshot)
  sim.system.dispose()
})

test('trimming idle time for a replay preserves wall impacts and heat propagation', () => {
  function run(idle: number) {
    const sim = simulation([block(0, 0, 240), block(40, 0, 265)])
    sim.run(idle)
    sim.hit({ type: 'meteor', dx: 1, dz: 0, radius: 9 })
    sim.run(131)
    assert.ok(sim.hits.length)
    return [sim.hits, sim.sections.map(s => [s.phase, s.integrity, s.heat, ...s.matrix.elements])]
  }
  assert.deepEqual(run(83), run(0))
})
