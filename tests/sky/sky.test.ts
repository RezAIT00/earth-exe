import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import sharp from 'sharp'
import * as T from 'three'
import type { Context, Disaster, Frame, Tier } from '../../src/core/types'
import create from '../../src/systems/sky/index'
import { solarDirection } from '../../src/systems/sky/weather'

function fixture(tier: Tier = 'high', mobile = false, id = 'nyc') {
  const scene = new T.Scene()
  const root = new T.Group()
  scene.add(root)
  const camera = new T.PerspectiveCamera(48, 16 / 9, 2, 14000)
  camera.position.set(-975, 600, 730)
  camera.lookAt(-40, 113, -135)
  const frame: Frame = {
    dt: 1 / 60, time: 0, realDt: 1 / 60, realTime: 0, paused: false, speed: 1,
    mode: 'orbit', disasters: [], daylight: 1, wind: new T.Vector2(6, -2),
    sun: new T.Vector3(-.56, .52, .65).normalize(), shake: 0,
    reducedMotion: false, muted: false, volume: 1,
  }
  const renderer = {
    shadowMap: { enabled: false, type: T.BasicShadowMap, needsUpdate: false },
    capabilities: { maxTextureSize: 8192 }, extensions: { has: () => true },
  }
  const original = new T.Fog(0xff0000)
  scene.fog = original
  scene.background=new T.Color(0xccd5d9)
  const city = {map: {id}, nearby: () => []}
  const system = create({ camera, frame, scene, root, renderer, tier, mobile, city } as unknown as Context)
  const sun = root.children.find(child => child instanceof T.DirectionalLight)!
  const fill = root.children.find(child => child instanceof T.HemisphereLight)!
  const points = root.children.filter(child => child instanceof T.PointLight)
  const dome = root.children.find(child => child instanceof T.Mesh) as T.Mesh<T.BoxGeometry, T.ShaderMaterial>
  const fog = scene.fog as unknown as T.FogExp2
  const update = () => system.update!(frame)
  return { camera, frame, scene, root, renderer, original, system, sun, fill, points, dome, fog, update }
}

test('the opaque reflection buffer clears to the night horizon and restores its previous daylight color',()=>{
  const sky=fixture()
  sky.frame.daylight=.045
  sky.update()
  assert.equal(sky.scene.background,sky.fog.color)
  assert.ok(sky.fog.color.r<.08)
  sky.system.dispose()
  assert.ok(sky.scene.background instanceof T.Color&&sky.scene.background.getHex()===0xccd5d9)
})

test('summer lighting is district-specific, stays aligned and rejoins shared weather and dusk curves', () => {
  const summer = fixture('high', false, 'evanston')
  const urban = fixture()
  const setDay = (value: number) => {
    for (const f of [summer, urban]) {
      f.camera.position.set(0, 1.7, 0)
      f.frame.mode = 'street'
      f.frame.daylight = value
      solarDirection(value, f.frame.sun)
      f.update()
    }
    const source = summer.dome.material.uniforms.elevationScale.value
    const { x, y, z } = summer.frame.sun
    assert.ok(Math.abs(source * y / Math.hypot(x, z) - .44) < 1e-6)
    assert.ok(summer.sun.position.clone().sub(summer.sun.target.position).normalize().distanceTo(summer.frame.sun) < 1e-8)
  }
  setDay(1)
  assert.equal(summer.dome.material.defines.SUMMER_SKY, 1)
  assert.equal(urban.dome.material.defines.SUMMER_SKY, undefined)
  assert.ok(summer.sun.color.g > urban.sun.color.g && summer.sun.color.b > urban.sun.color.b)
  assert.ok(summer.fill.groundColor.g > summer.fill.groundColor.r)
  assert.ok(summer.fog.density < urban.fog.density)
  assert.ok(Math.exp(-((summer.fog.density * 800) ** 2)) > .95)
  assert.equal(summer.sun.shadow.camera.right, 48)
  assert.equal(urban.sun.shadow.camera.right, 64)
  for (const day of [.56, .41, 0]) {
    setDay(day)
    assert.ok(summer.sun.color.equals(urban.sun.color))
    assert.ok(summer.fog.color.equals(urban.fog.color))
    assert.equal(summer.sun.intensity, urban.sun.intensity)
  }
  for (const f of [summer, urban]) f.frame.disasters.push({
    type: 'tornado', age: 2, duration: 12, x: 0, y: 0, z: 0, radius: 170,
    id: 1, strength: 1, seed: 3, ox: 0, oz: 0, dx: 0, dz: 1,
  })
  setDay(1)
  assert.equal(summer.frame.storm, 1)
  assert.ok(summer.sun.color.equals(urban.sun.color))
  assert.equal(summer.fog.density, urban.fog.density)
  summer.system.dispose()
  urban.system.dispose()
})

test('new residential trim refreshes a stationary shadow map, and disposal releases the group listeners', t => {
  const { frame, camera, root, system, sun, update } = fixture('low', false, 'evanston')
  const group = new T.Group()
  group.name = 'Residential neighbourhood'
  const remove = t.mock.method(group, 'removeEventListener')
  root.add(group)
  frame.mode = 'street'
  frame.dt = 0
  frame.paused = true
  camera.position.set(0, 1.7, 0)
  update()
  const shadow = sun.shadow
  assert.equal(2 * shadow.camera.right / shadow.mapSize.x, .0625)
  shadow.needsUpdate = false
  const trim = new T.Object3D()
  group.add(trim)
  frame.realTime += .08
  update()
  assert.equal(shadow.needsUpdate, false)
  frame.realTime += .14
  update()
  assert.equal(shadow.needsUpdate, true)
  shadow.needsUpdate = false
  group.remove(trim)
  frame.realTime += 1
  update()
  assert.equal(shadow.needsUpdate, true)
  system.dispose()
  assert.equal(group.parent, root)
  assert.deepEqual(remove.mock.calls.map(call => call.arguments[0]), ['childadded', 'childremoved'])
})

test('fog, radiance, sky and light follow the shared frame in both directions', () => {
  const { fog, frame, sun, fill, dome, scene, update, system } = fixture()
  const uniforms = dome.material.uniforms
  assert.equal(fog.color, uniforms.horizon.value)
  assert.ok(Math.exp(-((fog.density * 800) ** 2)) > .93)
  assert.ok(Math.exp(-((fog.density * 5000) ** 2)) < .08)
  assert.equal(dome.material.depthWrite, false)
  assert.equal(dome.frustumCulled, false)
  const day = fog.color.clone()
  let previous = Infinity
  const dir = new T.Vector3(.5, .45, -.78).normalize()
  frame.sun.copy(dir)
  for (let i = 100; i >= 0; i--) {
    frame.daylight = i / 100
    update()
    const intensity = sun.intensity + fill.intensity + scene.environmentIntensity
    assert.ok(intensity < previous && intensity > 0)
    previous = intensity
    assert.ok(sun.position.clone().sub(sun.target.position).normalize().distanceTo(dir) < 1e-8)
    assert.ok(uniforms.sun.value.distanceTo(dir) < 1e-8)
    assert.ok(frame.sun.equals(dir))
  }
  assert.ok(sun.color.b > sun.color.r && fog.color.b < .15)
  frame.daylight = 1
  update()
  assert.ok(sun.color.r > sun.color.b && fog.color.equals(day))
  system.dispose()
})

test('twilight keeps sun and panorama aligned, then storm, pause and reset restore the same lighting', () => {
  const { frame, fog, sun, dome, system, update } = fixture()
  const { uniforms } = dome.material
  frame.time = 2
  for (const day of [1, .6, .43, .3, 0, .56]) {
    frame.daylight = day
    solarDirection(day, frame.sun)
    update()
    const direction = sun.position.clone().sub(sun.target.position).normalize()
    assert.ok(direction.distanceTo(uniforms.sun.value) < 1e-8)
    assert.ok(direction.distanceTo(frame.sun) < 1e-8)
    assert.ok(direction.y > 0)
  }
  const clear = [sun.intensity, fog.density]
  frame.disasters.push({
    type: 'tornado', age: 2, duration: 12, x: 0, y: 1, z: 0, radius: 180,
    id: 1, strength: 1, seed: 3, ox: 0, oz: 0, dx: 0, dz: -1,
  })
  update()
  assert.equal(frame.storm, 1)
  assert.equal(uniforms.weather.value.x, 1)
  assert.ok(sun.intensity < clear[0] * .15 && fog.density > clear[1])
  const drift = uniforms.drift.value.clone()
  frame.realTime = 12
  frame.dt = 0
  update()
  assert.ok(drift.equals(uniforms.drift.value))
  frame.reducedMotion = true
  frame.disasters.length = 0
  system.onEvent!({kind: 'ui', action: 'reset'})
  update()
  assert.equal(uniforms.drift.value.length(), 0)
  assert.equal(frame.storm, 0)
  assert.deepEqual([sun.intensity, fog.density], clear)
  system.dispose()
})

test('one stable shadow projection tracks roofs and streets, with bounded invalidation', () => {
  const { camera, frame, sun, scene, update, system } = fixture()
  const shadow = sun.shadow
  assert.equal(shadow.autoUpdate, false)
  assert.equal(shadow.mapSize.x, 3072)
  const centre = new T.Vector3(190, 391, 214)
  camera.position.copy(centre).add(new T.Vector3(0, 96, 128))
  camera.lookAt(centre)
  camera.near = .32
  update()
  function projected() {
    scene.updateMatrixWorld()
    shadow.updateMatrices(sun)
    shadow.needsUpdate = false
    return centre.clone().applyMatrix4(shadow.matrix)
  }
  const a = projected()
  assert.ok(Math.abs(a.x - .5) < .001 && Math.abs(a.y - .5) < .001)
  camera.position.x += .15
  update()
  assert.ok(!shadow.needsUpdate)
  assert.ok(projected().equals(a))
  camera.position.x += 84
  update()
  assert.ok(shadow.needsUpdate)
  const b = projected()
  for (const delta of [a.x - b.x, a.y - b.y]) {
    const pixels: number = delta * shadow.mapSize.x
    assert.ok(Math.abs(pixels - Math.round(pixels)) < 1e-7)
  }
  frame.mode = 'street'
  camera.position.set(0, 1.7, 0)
  camera.lookAt(0, 1.7, -1)
  update()
  assert.ok(shadow.needsUpdate && shadow.camera.right < 220)
  projected()
  system.onEvent!({ kind: 'hit', hit: { type: 'quake', x: 0, y: 0, z: 0, seed: 4, radius: 75, energy: 1 } })
  frame.realTime += .02
  update()
  assert.equal(shadow.needsUpdate, false)
  frame.realTime += .07
  update()
  assert.equal(shadow.needsUpdate, true)
  projected()
  frame.time = frame.realTime = 10
  update()
  assert.equal(shadow.needsUpdate, false)
  system.dispose()
})

test('a tree-only impact keeps the aerial shadow cache moving through the landing', () => {
  const { system, frame, sun, update } = fixture('low', true, 'evanston')
  update()
  const shadow=sun.shadow
  system.onEvent!({kind:'hit',hit:{type:'meteor',x:400,z:201,y:1,seed:9,radius:140,energy:1}})
  for(const t of [.4,.68,1.18,1.56,1.83,2.49]){
    shadow.needsUpdate=false
    frame.time=frame.realTime=t
    update()
    assert.equal(shadow.needsUpdate,t<2)
  }
  system.dispose()
})

test('moving street casters refresh at a capped rate and stop while paused', () => {
  for (const tier of ['low', 'high'] as const) {
    const { camera, root, frame, sun, update, system } = fixture(tier)
    camera.position.set(0, 1.7, 0)
    frame.mode = 'street'
    const actor = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), 1)
    actor.castShadow = true
    root.add(actor)
    update()
    const shadow = sun.shadow
    assert.equal(2 * shadow.camera.right / shadow.mapSize.x, tier === 'high' ? 1/24 : 1/12)
    shadow.needsUpdate = false
    actor.instanceMatrix.needsUpdate = true
    frame.realTime += .05
    update()
    assert.equal(shadow.needsUpdate, false)
    frame.realTime += .175
    frame.dt = 0
    frame.paused = true
    update()
    assert.equal(shadow.needsUpdate, false)
    frame.dt = 1 / 60
    frame.paused = false
    update()
    assert.equal(shadow.needsUpdate, true)
    shadow.needsUpdate = false
    frame.realTime += 1
    update()
    assert.equal(shadow.needsUpdate, false)
    system.dispose()
    actor.geometry.dispose()
    actor.material.dispose()
    actor.dispose()
  }
})

test('leaf coverage affects only the active street sun pass and follows wind between instance updates', () => {
  const { camera, root, frame, sun, system, scene, update, renderer } = fixture()
  const tree = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial({alphaTest: .265}), 1)
  tree.castShadow = true
  tree.name = 'streets/tree'
  const depth = tree.customDepthMaterial = new T.MeshDepthMaterial({alphaTest: .265})
  const before = tree.onBeforeShadow, after = tree.onAfterShadow
  root.add(tree)
  camera.position.set(0, 1.7, 0)
  frame.mode = 'street'
  update()
  const args = [renderer as unknown as T.WebGLRenderer, scene, camera, sun.shadow.camera,
    tree.geometry, depth, root] as const
  tree.onBeforeShadow(...args)
  assert.ok(depth.alphaTest > .5)
  assert.equal(tree.material.alphaTest, .265)
  tree.onAfterShadow(...args)
  assert.equal(depth.alphaTest, .265)
  sun.shadow.needsUpdate = false
  frame.realTime = frame.time = .2
  update()
  assert.equal(sun.shadow.needsUpdate, true)
  sun.shadow.needsUpdate = false
  frame.reducedMotion = true
  frame.realTime = frame.time = .4
  update()
  assert.equal(sun.shadow.needsUpdate, false)
  frame.mode = 'orbit'
  tree.onBeforeShadow(...args)
  assert.equal(depth.alphaTest, .265)
  tree.onAfterShadow(...args)
  system.dispose()
  assert.equal(tree.onBeforeShadow, before)
  assert.equal(tree.onAfterShadow, after)
  tree.geometry.dispose()
  tree.material.dispose()
  depth.dispose()
  tree.dispose()
})

test('pooled flashes match disaster timing, pause, reduced motion, fire and reset', () => {
  const { points, system, frame, camera, update } = fixture()
  assert.equal(points.length, 2)
  camera.position.set(0, 10, 80)
  const d: Disaster = {
    type: 'lightning', age: .14, duration: 2, x: 0, y: 1, z: 0, radius: 85,
    id: 1, strength: 1, seed: 3, ox: 0, oz: 0, dx: 0, dz: -1,
  }
  frame.disasters.push(d)
  const strength = () => { update(); return points[0].intensity }
  assert.equal(strength(), 0)
  d.age = .15
  const peak = strength()
  assert.ok(peak > 0 && points[0].color.b > points[0].color.r)
  frame.dt = 0
  frame.realTime += 2
  assert.equal(strength(), peak)
  for (const t of [.42, .86]) {
    d.age = t - .02
    assert.ok(strength() < peak * .1)
    d.age = t
    assert.equal(strength(), peak)
  }
  frame.reducedMotion = true
  assert.ok(strength() < peak * .1)
  frame.reducedMotion = false
  frame.disasters.push({ ...d, type: 'meteor', age: 1.55, x: 150, radius: 210 })
  update()
  assert.ok(points[1].intensity > 0 && points[1].color.r > points[1].color.b)
  frame.disasters.length = 0
  system.onEvent!({ kind: 'hit', hit: { type: 'burn', x: 0, y: 0, z: 0, seed: 1, radius: 18, energy: .4 } })
  system.onEvent!({ kind: 'vehicle', x: 80, y: 0, z: 0, seed: 8, force: 1 })
  update()
  assert.ok(points.every(p => p.intensity > 0 && p.color.r > p.color.b && !p.castShadow))
  system.onEvent!({ kind: 'ui', action: 'reset' })
  update()
  assert.ok(points.every(p => p.intensity === 0))
  system.dispose()
})

test('low tier and mobile cap resources and restore the previous scene exactly once', () => {
  for (const mobile of [false, true]) {
    const { root, scene, renderer, original, sun, points, dome, system } = fixture(mobile ? 'high' : 'low', mobile)
    assert.equal(points.length, 1)
    assert.equal(sun.shadow.mapSize.x, 1536)
    let count = 0
    const map = sun.shadow.map = new T.WebGLRenderTarget(1, 1)
    for (const resource of [map, dome.geometry, dome.material, dome.material.uniforms.clouds.value]) {
      resource.addEventListener('dispose', () => count++)
    }
    system.dispose()
    system.dispose()
    assert.equal(count, 4)
    assert.equal(root.children.length, 0)
    assert.equal(scene.fog, original)
    assert.equal(scene.environmentIntensity, 1)
    assert.equal(renderer.shadowMap.enabled, false)
    assert.equal(renderer.shadowMap.type, T.BasicShadowMap)
  }
})

test('one PMREM capture is reused and released, and late decoding cannot resurrect a disposed city', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap')
  let closes = 0, captures = 0, releases = 0
  const target = new T.WebGLCubeRenderTarget(1)
  target.addEventListener('dispose', () => releases++)
  t.mock.method(T.PMREMGenerator.prototype, 'fromScene', (source: T.Scene) => {
    captures++
    assert.equal(source.children.length, 1)
    return target
  })
  const files: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    files.push(url.split('/').pop()!)
    return new Response('mock image')
  })
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true,
    value: async () => ({ close() { closes++ } }),
  })
  try {
    const { scene, frame, update, system } = fixture()
    await setImmediate()
    assert.equal(scene.environment, target.texture)
    frame.daylight = 0
    frame.sun.set(1, .5, 0).normalize()
    update()
    assert.ok(scene.environmentRotation.y !== 0)
    system.dispose()
    assert.equal(scene.environment, null)
    assert.equal(scene.environmentRotation.y, 0)
    fixture('low', false, 'evanston').system.dispose()
    await setImmediate()
    assert.equal(captures, 1)
    assert.equal(releases, 1)
    // Summer replaces the daytime source without adding a new request.
    assert.deepEqual(files, ['clouds-4096.webp', 'gold-2048.webp', 'rain-2048.webp',
      'summer-2048.webp', 'gold-1024.webp', 'rain-1024.webp'])
    assert.equal(closes, 6)
  } finally {
    if (original) Object.defineProperty(globalThis, 'createImageBitmap', original)
    else Reflect.deleteProperty(globalThis, 'createImageBitmap')
  }
})

test('both local panoramas retain HDR near the prescribed solar direction', async () => {
  for (const width of [2048, 4096]) {
    const { data, info } = await sharp(`public/sky/clouds-${width}.webp`).raw().toBuffer({ resolveWithObject: true })
    assert.equal(info.width, width)
    assert.equal(info.height, width / 4)
    const y = Math.floor((1 - Math.atan2(.52, Math.hypot(.56, .65)) * 2 / Math.PI) * info.height)
    const radiance = (x: number) => (2 ** (6 * data[(y * width + x) * 3 + 1] / 255) - 1) / 8
    assert.ok(radiance(width / 2) > 6)
    assert.ok(radiance(0) < 1)
    assert.ok(Math.abs(radiance(0) - radiance(width - 1)) < .1)
  }
})

test('both summer sizes have the same solar centre, open blue sky and continuous longitude', async () => {
  for (const width of [2048, 4096]) {
    const { data, info } = await sharp(`public/sky/summer-${width}.webp`).raw().toBuffer({ resolveWithObject: true })
    assert.equal(info.width, width)
    assert.equal(info.height, width / 4)
    const sunRow = Math.floor((1 - Math.atan(.44) * 2 / Math.PI) * info.height)
    const value = (x: number, y: number, c: number) =>
      (2 ** (6 * data[(y * width + x) * 3 + c] / 255) - 1) / 8
    assert.ok(value(width / 2, sunRow, 1) > 6)
    const y = Math.round(info.height * .47)
    const x = Math.round(width * .08)
    assert.ok(value(x,y,2) > value(x,y,1) * 1.6)
    assert.ok(value(x,y,1) > value(x,y,0) * 1.3)
    let meanSeam = 0
    for (let row = 0; row < info.height; row++) {
      meanSeam += Math.abs(value(0,row,1) - value(width-1,row,1)) / info.height
    }
    assert.ok(meanSeam < .033)
  }
})
