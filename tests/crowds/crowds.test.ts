import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, BoxGeometry, ShaderLib } from 'three'
import type { Context, Disaster, MapData, Power, XZ } from '../../src/core/types'
import { prepareCity, containsArea } from '../../src/core/city'
import create from '../../src/systems/crowds/index'
import { buildWalks } from '../../src/systems/crowds/paths'
import { Residents } from '../../src/systems/crowds/people'
import { crowdRenderer } from '../../src/systems/crowds/render'
import { Clearance } from '../../src/systems/crowds/clearance'
import { clip, poseAtlas, samples } from '../../src/systems/crowds/gait'
import { figure } from '../../src/systems/crowds/figure'

function rect(x0: number, z0: number, x1: number, z1: number): XZ[] {
  return [[x0, z0], [x0, z1], [x1, z1], [x1, z0]]
}
function context(changes: Partial<MapData> = {}): Context {
  const city = prepareCity({
    id: 'test', name: '', country: '', lat: 0, lon: 0, radius: 500, attribution: '',
    buildings: [], areas: [],
    roads: [{ kind: 'primary', path: [[-230, 0], [230, 0]], width: 10 }],
    ...changes,
  })
  const camera = new PerspectiveCamera(64, 1.6, .15, 2000)
  camera.position.set(0, 1.7, 10)
  return { root: new Group(), city, tier: 'high', camera,
    frame: { mode: 'orbit', disasters: [] }, waterHeight: () => -1.8 } as unknown as Context
}

test('street paths avoid water, thin walls, asphalt and bridges, and meet at corners', () => {
  const ctx = context({
    buildings: [{ outline: rect(25, 5.1, 27, 10), height: 10 }],
    roads: [
      { kind: 'primary', path: [[-230, 0], [230, 0]], width: 10 },
      { kind: 'secondary', path: [[0, -170], [0, 170]], width: 8 },
      { kind: 'secondary', path: [[-100, -94], [100, -94]], width: 9, bridge: true },
    ],
    areas: [{ kind: 'water', outline: rect(-106, -20, -27, 15), holes: [rect(-85, -12, -61, 11)] }],
  })
  const walks = buildWalks(ctx.city)
  assert.ok(walks.some(w => w.a.exits.length > 1 || w.b.exits.length > 1))
  assert.ok(walks.some(w => w.a.x > -85 && w.b.x < -61), 'island remains walkable')
  for (const w of walks) for (let s = 0; s < w.length; s += .13) {
    const x = w.a.x + w.dx * s, z = w.a.z + w.dz * s
    assert.ok(Math.abs(x) > 4 && Math.abs(z) > 5)
    assert.equal(ctx.city.waterAt(x, z), false)
    assert.equal(ctx.city.at(x, z), undefined)
    if (Math.abs(w.dx) > .99) assert.ok(Math.abs(z) < 7.6)
  }
})

test('parks and plazas accept wanderers, with correct hole winding and no roads required', () => {
  const ctx = context({ roads: [], areas: [
    { kind: 'park', outline: rect(-105, -75, 90, 80), holes: [rect(-50, -33, 45, 47)] },
    { kind: 'plaza', outline: rect(100, -40, 172, 20).reverse() },
  ] })
  const r = new Residents(ctx)
  assert.ok(r.available > 15)
  for (let tick = 0; tick < 600; tick++) {
    r.step(1 / 60)
    if (tick % 6) continue
    for (const p of r.people) {
      assert.ok(p.path.park)
      assert.ok(ctx.city.map.areas.some(a => containsArea(p.x, p.z, a)))
    }
  }
})

test('walkers stay on the district mesh and take cover at a threatened dead end', () => {
  const ctx = context({ radius: 50 })
  const r = new Residents(ctx)
  const before = r.people.map(p => [p.x, p.z, p.speed, p.phase])
  assert.ok(before.length > 4)
  ctx.frame.disasters.push(disaster('lightning'))
  for (let i = 0; i < 420; i++) r.step(1 / 60)
  assert.ok(r.people.some(p => p.sheltering && p.bend > .95 && p.speed === 0))
  assert.ok(r.people.every(p => Math.abs(p.x) < 50 && Math.abs(p.z) < 50))
  r.reset()
  assert.deepEqual(r.people.map(p => [p.x, p.z, p.speed, p.phase]), before)
})

test('an empty district works without placeholder residents or invalid rescue counts', () => {
  const ctx = context({ roads: [] })
  const system = create(ctx)
  system.step!(1 / 60)
  system.update!(ctx.frame)
  assert.equal(system.available, 0)
  assert.equal(system.evacuate(0, 0, 1000), 0)
  system.dispose()
})

test('overlapping rescues are exact once, exclude flooded walkers, and reset', () => {
  const ctx = context()
  const sys = create(ctx), all = sys.available
  assert.ok(all > 20)
  const local = sys.availableWithin(0, 0, 55)
  assert.ok(local > 0 && local < all)
  assert.equal(sys.evacuate(0, 0, -2), 0)
  assert.equal(sys.evacuate(NaN, 0, 12), 0)
  assert.equal(sys.evacuate(0, 0, 55), local)
  assert.equal(sys.evacuate(0, 0, 55), 0)
  assert.equal(sys.available, all - local)
  assert.equal(sys.evacuated, local)
  ctx.waterHeight = () => .5
  assert.equal(sys.availableWithin(0, 0, 500), 0)
  assert.equal(sys.evacuate(0, 0, 500), 0)
  sys.update!(ctx.frame)
  const group = ctx.root.children[0]
  for (const mesh of group.children as InstancedMesh[]) assert.equal(mesh.count, 0)
  ctx.waterHeight = () => -1.8
  assert.equal(sys.evacuate(0, 0, 500), all - local)
  assert.equal(sys.available, 0)
  for (let i = 0; i < 120; i++) sys.step!(1 / 60)
  assert.equal(sys.availableWithin(0, 0, 500), 0)
  sys.onEvent!({ kind: 'ui', action: 'reset' })
  assert.equal(sys.available, all)
  assert.equal(sys.evacuated, 0)
  sys.dispose()
  assert.equal(ctx.root.children.length, 0)
})

function disaster(type: Power): Disaster {
  return { type, x: 0, y: 0, z: 0, dx: 1, dz: 0, age: 3, id: 1,
    duration: 8, radius: 200, seed: 1, ox: 0, oz: 0, strength: 1 }
}
test('all hazards prompt running or protective cover and the wave drives inland', () => {
  for (const type of ['meteor', 'quake', 'wave', 'tornado', 'singularity', 'lightning'] as Power[]) {
    const ctx = context(), r = new Residents(ctx)
    const d = disaster(type)
    ctx.frame.disasters.push(d)
    r.event({ kind: 'start', disaster: d })
    for (let i = 0; i < 96; i++) r.step(1 / 60)
    const affected = r.people.filter(p => p.x > 70 && p.x < 185)
    assert.ok(affected.length > 4)
    assert.ok(affected.every(p => p.dir > 0 && p.alert > 0 && p.speed > 2.6), type)
    assert.equal(r.evacuated, 0)
    ctx.frame.disasters.length = 0
    for (let i = 0; i < 560; i++) r.step(1 / 60)
    assert.ok(r.people.every(p => p.alert <= 0 && p.speed < 2), type)
  }
})

test('a blast keeps residents moving away after the cloud disperses and resets instantly',()=>{
  const ctx=context(),r=new Residents(ctx)
  const heat={x:0,y:0,z:0,type:'atomic' as const,radius:38,reach:670,innerRadius:0,energy:3.6,seed:1024}
  r.event({kind:'hit',hit:heat})
  for(let i=1;i<24;i++)r.event({kind:'hit',hit:{...heat,radius:(i+1)*28,innerRadius:i*28}})
  for(let t=0;t<60*24;t++)r.step(1/60)
  const nearby=r.people.filter(p=>Math.abs(p.x)<290)
  assert.ok(nearby.length>0)
  assert.ok(nearby.every(p=>p.alert>0))
  assert.equal(r.evacuated,0)
  r.event({kind:'ui',action:'reset'})
  for(let i=0;i<24;i++)r.step(1/60)
  assert.ok(r.people.every(p=>p.alert<=0))
})

test('nearby pedestrians steer around a streamed lamp without crossing the curb', () => {
  const ctx = context(), r = new Residents(ctx)
  const p = r.people.find(p => Math.abs(p.x) < 60 && p.speed > 0)!
  ctx.camera.position.set(p.x, 1.7, p.z + 4)
  const group = new Group(), lamp = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1)
  group.name = 'streets'; lamp.name = 'streets/lamp'
  group.add(lamp); ctx.root.add(group)
  const x = p.x + p.dir * 2, z = p.z
  lamp.setMatrixAt(0, new Matrix4().makeTranslation(x, .16, z))
  let closest = Infinity
  for (let i = 0; i < 150; i++) {
    r.step(1 / 60)
    closest = Math.min(closest, Math.hypot(p.x - x, p.z - z))
    assert.ok(Math.abs(p.z) > 5 && Math.abs(p.z) <= 7.6)
  }
  assert.ok(closest >= .45)
  lamp.dispose(); lamp.material.dispose(); lamp.geometry.dispose()
})

test('first unpaused street frame clears tree guards and planters after teleport', () => {
  for (const fixture of ['streets/tree', 'streets/near', 'streets/mid', 'botany/stoneware']) {
    const ctx = context(), r = new Residents(ctx)
    const group = new Group()
    group.name = fixture.startsWith('streets/') ? 'streets' : 'Botany'
    const prop = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1)
    prop.name = fixture
    group.add(prop)
    ctx.root.add(group)
    const view = crowdRenderer(ctx, r)
    const p = r.people.find(p => Math.abs(p.x) < 60 && p.speed > 0)!
    const { x, z } = p
    prop.setMatrixAt(0, new Matrix4().makeTranslation(x, .16, z))
    ctx.frame.mode = 'street'
    ctx.frame.paused = true
    ctx.camera.position.set(x, 1.7, z + 4)
    view.draw(ctx.frame)
    assert.equal(p.z, z)
    ctx.frame.paused = false
    view.draw(ctx.frame)
    assert.ok(Math.abs(p.z - z) > .83, fixture)
    assert.equal(p.oldZ, p.z)
    assert.ok(Math.abs(p.z) > 5 && Math.abs(p.z) < 7.6)
    view.dispose()
    prop.dispose(); prop.geometry.dispose(); prop.material.dispose()
  }
})

test('rendered feet and rescue availability follow the same crater and flood heights', () => {
  const ctx = context()
  const crowd = create(ctx)
  ctx.groundDamage = () => -.9
  crowd.update!(ctx.frame)
  const street = ctx.root.children[0].children[0] as InstancedMesh
  assert.ok(street.count > 0)
  assert.ok(Math.abs(street.instanceMatrix.array[13] + .897) < .0001)
  assert.equal(crowd.availableWithin(0, 0, 500), crowd.available)
  ctx.waterHeight = () => -.5
  crowd.update!(ctx.frame)
  assert.equal(street.count, 0)
  assert.equal(crowd.evacuate(0, 0, 500), 0)
  ctx.groundDamage = () => undefined
  assert.equal(crowd.evacuate(0, 0, 500), crowd.evacuated)
  assert.ok(crowd.evacuated > 0 && crowd.available === 0)
  crowd.dispose()
})

test('a planter beside a guarded tree leaves an open corridor towards the adjoining plaza', () => {
  // Sidewalk width, trunk position and setback mirror the NYC street camera.
  const ctx = context({ roads: [{ kind: 'primary', path: [[-40, 0], [40, 0]], width: 6.8 }],
    areas: [{ kind: 'plaza', outline: rect(-39, 6.4, 39, 32) }] })
  const path = buildWalks(ctx.city).find(p => !p.park && p.a.z > 0)!
  const obstacles = new Clearance(ctx)
  const trunk = path.a.z - .378
  for (const [name, prop, x, z] of [
    ['streets', 'streets/tree', 0, trunk], ['Botany', 'botany/stoneware', -1.94, path.a.z - .78],
  ] as const) {
    const group = new Group()
    group.name = name
    const item = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1)
    item.name = prop
    item.setMatrixAt(0, new Matrix4().makeTranslation(x, .16, z))
    group.add(item)
    ctx.root.add(group)
  }
  obstacles.sample()
  for (let x = 1.14; x > -1.14; x -= .06) {
    const side = obstacles.steer(path, x - path.a.x, -.351)
    assert.ok(path.a.z + side > trunk + .96, 'clear the guard at ' + x)
  }
})

test('both gaits plant the stance foot and preserve arm, knee and ankle contacts', () => {
  const texture = poseAtlas(), data = texture.image.data as Float32Array
  for (let row = 0; row < 2 * samples + 2; row++) {
    function point(joint: number, y: number, z = 0) {
      const b = row * 64 + joint * 4
      return [data[b] * y - data[b + 1] * z + data[b + 2], data[b + 1] * y + data[b] * z + data[b + 3]]
    }
    for (const [joint, y] of [[3, .51], [4, .09], [6, 1.128], [8, .51], [9, .09], [11, 1.128]]) {
      const a = point(joint, y), b = point(joint + 1, y)
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < .01)
    }
    if (row < 2) continue
    const t = (row - 2) % samples / samples, run = row >= 2 + samples
    const sole = Math.min(point(5, .001, .182)[0], point(5, .001, -.08)[0])
    assert.ok(sole > -.006)
    if (t > .06 && t < (run ? .22 : .4)) {
      assert.ok(Math.abs(sole) < .01)
      assert.ok(Math.abs(point(5, .09)[1] + t * (run ? 2.42 : 1.42) - (run ? .33 : .398)) < .00001)
    }
  }
  const state = new Float32Array(4)
  for (let s = 0; s < 5; s += .07) for (let phase = -.33; phase <= 1; phase += .031) {
    clip(state, 0, phase, s, 0)
    assert.ok(state[0] >= 0 && state[0] < 130 && state[1] >= 0 && state[1] < 130)
    assert.ok(state[2] >= 0 && state[2] <= 1)
  }
  texture.dispose()
})

test('all LOD meshes have valid normals, bounded triangles and a shared animated depth pass', () => {
  for (const level of [0, 1, 2]) {
    const g = figure(level)
    g.computeBoundingBox()
    assert.ok(g.boundingBox!.max.y > 1.74 && g.boundingBox!.max.y < 1.8)
    assert.ok(g.index!.count / 3 <= [5500, 2200, 180][level])
    assert.ok(g.attributes.normal.array.every(Number.isFinite))
    assert.equal(g.attributes.position.count, g.attributes.jointDye.count)
    g.dispose()
  }
  const ctx = context()
  const sys = create(ctx)
  sys.update!(ctx.frame)
  const group = ctx.root.children[0]
  assert.equal(group.children.length, 4)
  const mesh = group.children[0] as InstancedMesh
  assert.ok(mesh.count > 0)
  assert.ok(mesh.castShadow && mesh.receiveShadow)
  for (const [material, source] of [[mesh.material, ShaderLib.standard], [mesh.customDepthMaterial, ShaderLib.depth]] as const) {
    const shader = { uniforms: {}, vertexShader: source.vertexShader }
    if (!material || Array.isArray(material)) assert.fail()
    material.onBeforeCompile(shader as never, ctx.renderer)
    assert.match(shader.vertexShader, /transformed.yz = limb/)
    assert.match(shader.vertexShader, /vec4 pigment = texelFetch/)
    assert.ok('crowdPose' in shader.uniforms && 'crowdDye' in shader.uniforms)
  }
  ctx.frame.mode = 'globe'
  sys.update!(ctx.frame)
  assert.equal(group.visible, false)
  sys.dispose()
})
