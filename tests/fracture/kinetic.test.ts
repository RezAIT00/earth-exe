import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Vector3 } from 'three'
import type { Context, XZ } from '../../src/core/types'
import { Bearing } from '../../src/systems/fracture/bearing'
import { terrainLift } from '../../src/systems/fracture/landing'
import { block, bounds, center, field, simulation, supported } from './city'

test('a blast drives a connected crown into a rising sequence of floor failures', () => {
  const sim = simulation([block(0, 0, 330, 74, 65)])
  const { b, sections, events } = sim
  const top = sections.at(-1)!
  sim.hit({ type: 'meteor', x: -36, energy: 2.3, radius: 12 })
  let seen = 0, lastBreak = 0
  let previous = center(b, top)
  for (let tick = 1; tick <= 630; tick++) {
    sim.run(1)
    const pos = center(b, top)
    if (tick === 180) {
      assert.ok(pos.x > 25 && pos.y < 270 && pos.y > 210)
      assert.ok(seen >= 3 && seen < sections.length / 2)
      assert.ok(sections[0].phase === 'settled')
      // Each intact group must upload identical affine rows. A numerical
      // difference alone would expose a full false floor in the renderer.
      const stack = sections.slice(seen)
      assert.ok(stack.filter((s, i) => i && !s.matrix.equals(stack[i - 1].matrix)).length <= 1)
      assert.ok(stack.every(s => Math.abs(s.matrix.determinant() - 1) < 1e-8))
    }
    if (tick > 75 && pos.y > 45) assert.ok(pos.y < previous.y - .2)
    previous = pos
    for (const e of events.splice(0)) {
      if (e.kind !== 'break') continue
      assert.equal(e.s.index, seen++)
      assert.ok(bounds(b, e.s).min < 65, 'premature separation high above the pavement')
      lastBreak = tick
    }
  }
  assert.ok(lastBreak > 270 && lastBreak < 480)
  assert.equal(seen, sections.length)
  assert.ok(sections.every(s => s.phase === 'settled' && s.matrix.determinant() > 0))
})

test('thermal column loss leans toward the failed edge and reverses with it', () => {
  for (const side of [-1, 1]) {
    const sim = simulation([block(0, 0, 330, 74, 65)])
    sim.hit({ type: 'burn', x: side * 36, radius: 12 })
    sim.run(180)
    const top = center(sim.b, sim.sections.at(-1)!)
    assert.ok(side * top.x > 8 && Math.abs(top.z) < Math.abs(top.x))
    sim.run(480)
    supported(sim)
  }
})

test('a descending crown lands on a neighbouring roof before its own base reaches it', () => {
  const sim = simulation([block(0, 0, 220), block(55, 0, 74, 30, 50)])
  sim.hit({ dx: 1, dz: 0 })
  sim.run(720)
  const riders = sim.b.sections.filter(s => Math.abs(bounds(sim.b, s).min - 74) < 1e-6)
  assert.ok(riders.length > 0)
  sim.hit({ x: 55, y: 1 })
  assert.ok(riders.every(s => s.phase === 'falling'))
  sim.run(480)
  assert.ok(riders.every(s => s.phase === 'settled' && bounds(sim.b, s).max < 20))
  assert.ok(sim.hits.length <= 4)
})

test('a house racks at the first floor while the roof follows the load down', () => {
  const home = block(0, 0, 10, 12, 17)
  const sim = simulation([{ ...home, kind: 'landmark:residence', steps: [[4, home.outline]] }])
  const [ground, roof] = sim.sections
  sim.hit({ type: 'collapse', x: -4, dx: 1, dz: 0, seed: 196, energy: 2.1 })
  for (let i = 0; i < 32; i++) {
    sim.run(1)
    const head = new Vector3(0, 4, 0).applyMatrix4(ground.matrix)
    const sill = new Vector3(0, 4, 0).applyMatrix4(roof.matrix)
    assert.ok(Math.abs(head.y - sill.y) < .5)
    if (i === 19) {
      const foot = new Vector3().applyMatrix4(ground.matrix)
      assert.ok(head.x - foot.x > .7 && Math.abs(foot.y) < .6)
      assert.ok(roof.matrix.determinant() > .95)
    }
  }
  sim.run(120)
  supported(sim)
})

test('a single high corner on the rim rocks the opposite corner down to the crater floor', () => {
  const sim = simulation([block(0, 0, 12, 24, 24)])
  const s = sim.sections[0], m = new Matrix4(), witness = new Vector3()
  const pad = new Bearing(s, sim.b.outline, m)
  let calls = 0
  sim.ctx.groundDamage = (x, z) => { calls++; return x > 10 && z > 10 ? 3.5 : -.5 }
  pad.lift(m, terrainLift(sim.ctx as Context, pad, m, witness, true))
  assert.equal(calls, 9)
  assert.ok(Math.abs(new Vector3(12, 0, 12).applyMatrix4(m).y - 3.5) < 1e-6)
  assert.ok(Math.abs(new Vector3(-12, 0, -12).applyMatrix4(m).y + .5) < 1e-6)
  assert.ok(Math.abs(m.determinant() - 1) < 1e-6)
})

test('redundant survey points do not tear off a centred setback, a new funnel can', () => {
  const plan: XZ[] = [[-19, -15], [19, -15]]
  for (let i = -14; i <= 15; i++) plan.push([19, i])
  plan.push([-19, 15])
  const sim = simulation([{ ...block(0, 0, 255, 50, 40), steps: [[160, plan]] }])
  const top = sim.sections.at(-1)!
  sim.hit({ type: 'burn', x: -24 })
  sim.run(170)
  const broken = () => sim.events.some(e => e.kind === 'break' && e.s === top)
  assert.equal(broken(), false)
  const p = center(sim.b, top)
  sim.frame.disasters.push(field('tornado', p.x, 0, p.z))
  sim.run(2)
  assert.ok(broken())
  sim.frame.disasters.length = 0
  sim.run(600)
  assert.equal(top.phase, 'settled')
})
