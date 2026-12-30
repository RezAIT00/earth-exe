import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import type { Building, Context, Frame } from '../../src/core/types'
import { createIrradianceField } from '../../src/systems/sky/irradiance'
import { createLighting } from '../../src/systems/sky/lighting'
import { solarDirection, Weather } from '../../src/systems/sky/weather'

function fixture() {
  const camera = new T.PerspectiveCamera()
  camera.position.set(0, 1.7, 0)
  const scene = new T.Scene()
  const root = new T.Group()
  scene.add(root)
  const frame = { realTime: 0, time: 0, wind: new T.Vector2(6, -2), disasters: [] } as unknown as Frame
  const b = {
    outline: [[1, 2], [1, 23], [8, 23], [8, 12], [26, 12], [26, 2]],
    sections: [{phase: 'intact'}],
  } as Building
  const city = { nearby: () => [b] }
  const ctx = { camera, scene, root, frame, city } as unknown as Context
  return { ctx, frame, camera, scene, root, b }
}

test('live ground plan follows concave walls, street LOD, collapse and reset in both tiers', () => {
  for (const low of [false, true]) {
    const { ctx, camera, b, frame } = fixture()
    const field = createIrradianceField(ctx, low)
    const tree = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), 1)
    tree.name = 'streets/near'
    tree.setMatrixAt(0, new T.Matrix4().makeTranslation(-5, 0, -5))
    field.collect(tree)
    field.update(frame)
    const { width } = field.texture.image
    const data = field.texture.image.data!
    assert.equal(width, low ? 256 : 512)
    function mask(x: number, z: number, channel = 0) {
      const i = Math.floor((x - field.window.x) * width / 160)
      const j = Math.floor((z - field.window.y) * width / 160)
      return data[(j * width + i) * 4 + channel]
    }
    const cloud = data.filter((_, i) => i % 4 === 3)
    assert.ok(new Set(cloud).size > 200)
    assert.equal(mask(5, 15), 255)
    assert.equal(mask(20, 15), 0)
    assert.equal(mask(20, 8), 255)
    assert.ok(mask(-5, -5, 2) > 128 && mask(-3, -5, 1) > 48)
    const version = field.texture.version
    frame.realTime = 1
    field.update(frame)
    assert.equal(field.texture.version, version)
    camera.position.x = 12
    field.update(frame)
    assert.equal(field.window.x, -60)
    assert.equal(mask(5, 15), 255)
    assert.equal(mask(20, 15), 0)
    tree.visible = false
    frame.realTime = 2
    field.update(frame)
    assert.equal(mask(-5, -5, 1), 0)
    assert.equal(mask(-5, -5, 2), 0)
    b.sections[0].phase = 'falling'
    field.onEvent({ kind: 'break', b, s: b.sections[0], x: 0, y: 0, z: 0, force: 1, seed: 42 })
    frame.realTime = 3
    field.update(frame)
    assert.equal(mask(5, 15), 0)
    b.sections[0].phase = 'intact'
    field.onEvent({kind: 'ui', action: 'reset'})
    field.update(frame)
    assert.equal(mask(5, 15), 255)
    assert.deepEqual(data.filter((_, i) => i % 4 === 3), cloud)
    camera.position.y = 200
    field.update(frame)
    assert.equal(field.window.z, 0)
    field.dispose()
    tree.geometry.dispose()
    tree.material.dispose()
    tree.dispose()
  }
})

test('sky hooks preserve custom shader code, follow the simulation clock, and leave Three untouched', () => {
  const { ctx, frame, scene, root } = fixture()
  const before = scene.onBeforeRender
  const chunk = T.ShaderChunk.lights_fragment_begin
  const weather = new Weather()
  const sun = solarDirection(1, new T.Vector3())
  const lighting = createLighting(ctx, true, sun)
  const mat = new T.MeshStandardMaterial()
  const mesh = new T.Mesh(new T.BoxGeometry(), mat)
  mesh.receiveShadow = true
  root.add(mesh)
  const hook = mat.onBeforeCompile = shader => { shader.fragmentShader += '\n// custom finish' }
  const key = mat.customProgramCacheKey = () => 'custom-finish'
  frame.time = 5
  lighting.update(frame, 1, weather)
  type Shader = Parameters<T.Material['onBeforeCompile']>[0]
  const shader = { fragmentShader: T.ShaderLib.standard.fragmentShader, uniforms: {} } as Shader
  mat.onBeforeCompile(shader, ctx.renderer)
  assert.match(shader.fragmentShader, /custom finish/)
  assert.match(shader.fragmentShader, /#define CITY_SKY_LITE/)
  assert.match(shader.fragmentShader, /citySunShadow\(directionalShadowMap/)
  assert.match(shader.fragmentShader, /directLight.color \*= citySkyTransmission/)
  assert.equal(mat.customProgramCacheKey(), 'custom-finish/sky-lite')
  assert.equal(shader.uniforms.citySkySun.value, sun)
  const wind = shader.uniforms.citySkyWind.value as T.Vector4
  const travel = wind.clone()
  assert.equal(wind.x, 30)
  frame.realTime = 10
  frame.paused = true
  lighting.update(frame, 1, weather)
  assert.ok(wind.equals(travel))
  weather.storm = 1
  lighting.update(frame, 1, weather)
  assert.ok(wind.z === 0 && wind.w === 0)
  weather.storm = 0
  frame.reducedMotion = true
  lighting.update(frame, 0, weather)
  assert.equal(wind.length(), 0)
  let released = 0
  shader.uniforms.citySkyField.value.addEventListener('dispose', () => released++)
  lighting.dispose()
  assert.equal(released, 1)
  assert.equal(mat.onBeforeCompile, hook)
  assert.equal(mat.customProgramCacheKey, key)
  assert.equal(scene.onBeforeRender, before)
  assert.equal(T.ShaderChunk.lights_fragment_begin, chunk)
  mesh.geometry.dispose()
  mat.dispose()
})

test('residential poles and gateposts darken their base without creating false canopy shade', () => {
  const { ctx, frame } = fixture()
  const field = createIrradianceField(ctx, false)
  const posts = ['Distribution poles', 'Garden / newel'].map((name, i) => {
    const post = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), 1)
    post.name = name
    post.setMatrixAt(0, new T.Matrix4().makeTranslation(i * 5, .16, 0))
    field.collect(post)
    return post
  })
  field.update(frame)
  const { data, width } = field.texture.image
  for (const [i, post] of posts.entries()) {
    const offset = 4 * ((width + 1) * width / 2 + i * 5 * width / 160)
    assert.equal(data![offset + 1], 0)
    assert.ok(data![offset + 2] > 128)
    post.geometry.dispose()
    post.material.dispose()
    post.dispose()
  }
  field.dispose()
})

test('the neighbourhood canopy contributes to sky occlusion until a tree falls', () => {
  const { ctx, frame } = fixture()
  const field = createIrradianceField(ctx, false)
  const tree = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), 1)
  const growth = new T.InstancedBufferAttribute(new Float32Array(4), 4)
  tree.geometry.setAttribute('growth', growth)
  tree.name = 'canopy/mature'
  tree.setMatrixAt(0, new T.Matrix4().makeTranslation(0, .16, 0))
  field.collect(tree)
  field.update(frame)
  const image = field.texture.image
  const centre = 4 * (image.width + 1) * (image.width / 2)
  assert.ok(image.data![centre + 1] > 200)
  assert.ok(image.data![centre + 2] > 128)
  growth.setW(0, 1)
  tree.instanceMatrix.needsUpdate = true
  frame.realTime += .2
  field.update(frame)
  assert.equal(image.data![centre + 1], 0)
  assert.equal(image.data![centre + 2], 0)
  field.dispose()
  tree.geometry.dispose()
  tree.material.dispose()
  tree.dispose()
})
