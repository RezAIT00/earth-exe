import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Disaster, Hit } from '../../src/core/types'
import create from '../../src/systems/powers/wrecking'
import { pulse } from '../../src/systems/powers/wrecking/pulse'
import { BLOWS, LENGTH, swingAngle, target } from '../../src/systems/powers/wrecking/swing'

function strike(strength = 1, id = 1): Disaster {
  return { type:'wrecking', x:0, y:32, z:0, ox:0, oz:0, dx:.6, dz:-.8, age:0, duration:7,
    radius:21 * (.24 + .76 * strength), seed:(56231 * id) >>> 0, strength, id }
}

function scene(low = false) {
  const hits: Hit[] = []
  const city = prepareCity({ id:'mill', name:'Mill', country:'', lat:0, lon:0, radius:1800,
    buildings:[{height:60, outline:[[-32,0],[32,0],[32,-27],[-32,-27]], steps:[[55,[[-30,-1],[30,-1],[30,-26],[-30,-26]]]]}],
    roads:[], areas:[], attribution:'' })
  const camera = new T.PerspectiveCamera(48, 16 / 9, .35, 14000)
  camera.position.set(-120, 84, 160)
  camera.lookAt(0, 32, 0)
  camera.updateMatrixWorld()
  const ctx = {
    camera, city, root:new T.Group(), mobile:low, tier:low ? 'low' : 'high',
    hit(h: Hit) { hits.push(h) },
    frame:{ disasters:[], dt:1/60, time:0, daylight:1, mode:'orbit', paused:false,
      wind:new T.Vector2(6,-2), sun:new T.Vector3(0,1,0), reducedMotion:false }
  } as unknown as Context
  return { ctx, hits }
}

function close(a: number, b: number, epsilon = .00003) {
  assert.ok(Math.abs(a - b) < epsilon, `${a} is not within ${epsilon} of ${b}`)
}

test('three forward contacts with rising momentum, no return hits or renderer dependency', () => {
  for (const strength of [.5, 1, 1.6]) {
    const { ctx, hits } = scene()
    const d = strike(strength)
    const run = () => {
      const ticks: number[] = []
      for (let i = 1; i <= 420; i++) {
        d.age = i / 60
        const before = hits.length
        pulse(ctx, d, i)
        if (hits.length > before) ticks.push(i)
      }
      assert.deepEqual(ticks, [77, 218, 334])
      return hits.splice(0)
    }
    const first = run()
    assert.equal(first.length, 3)
    assert.equal(new Set(first.map(h => h.seed)).size, 3)
    assert.deepEqual(first.map(h => h.energy), [.82, .98, 1.18].map(e => e * strength))
    let speed = 0
    for (const [i, hit] of first.entries()) {
      const k = BLOWS[i]
      close(swingAngle(k), -.195)
      const inbound = swingAngle(k) - swingAngle(k - 1)
      assert.ok(inbound > speed)
      speed = inbound
      assert.ok(swingAngle(k + 1) > swingAngle(k))
      assert.ok(swingAngle(k + 12) < swingAngle(k))
      assert.deepEqual([hit.type, hit.x, hit.y, hit.z, hit.radius], ['wrecking', 0, 32, 0, d.radius])
      close(Math.hypot(hit.dx!, hit.dz!), 1)
      assert.ok(hit.dz! < -.7)
    }
    ctx.city.buildings[0].collapsed = true
    for (const s of ctx.city.sections) s.phase = 'gone'
    assert.deepEqual(run(), first)
  }
})

test('a wall, a roof, the base of a wall and the street share the selected contact point', () => {
  const { ctx } = scene()
  const seam = ctx.city.sections[0].y1
  for (const [y, z, height] of [[32, 0, 32], [seam, 0, seam], [60, -10, 72.6], [3, 0, 12.6], [0, 28, 12.6]]) {
    const d = { ...strike(), y, z, oz:z }
    const a = target(d, ctx.city)
    const angle = swingAngle(BLOWS[0])
    const x0 = a.px + a.r * LENGTH * Math.sin(angle) * a.dx
    const z0 = a.pz + a.r * LENGTH * Math.sin(angle) * a.dz
    const y0 = a.py - a.r * LENGTH * Math.cos(angle)
    close(y0, height)
    close(Math.hypot(x0 - d.x, y0 - d.y, z0 - d.z), a.r)
    if (y === 32) { close(x0, d.x); close(z0, d.z + a.r) }
  }
})

test('the swing travels across the opening view and stays legible at the farthest home distance', () => {
  const { ctx } = scene()
  const system = create(ctx)
  const ball = ctx.root.getObjectByName('Wrecking / striking weight and pendant') as T.InstancedMesh
  const d = { ...strike(), dx:0, dz:-1 }
  ctx.frame.disasters.push(d)
  for (const [height, pitch, distance] of [[8,.31,210],[125,.34,1150]]) {
    const camera = ctx.camera
    camera.position.set(0, height + Math.sin(pitch) * distance, Math.cos(pitch) * distance)
    camera.lookAt(0, height, 0)
    camera.updateMatrixWorld()
    const locations = [0, 77, 161, 218, 287, 334].map(k => {
      ctx.frame.disasters[0] = { ...d, y:height, age:k / 60 }
      system.update!(ctx.frame)
      assert.ok(ball.visible)
      const matrix = new T.Matrix4()
      ball.getMatrixAt(0, matrix)
      const center = new T.Vector3().setFromMatrixPosition(matrix)
      const crown = center.clone().add(new T.Vector3(0, matrix.getMaxScaleOnAxis(), 0)).project(camera)
      center.project(camera)
      assert.ok(Math.abs(center.x) < .7 && Math.abs(crown.y) < 1)
      assert.ok((crown.y - center.y) * 1080 > 24)
      return center.x
    })
    assert.ok(Math.abs(locations[0] - locations[1]) * 960 > 25)
  }
  system.dispose()
})

for (const low of [true, false]) {
  test((low ? 'mobile' : 'high') + ' hoist, particle clock, pooling, replay and disposal', () => {
    const { ctx, hits } = scene(low)
    const system = create(ctx)
    const find = (name: string) => ctx.root.getObjectByName('Wrecking / ' + name)!
    const rig = find('demolition hoist')
    const body = find('striking weight and pendant') as T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>
    const block = find('overhead block') as T.InstancedMesh
    const dust = find('masonry dust') as T.Mesh<T.InstancedBufferGeometry>
    const sparks = find('hot scale') as T.Mesh<T.InstancedBufferGeometry>
    const tick = (k: number) => {
      ctx.frame.time = k / 60
      for (const d of ctx.frame.disasters) d.age = k / 60
      system.update!(ctx.frame)
    }
    const active = () => {
      const list: string[] = []
      rig.traverseVisible(o => { if (o instanceof T.Mesh) list.push(o.name) })
      return list
    }
    tick(0)
    assert.deepEqual(active(), [])
    const d = strike()
    ctx.frame.disasters.push(d)
    const a = new T.Matrix4(), b = new T.Matrix4(), c = new T.Vector3(), p = new T.Vector3()
    const velocities: number[] = []
    const aim = target(d, ctx.city)
    for (let i = 0; i < 420; i++) {
      const before = c.clone()
      tick(i)
      if (i < 77) assert.equal(sparks.visible || dust.visible, false)
      if (i > 360 && !body.visible) continue
      assert.equal(body.count, 1)
      body.getMatrixAt(0, a)
      block.getMatrixAt(0, b)
      c.setFromMatrixPosition(a)
      p.setFromMatrixPosition(b)
      close(c.distanceTo(p), LENGTH * aim.r, .0001)
      close(new T.Vector3(0, LENGTH, 0).applyMatrix4(a).distanceTo(p), 0, .0001)
      if (i < 346) close(p.y, aim.py)
      if (BLOWS.some(k => k === i)) {
        close(c.distanceTo(new T.Vector3(d.x, d.y, d.z)), aim.r)
        velocities.push(c.distanceTo(before))
        const direction = c.clone().sub(before).setY(0).normalize()
        close(direction.x, aim.dx); close(direction.z, aim.dz)
        assert.ok(sparks.visible && dust.visible)
      }
    }
    assert.ok(velocities[0] < velocities[1] && velocities[1] < velocities[2])
    assert.equal(hits.length, 0)
    assert.ok(body.geometry.index!.count / 3 < (low ? 8500 : 26000))
    assert.ok(body.material.normalMap instanceof T.DataTexture)
    assert.equal(body.material.normalMap.image.width, low ? 128 : 256)
    for (const mesh of [body, block]) for (const attribute of Object.values(mesh.geometry.attributes))
      assert.ok(attribute.array.every(Number.isFinite))
    tick(420)
    assert.deepEqual(active(), [])
    const fill = () => {
      ctx.frame.disasters = Array.from({length:8}, (_, i) => strike(.6 + .09 * i, i + 1))
      tick(81)
    }
    fill()
    assert.equal(body.count, 8)
    assert.ok(active().length <= 5)
    const snapshot = () => [body.instanceMatrix.array.slice(), dust.geometry.attributes.originRadius.array.slice(),
      sparks.geometry.attributes.trailAge.array.slice()]
    const original = snapshot()
    const count = sparks.geometry.instanceCount
    assert.ok(count > 0 && count <= (low ? 42 : 94) * 8)
    ctx.frame.paused = true
    ctx.frame.dt = 0
    system.update!(ctx.frame)
    assert.deepEqual(snapshot(), original)
    ctx.frame.reducedMotion = true
    tick(81)
    assert.ok(sparks.geometry.instanceCount < count)
    ctx.frame.paused = ctx.frame.reducedMotion = false
    ctx.frame.disasters.length = 0
    system.onEvent!({kind:'ui', action:'reset'})
    assert.deepEqual(active(), [])
    fill()
    assert.deepEqual(snapshot(), original)
    ctx.camera.lookAt(-120, 1000, 160)
    ctx.camera.updateMatrixWorld()
    tick(90)
    assert.deepEqual(active(), [])
    let disposed = 0
    const resources = [body.geometry, block.geometry, body.material, body.material.normalMap!, dust.geometry, sparks.geometry]
    for (const resource of resources) resource.addEventListener('dispose', () => disposed++)
    system.dispose()
    assert.equal(disposed, resources.length)
    assert.equal(ctx.root.children.length, 0)
  })
}
