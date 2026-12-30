import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Vector3 } from 'three'
import { Bearing, seat } from '../../src/systems/fracture/bearing'
import { block, bounds, center, simulation, supported } from './city'

test('a broad overlap cannot carry a mass outside the support polygon or a staircase of slabs', () => {
  const {b, sections: [s]} = simulation([block(0, 0, 10, 20, 20)])
  const at = (x: number) => new Bearing(s, b.outline, new Matrix4().makeTranslation(x, 0, 0))
  const root = at(0), first = at(4), second = at(8), outboard = at(11)
  const witness = new Vector3()
  assert.ok(seat(first, root, witness) !== undefined)
  assert.equal(seat(outboard, root, witness), undefined)
  assert.equal(seat(outboard, root, witness, true), undefined)
  assert.ok(seat(second, first, witness) !== undefined)
  first.level = 2
  first.root = root
  assert.equal(seat(second, first, witness), undefined)
  assert.ok(seat(at(1), first, witness) !== undefined)
})

test('a narrow roof deflects a glancing crown while a centred impact stays on the same roof', () => {
  function fall(x: number) {
    const sim = simulation([block(0,0,200), block(x,0,30,14,50)])
    sim.hit({type: 'wave', dx: 1, dz: 0})
    const slab = sim.b.sections[9]
    sim.run(510)
    assert.equal(slab.phase, 'settled')
    assert.ok(sim.hits.length <= 2)
    return {x: center(sim.b,slab).x, y: bounds(sim.b,slab).min}
  }
  const miss = fall(88), graze = fall(96), supported = fall(102)
  assert.ok(Math.abs(supported.y - 30) < 1e-5)
  assert.ok(graze.y < 5 && graze.x > miss.x + 1)
})

test('an uneven crater tilts the underside, and restoring flat ground levels it again', () => {
  const sim = simulation([block(0, 0, 14, 22, 19)])
  const s = sim.sections[0]
  let sloping = true
  const terrain = (x: number, z: number) => sloping ? .9 + .14*x + .085*z : .12
  sim.ctx.groundDamage = terrain
  const clearance = () => sim.b.outline.map(([x,z]) => {
    const p = new Vector3(x,s.y0,z).applyMatrix4(s.matrix)
    return p.y - terrain(p.x,p.z)
  })
  sim.hit()
  sim.run(180)
  const volume = s.matrix.determinant()
  assert.ok(Math.max(...clearance()) < .4)
  assert.ok(Math.abs(Math.min(...clearance())) < 1e-6)
  // Replacing a distant crater slot removes the old rim without a local blast.
  sim.hit({x:900, z:900})
  sloping = false
  sim.run(1)
  assert.equal(s.phase,'falling')
  sim.run(180)
  assert.equal(s.phase,'settled')
  assert.ok(Math.abs(s.matrix.determinant() - volume) < 1e-8)
  assert.ok(Math.max(...clearance()) < .4)
  assert.ok(Math.abs(Math.min(...clearance())) < 1e-6)
})

test('crater replacement during compaction cannot leave a slab hanging on the old rim', () => {
  const sim = simulation([block(0, 0, 10)])
  let level = 1.7
  sim.ctx.groundDamage = () => level
  sim.hit()
  sim.run(10)
  const slab = sim.sections[0]
  assert.equal(slab.phase, 'falling')
  assert.ok(slab.matrix.determinant() < .95)
  sim.hit({x: 900, z: 900})
  level = -.95
  sim.run(150)
  assert.equal(slab.phase, 'settled')
  assert.ok(Math.abs(bounds(sim.b, slab).min - level) < 1e-6)
  assert.equal(sim.events.filter(e => e.kind === 'settle').length, 1)
})

test('a repeat strike skids rubble at its new position without restoring the tower or issuing domino hits', () => {
  const sim = simulation([block(0,0,200)])
  sim.hit({type:'wave', dx:1, dz:0})
  sim.run(650)
  const crown = sim.b.sections.at(-1)!
  const before = center(sim.b,crown), volume = crown.matrix.determinant()
  const hits = sim.hits.length
  const base = sim.sections[0].matrix.clone()
  assert.ok(before.x > 90)
  sim.hit({type:'meteor', x:before.x-2, y:before.y, z:before.z, radius:10})
  sim.system.step!(0)
  assert.equal(crown.phase,'settled')
  sim.run(1)
  assert.equal(crown.phase,'falling')
  sim.run(200)
  const shift = center(sim.b,crown).x - before.x
  assert.ok(shift > .5 && shift < 6)
  assert.ok(crown.matrix.determinant() < volume)
  assert.ok(sim.sections[0].matrix.equals(base))
  assert.equal(sim.hits.length,hits)
  assert.equal(sim.events.filter(e => e.kind === 'break' && e.s === crown).length,1)
  supported(sim)
})

test('a second broad shock staggers wakeups on low tier and pauses and resets cleanly', () => {
  const sim = simulation(Array.from({length:48},(_,i) =>
    block(i%8*32-100, Math.floor(i/8)*32-80, 10, 18, 15)), 'low')
  sim.hit({type:'quake',radius:850,energy:4})
  sim.run(480)
  assert.ok(sim.sections.every(s => s.phase === 'settled'))
  const prior = sim.hits.length
  sim.hit({type:'quake',radius:850,energy:2})
  sim.run(1)
  const moving = sim.sections.filter(s => s.phase === 'falling')
  assert.ok(moving.length > 0 && moving.length <= 4)
  sim.run(240)
  assert.equal(sim.hits.length,prior)
  assert.ok(sim.sections.every(s => s.phase === 'settled'))
  sim.hit({type:'meteor',radius:850,energy:3})
  sim.run(1)
  sim.system.onEvent!({kind:'ui', action:'reset'})
  sim.run(120)
  assert.ok(sim.sections.every(s => s.phase === 'intact' && s.matrix.equals(new Matrix4())))
})
