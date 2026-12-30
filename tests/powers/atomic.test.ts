import assert from 'node:assert/strict'
import test from 'node:test'
import { BoxGeometry, Group, Mesh, PerspectiveCamera, ShaderMaterial, Vector2, Vector3 } from 'three'
import { Director, FIXED, MAX_EFFECTS } from '../../src/core/disasters'
import type { Context, Hit } from '../../src/core/types'
import create from '../../src/systems/powers/atomic'
import { block, simulation } from '../fracture/city'

type Layer = Mesh<BoxGeometry,ShaderMaterial>

function fixture(mobile = false) {
  const hits: Hit[] = []
  const ctx = {
    root: new Group(), tier: 'high', mobile, camera: new PerspectiveCamera(),
    frame: {disasters: [], time: 0, daylight: 1, reducedMotion: false,
      wind: new Vector2(6,-2), sun: new Vector3(-.88,.44,.48).normalize()},
    city: {map: {id: 'test'}, waterAt: () => false},
    hit(h: Hit) { hits.push(h) }, emit() {},
  } as unknown as Context
  ctx.camera.position.set(0,330,1130)
  const director = new Director(ctx)
  function start(strength = 1) {
    assert.ok(director.trigger(director.plan('atomic',24,70,-82,3,-4,strength,0)))
    return director.active.at(-1)!
  }
  const mesh = (name: string) => ctx.root.getObjectByName('Atomic '+name) as Layer
  return {ctx, director, hits, start, mesh}
}

test('24 contiguous advancing bands tile the full reach at every strength and replay exactly', () => {
  function run(strength: number, stride: number) {
    const {ctx,director,hits,start,mesh} = fixture()
    const d = start(strength)
    const fx = create(ctx)
    let previous = 0
    for (let tick=1; tick<=960; tick++) {
      const before = hits.length
      director.step()
      ctx.frame.time = tick*FIXED
      if (tick%stride===0) fx.update!(ctx.frame)
      const due = tick<=144 && tick%6===0
      assert.equal(hits.length-before,Number(due))
      if (!due) continue
      const t = tick/144
      const radius = d.radius*t*(1.54-.54*t)
      const h = hits.at(-1)!
      assert.ok(Math.abs(h.radius-radius)<1e-9)
      assert.deepEqual(h,{type:'atomic',x:24,y:0,z:-82,dx:.6,dz:-.8,seed:d.seed,
        radius:h.radius,innerRadius:previous,reach:d.radius,eventId:d.id,energy:3.6*strength})
      assert.ok(h.radius>previous)
      if (tick%stride===0) {
        const u = mesh('pressure front').material.uniforms
        assert.ok(Math.abs(u.front.value*u.reach.value-h.radius)<1e-9)
      }
      previous = h.radius
    }
    assert.equal(previous,d.radius)
    assert.equal(hits.length,24)
    assert.equal(director.active.length,0)
    fx.dispose()
    return hits
  }
  for (const strength of [.5,1,1.6]) assert.deepEqual(run(strength,1),run(strength,13))
})

test('the fracture receiver hits each exposed facade once and spares buildings beyond reach', () => {
  const sim = simulation([block(490,0,21),block(588,0,21),block(685,0,21)])
  const {director,hits,start} = fixture()
  const d = start()
  d.x = d.ox = d.z = d.oz = 0
  const changes = [0,0,0]
  for (let tick=1; tick<=144; tick++) {
    director.step()
    for (const h of hits.splice(0)) {
      const before = sim.city.buildings.map(b=>b.integrity)
      sim.hit(h)
      sim.city.buildings.forEach((b,i) => {
        if (b.integrity===before[i]) return
        const distance = b.x-12
        assert.ok(h.innerRadius!<=distance && distance<h.radius)
        changes[i]++
      })
    }
  }
  assert.deepEqual(changes,[1,1,0])
  assert.ok(sim.city.buildings[0].integrity<sim.city.buildings[1].integrity)
  sim.system.dispose()
})

test('time, wind, weather and reduced motion control the volume independently of hits', () => {
  const {ctx,hits,start,mesh} = fixture()
  const fx = create(ctx)
  const d = start()
  const frame = ctx.frame
  d.age = 1.7
  fx.update!(frame)
  const cloud = mesh('convection'), u = cloud.material.uniforms
  const snapshot = () => [u.roll.value.toArray(),u.drift.value.toArray(),u.capRadius.value,
    u.lift.value,u.front.value,u.clockFlow.value,u.heatGain.value,u.opacity.value]
  const normal = snapshot()
  frame.paused = true
  frame.realTime = 1900
  fx.update!(frame)
  assert.deepEqual(snapshot(),normal)
  const radius = u.front.value
  const heat = u.heatGain.value
  const drift = u.drift.value.length()
  frame.daylight = .13
  frame.storm = .85
  frame.reducedMotion = true
  fx.update!(frame)
  assert.equal(u.day.value,.13)
  assert.equal(u.storm.value,.85)
  assert.ok(u.heatGain.value<heat && u.drift.value.length()<drift && u.clockFlow.value<d.age)
  assert.equal(u.front.value,radius)
  d.age = 9
  fx.update!(frame)
  assert.equal(mesh('pressure front').visible,false)
  assert.ok(u.lift.value*u.capRadius.value>500 && u.spread.value===1)
  d.age = 15.98
  fx.update!(frame)
  assert.ok(u.opacity.value<.001 && u.dispersal.value>.99)
  d.age = 1.7
  frame.reducedMotion = false
  fx.update!(frame)
  assert.deepEqual(snapshot(),normal)
  assert.equal(hits.length,0)
  fx.dispose()
})

test('overlapping same-location blasts share one field, keep unique IDs and release all resources', () => {
  const {ctx,director,start,hits,mesh} = fixture(true)
  const fx = create(ctx)
  const visible = () => {
    const layers: Layer[] = []
    ctx.root.traverseVisible(o => { if (o instanceof Mesh) layers.push(o) })
    return layers
  }
  assert.equal(visible().length,0)
  for (let i=0; i<MAX_EFFECTS; i++) start()
  for (let i=0; i<6; i++) director.step()
  assert.equal(new Set(hits.map(h=>h.eventId)).size,MAX_EFFECTS)
  fx.update!(ctx.frame)
  const layers = visible()
  assert.ok(layers.length>=MAX_EFFECTS && layers.length<=3*MAX_EFFECTS)
  assert.equal(new Set(layers.map(o=>o.material.uniforms.flow.value)).size,1)
  const m = mesh('convection')
  assert.equal(m.material.defines.SMALL,1)
  const samples = m.material.uniforms.samples.value
  director.active.length = 1
  fx.update!(ctx.frame)
  assert.ok(m.material.uniforms.samples.value>samples)
  fx.onEvent!({kind:'ui',action:'reset'})
  assert.equal(visible().length,0)
  fx.update!(ctx.frame)
  assert.equal(m,mesh('convection'))
  let geometries = 0, textures = 0, materials = 0
  m.material.uniforms.flow.value.addEventListener('dispose',()=>textures++)
  m.geometry.addEventListener('dispose',()=>geometries++)
  for (const layer of layers) layer.material.addEventListener('dispose',()=>materials++)
  fx.dispose()
  assert.equal(ctx.root.children.length,0)
  assert.deepEqual([textures,geometries,materials],[1,1,layers.length])
})
