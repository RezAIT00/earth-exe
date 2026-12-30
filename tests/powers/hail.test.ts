import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Disaster, Frame, Hit, MapData, XZ } from '../../src/core/types'
import create from '../../src/systems/powers/hail'
import { pulse } from '../../src/systems/powers/hail/pulse'
import { surface } from '../../src/systems/powers/hail/track'

function square(r: number): XZ[] {
  return [[-r,-r],[r,-r],[r,r],[-r,r]]
}

function setup(water = false) {
  const map: MapData = {
    id: 'test', name: 'test', country: '', radius: 1000, lat: 0, lon: 0, roads: [], attribution: '',
    buildings: water ? [] : [{ outline: square(45), height: 93, steps: [[22, square(12)]] }],
    areas: water ? [{ kind: 'water', outline: square(900) }] : [],
  }
  const frame: Frame = {
    dt: 1/60, time: 0, realTime: 0, realDt: 1/60, speed: 1, paused: false, mode: 'orbit', disasters: [],
    shake: 0, muted: true, volume: 0, daylight: 1, wind: new T.Vector2(6,-2),
    sun: new T.Vector3(-1,.43,.1).normalize(), reducedMotion: false,
  }
  const hits: Hit[] = [], shakes: number[] = []
  const ctx: Context = {
    root: new T.Group(), scene: new T.Scene(), camera: new T.PerspectiveCamera(48, 1.6, .35, 14000),
    city: prepareCity(map), frame, tier: 'high', mobile: false,
    canvas: {} as HTMLCanvasElement, renderer: {} as T.WebGLRenderer,
    hit: h => hits.push(h), shake: a => shakes.push(a), emit() {}, waterHeight: () => -1.8,
  }
  ctx.camera.position.set(0, 326, 885)
  ctx.camera.lookAt(0, 45, 0)
  return { ctx, frame, hits, shakes }
}

function storm(seed: number, strength = 1): Disaster {
  return {
    id: 1, type: 'hail', seed, x: 0, y: 0, z: 0, ox: 0, oz: 0, dx: 0, dz: -1,
    age: 0, strength, radius: 163 * (.24 + .76 * strength), duration: 11,
  }
}

function layer(ctx: Context, name: string) {
  return ctx.root.getObjectByName('Hail | ' + name) as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
}

function run(d: Disaster, calm = false) {
  const { ctx, hits, shakes, frame } = setup()
  frame.reducedMotion = calm
  const ticks: number[] = []
  for (let i = 1; i <= 660; ++i) {
    frame.time = d.age = i * (1/60)
    const n = hits.length
    pulse(ctx, d, i)
    if (hits.length !== n) {
      assert.equal(hits.length, n + 1)
      ticks.push(i)
    }
  }
  return { hits, ticks, shakes }
}

test('seeded hail crosses the cursor with exactly 27 bounded fixed-step impacts', () => {
  for (const strength of [.5, 1, 1.6]) for (const seed of [0, 105323, 0xffff_ffff]) {
    const d = storm(seed, strength)
    const { hits, ticks, shakes } = run(d)
    const replay = run(storm(seed, strength), true)
    assert.deepEqual(replay.hits, hits)
    assert.deepEqual(replay.ticks, ticks)
    assert.equal(replay.shakes.length, 0)
    assert.equal(shakes.length, 7)
    assert.equal(hits.length, 27)
    assert.equal(new Set(hits.map(h => h.seed)).size, hits.length)
    assert.equal(ticks[13], 314)
    assert.deepEqual([hits[13].x,hits[13].y,hits[13].z], [0,93,0])
    for (const [i, h] of hits.entries()) {
      assert.ok(Math.abs(ticks[i] - (67 + 19 * i)) <= 5)
      assert.equal(h.type, 'hail')
      assert.ok(Math.hypot(h.x, h.z) + h.radius <= d.radius)
      assert.ok(h.radius > 0 && h.energy >= .23 * strength && h.energy <= 1.12 * strength)
      assert.equal(h.energy > .6 * strength, i % 4 === 1)
      assert.ok(Math.abs(Math.hypot(h.dx!, h.dz!) - 1) < 1e-6)
    }
    const travel = (h: Hit) => h.x * h.dx! + h.z * h.dz!
    assert.ok(travel(hits[0]) < -.52 * d.radius && travel(hits[26]) > .52 * d.radius)
  }
})

test('roof setbacks and earlier failures change the contact height at the same column', () => {
  const { ctx, hits } = setup()
  const d = storm(49876)
  assert.equal(surface(ctx, 28, 0).y, 22)
  const top = ctx.city.sections.at(-1)!
  top.phase = 'falling'
  pulse(ctx, d, 314)
  assert.equal(hits[0].y, top.y0)
  assert.deepEqual([hits[0].x, hits[0].z], [0, 0])
  ctx.groundDamage = () => -2.9
  assert.equal(surface(ctx, 80, 0).y, -2.9)
})

test('all contacts match their spray sites at the exact tick and leave melting ice', () => {
  const { ctx, frame, hits } = setup()
  const system = create(ctx), d = storm(9125)
  frame.disasters.push(d)
  const spray = layer(ctx, 'Ice spray').geometry
  const ice = layer(ctx, 'Rime').geometry
  const deposit = layer(ctx, 'Frozen spall').geometry
  let checked = 0
  for (let tick = 1; tick < 660; ++tick) {
    d.age = tick * (1/60)
    frame.time = 83 + d.age
    pulse(ctx, d, tick)
    const hit = hits[checked]
    if (hit) system.onEvent!({ kind: 'hit', hit })
    if (!hit && tick % 9) continue
    system.update!(frame)
    if (!hit) continue
    const flow = spray.getAttribute('flow'), site = spray.getAttribute('site')
    let matches = 0
    for (let i = 0; i < spray.instanceCount; ++i) {
      if (spray.getAttribute('state').getW(i) < 1 || flow.getZ(i) !== 0) continue
      ++matches
      assert.ok(Math.hypot(site.getX(i) - hit.x, site.getY(i) - hit.y, site.getZ(i) - hit.z) < .0001)
    }
    assert.equal(matches, 1, 'fresh impact at tick ' + tick)
    ++checked
  }
  assert.equal(checked, 27)
  frame.disasters.length = 0
  frame.time = 95
  system.update!(frame)
  assert.ok(deposit.instanceCount > 0)
  assert.equal(ice.instanceCount, 0)
  assert.equal(spray.instanceCount, 0)
  frame.time = 109
  system.update!(frame)
  assert.equal(deposit.instanceCount, 0)
  assert.equal(ctx.root.children[0].visible, false)
  system.dispose()
})

test('eight stacked cells share five draws, pause and replay exactly, and free the pool', () => {
  for (const mobile of [false, true]) {
    const { ctx, frame, hits } = setup()
    ctx.mobile = mobile
    const system = create(ctx)
    const group = ctx.root.children[0]
    const meshes = group.children as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>[]
    assert.equal(group.visible, false)
    frame.mode = 'street'
    ctx.camera.position.set(0, 1.7, 63)
    ctx.camera.lookAt(0, 3, 0)
    frame.time = 5
    for (let i = 1; i <= 8; i++) frame.disasters.push({ ...storm(i * 1349), age: 5, id: i })
    const snapshot = () => meshes.map(({geometry: g}) => {
      const n = g.instanceCount
      return ['flow','site','state'].map(key => Array.from(g.getAttribute(key).array.slice(0, n * 4)))
    })
    system.update!(frame)
    assert.equal(meshes.filter(m => m.visible).length, 5)
    const streaks = layer(ctx, 'Sleet').geometry
    assert.equal(streaks.instanceCount, 8)
    assert.ok(streaks.drawRange.count * 8 < (mobile ? 9000 : 23000) * 6)
    assert.equal(layer(ctx, 'Rain shafts').geometry.drawRange.count, 6)
    const before = snapshot()
    assert.ok(before.flat(2).every(Number.isFinite))
    frame.paused = true
    frame.realTime += 400
    frame.dt = 0
    system.update!(frame)
    assert.deepEqual(snapshot(), before)
    system.onEvent!({kind:'ui', action:'reset'})
    assert.equal(group.visible, false)
    assert.ok(meshes.every(m => m.geometry.instanceCount === 0))
    system.update!(frame)
    assert.deepEqual(snapshot(), before)
    assert.equal(hits.length, 0)
    let disposals = 0
    for (const m of meshes) {
      m.material.addEventListener('dispose', () => disposals++)
      m.geometry.addEventListener('dispose', () => disposals++)
    }
    meshes[0].material.uniforms.grain.value.addEventListener('dispose', () => disposals++)
    system.dispose()
    system.dispose()
    assert.equal(disposals, 11)
    assert.equal(ctx.root.children.length, 0)
  }
})

test('open water throws spray but never holds a deposit', () => {
  const { ctx, frame } = setup(true)
  const system = create(ctx)
  frame.time = 6
  frame.disasters.push({ ...storm(82), age: frame.time })
  system.update!(frame)
  assert.equal(layer(ctx, 'Frozen spall').geometry.instanceCount, 0)
  const g = layer(ctx, 'Ice spray').geometry
  assert.ok(g.instanceCount > 0)
  assert.ok(Math.abs(g.getAttribute('site').getY(0) + 1.8) < .0001)
  system.dispose()
})

test('the marked giant bounces, breaks up, and leaves street-scale ice after the storm', () => {
  const { ctx, frame } = setup()
  ctx.city = prepareCity({ ...ctx.city.map, buildings: [] })
  ctx.camera.position.set(0, 1.7, 23)
  ctx.camera.lookAt(0, 4, 0)
  frame.mode = 'street'
  const system = create(ctx), d = storm(44)
  const ice = layer(ctx, 'Rime').geometry, spray = layer(ctx, 'Ice spray').geometry
  const active = (g: T.InstancedBufferGeometry) => {
    const site = g.getAttribute('site'), state = g.getAttribute('state')
    for (let i = 0; i < g.instanceCount; ++i) {
      if (site.getX(i) === 0 && site.getZ(i) === 0 && state.getW(i) === 2) return i
    }
    return -1
  }
  frame.disasters.push(d)
  frame.time = d.age = 314/60
  system.update!(frame)
  const contact = active(ice)
  assert.ok(contact >= 0)
  const hop = ice.getAttribute('state').getX(contact)
  assert.ok(hop > .9 && ice.getAttribute('state').getY(contact) > 3)
  frame.time = d.age = frame.time + hop + .1
  system.update!(frame)
  assert.equal(active(ice), -1)
  assert.ok(active(spray) >= 0)
  frame.time = 12
  frame.disasters.length = 0
  system.update!(frame)
  assert.ok(ice.instanceCount > 0)
  for (let i = 0; i < ice.instanceCount; ++i) assert.equal(ice.getAttribute('state').getW(i), -1)
  ctx.camera.position.set(0, 2, 2100)
  ctx.camera.lookAt(0, 2, 2200)
  system.update!(frame)
  assert.equal(ctx.root.children[0].visible, false)
  system.dispose()
})
