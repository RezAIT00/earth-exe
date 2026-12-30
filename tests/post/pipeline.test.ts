import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  ACESFilmicToneMapping, HalfFloatType, LinearSRGBColorSpace, Mesh, PerspectiveCamera, RGFormat,
  Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, WebGLCubeRenderTarget, WebGLRenderTarget,
} from 'three'
import type { Context, Disaster, Tier } from '../../src/core/types'
import create from '../../src/systems/post'

// Real Three cameras, textures and materials, with draw submission recorded
// in place of a canvas. This checks the contract without a DOM or a GPU.
function fixture(tier: Tier = 'high', mobile = false, extension = 'EXT_color_buffer_float') {
  const scene = new Scene()
  const camera = new PerspectiveCamera(48, 16 / 9, 1, 14000)
  const frame = { time: 5, realDt: 1/60, daylight: 1, storm: 0, mode: 'orbit', paused: false,
    disasters: [] as Disaster[], reducedMotion: false, sun: new Vector3(0, 0, -1) }
  let target: WebGLRenderTarget | null = null
  const draws: { target: WebGLRenderTarget | null; material?: ShaderMaterial; object: Scene | Mesh }[] = []
  const compiles: { target: WebGLRenderTarget | null; name: string }[] = []
  const renderer = {
    autoClear: false, autoClearColor: false, autoClearDepth: false,
    toneMappingExposure: 0.92, toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace,
    capabilities: { logarithmicDepthBuffer: false, reversedDepthBuffer: false },
    extensions: { has: (id: string) => id === extension },
    info: { autoReset: true },
    getDrawingBufferSize: (p: Vector2) => p.set(1280, 720),
    getRenderTarget: () => target, getActiveCubeFace: () => 3, getActiveMipmapLevel: () => 1,
    setRenderTarget(t: WebGLRenderTarget | null) { target = t },
    async compileAsync(object: Scene | Mesh) {
      const name = object instanceof Mesh && object.material instanceof ShaderMaterial ? object.material.name : 'world'
      compiles.push({ target, name })
      return object
    },
    render(object: Scene | Mesh) {
      if (object === scene) {
        assert.ok(this.autoClear && this.autoClearColor && this.autoClearDepth)
        camera.updateMatrixWorld()
      } else {
        assert.equal(this.autoClear, false)
        assert.equal(this.info.autoReset, false)
      }
      const material = object instanceof Mesh ? object.material : undefined
      assert.ok(material === undefined || material instanceof ShaderMaterial)
      draws.push({ object, target, material })
    },
  }
  const post = create({ renderer, frame, scene, camera, tier, mobile } as unknown as Context)
  return { renderer, frame, scene, camera, post, draws, compiles }
}

test('warmup submits the correct output variants and releases the renderer before yielding', async () => {
  const { renderer, post, compiles, draws } = fixture()
  const prior = new WebGLRenderTarget(1, 1)
  renderer.setRenderTarget(prior)
  const ready = post.compileAsync()
  assert.equal(renderer.getRenderTarget(), prior)
  await ready
  assert.equal(draws.length, 0)
  assert.deepEqual(compiles.map(c => c.name), ['world', 'CityContact', 'CityResolve', 'CityHighlights', 'CitySpread', 'CitySpread', 'LensFocus', 'CityFinish'])
  assert.ok(compiles.slice(0, -1).every(c => c.target?.texture.colorSpace === LinearSRGBColorSpace))
  assert.equal(compiles.at(-1)!.target, null)
  post.enabled = false
  await post.compileAsync()
  assert.deepEqual(compiles.slice(8), [{ name: 'world', target: null }])
  assert.equal(renderer.getRenderTarget(), prior)
  post.dispose()
  prior.dispose()
})

test('the street lens only meters when zoomed, uses alternating focus targets, and cuts on reset', () => {
  for (const tier of ['high','low'] as const) {
    const { draws, frame, camera, post } = fixture(tier,tier==='low')
    post.resize(1280,720,1)
    const meter=()=>{
      draws.length=0
      post.render()
      return draws.find(d=>d.material?.name==='LensFocus')
    }
    frame.mode='street'
    camera.fov=64
    camera.updateProjectionMatrix()
    assert.equal(meter(),undefined)
    camera.fov=20.8
    camera.updateProjectionMatrix()
    const first=meter()!
    assert.equal(first.material!.uniforms.uAdapt.value,1)
    assert.equal(first.target!.width,1)
    assert.equal(first.target!.height,1)
    assert.equal(draws.at(-1)!.material!.uniforms.uFocus.value,first.target!.texture)
    const next=meter()!
    assert.notEqual(next.target,first.target)
    const k=next.material!.uniforms.uAdapt.value
    assert.ok(k>0&&k<1)
    post.onEvent!({kind:'ui',action:'reset'})
    assert.equal(meter()!.material!.uniforms.uAdapt.value,1)
    frame.reducedMotion=true
    assert.equal(meter()!.material!.uniforms.uAdapt.value,1)
    frame.mode='orbit'
    assert.equal(meter(),undefined)
    post.dispose()
  }
})

test('high draws the city once, downsamples in physical pixels and converts only on display', () => {
  const { draws, scene, renderer, post, frame } = fixture()
  post.resize(801, 451, 1.5)
  post.render()
  assert.deepEqual(draws.map(d => d.material?.name ?? 'world'),
    ['world', 'CityContact', 'CityResolve', 'CityHighlights', 'CitySpread', 'CitySpread', 'CityFinish'])
  assert.equal(draws[0].object, scene)
  assert.deepEqual(draws.map(d => d.target && [d.target.width, d.target.height]),
    [[1201, 676], [601, 338], [1201, 676], [601, 338], [301, 169], [151, 85], null])
  const city = draws[0].target!
  assert.equal(city.texture.colorSpace, LinearSRGBColorSpace)
  assert.equal(city.texture.type, HalfFloatType)
  assert.ok(city.depthTexture?.isDepthTexture)
  assert.equal(draws[1].target!.texture.format, RGFormat)
  assert.equal(draws[1].material!.uniforms.uDepth.value, city.depthTexture)
  assert.deepEqual(draws.slice(1).map(d => d.material!.toneMapped), [false, false, false, false, false, true])
  assert.equal(draws[2].material!.uniforms.uCity.value, city.texture)
  assert.equal(draws[3].material!.uniforms.uCity.value, draws[2].target!.texture)
  assert.equal(draws.at(-1)!.material!.uniforms.uCity.value, draws[2].target!.texture)
  assert.equal(draws.at(-1)!.material!.uniforms.uMedium.value, city.texture)
  assert.equal(renderer.toneMappingExposure, 0.92)
  assert.equal(renderer.toneMapping, ACESFilmicToneMapping)
  assert.equal(renderer.outputColorSpace, SRGBColorSpace)
  assert.equal(renderer.info.autoReset, true)
  assert.equal(renderer.getRenderTarget(), null)
  assert.equal(scene.children.length, 0)
  const resources = new Set([...draws.flatMap(d => [d.target, d.material]), (draws[1].object as Mesh).geometry])
  frame.time += 1 / 60
  post.render()
  resources.add(draws[9].target)
  let freed = 0
  for (const r of resources) if (r) r.addEventListener('dispose', () => { ++freed })
  post.resize(801, 451, 1.5)
  assert.equal(freed, 0)
  post.dispose()
  post.dispose()
  assert.equal(freed, 14)
})

test('subpixel projection stays confined to geometry and repeats the same sample on pause', () => {
  const { renderer, frame, camera, post, draws, scene } = fixture()
  // Exercise a lens that already has a nonzero offset.
  camera.setViewOffset(1320, 740, 13, 7, 1280, 720)
  const projection = camera.projectionMatrix.clone()
  const inverse = camera.projectionMatrixInverse.clone()
  const offsets = new Set<string>()
  const record = renderer.render
  renderer.render = function(object) {
    if (object === scene) {
      const m = camera.projectionMatrix
      const x = (m.elements[8] - projection.elements[8]) * 640
      const y = (m.elements[9] - projection.elements[9]) * 360
      assert.ok(Math.max(Math.abs(x), Math.abs(y)) < 0.5)
      assert.ok(camera.projectionMatrixInverse.equals(m.clone().invert()))
      offsets.add([x, y].join(','))
    } else {
      assert.ok(camera.projectionMatrix.equals(projection))
      assert.ok(camera.projectionMatrixInverse.equals(inverse))
    }
    record.call(this, object)
  }
  for (let i = 0; i < 9; ++i) {
    const lastTarget = draws.at(-5)?.target
    frame.time += 1 / 60
    post.render()
    const resolve = draws.at(-5)!
    const u = resolve.material!.uniforms
    assert.equal(u.uHistory.value, lastTarget?.texture ?? u.uCity.value)
    assert.notEqual(u.uHistory.value, resolve.target!.texture)
    assert.equal(u.uTemporal.value.x, i / (i + 1))
  }
  assert.equal(offsets.size, 9)
  const lastTarget = draws.at(-5)!.target!
  const u = draws.at(-5)!.material!.uniforms
  const read = u.uHistory.value
  const kernel = u.uKernel.value.clone()
  frame.paused = true
  post.render()
  assert.equal(draws.at(-5)!.target, lastTarget)
  assert.equal(u.uHistory.value, read)
  assert.ok(u.uKernel.value.equals(kernel))
  camera.position.x += 0.25
  post.render()
  assert.notEqual(draws.at(-5)!.target, lastTarget)
  assert.equal(u.uHistory.value, lastTarget!.texture)
  assert.equal(u.uTemporal.value.y, 0.25)
  post.dispose()
})

test('a paused camera rebuilds the same eight samples after context loss, then holds them', () => {
  const {renderer, frame, post, draws, camera} = fixture()
  const draw = () => {
    post.render()
    const resolve=draws.at(-5)!
    const u=resolve.material!.uniforms
    assert.notEqual(u.uHistory.value,resolve.target!.texture)
    return {offset:u.uJitter.value.toArray().slice(0,2),weight:u.uTemporal.value.x,travel:u.uTemporal.value.y}
  }
  for(let i=0;i<5;i++){frame.time+=1/30;draw()}
  frame.paused=true
  const cycle=()=>{
    const strip=Array.from({length:8},()=>draw())
    assert.equal(new Set(strip.map(s=>s.offset.join(','))).size,8)
    for(let i=0;i<8;i++)assert.equal(strip[i].weight,(i+1)/(i+2))
    assert.deepEqual(draw(),strip[7])
    assert.deepEqual(draw(),strip[7])
    return strip
  }
  draw()
  const first=cycle()
  renderer.info={...renderer.info}
  const cold=draw()
  assert.equal(cold.weight,0)
  assert.deepEqual(cold.offset,[0,0])
  assert.deepEqual(draw(),cold)
  assert.deepEqual(cycle(),first)
  camera.position.x+=.125
  assert.equal(draw().travel,.125)
  draw()
  assert.deepEqual(cycle(),first)
  post.dispose()
})

test('each phase reconstructs a linear ramp at the pixel centre and remembers the sampled depth offset', () => {
  const { frame, post, draws } = fixture()
  const last = new Vector2()
  for (let i = 0; i < 18; ++i) {
    frame.time += 1 / 60
    post.render()
    const u = draws.at(-5)!.material!.uniforms
    const { x, y, z, w } = u.uJitter.value
    assert.equal(z, last.x)
    assert.equal(w, last.y)
    const { x: centre, y: horizontal, z: vertical, w: corner } = u.uKernel.value
    assert.ok(Math.min(centre, horizontal, vertical, corner) >= 0)
    assert.equal(centre + horizontal + vertical + corner, 1)
    assert.equal(x - Math.sign(x) * (horizontal + corner), 0)
    assert.equal(y - Math.sign(y) * (vertical + corner), 0)
    // Reissuing the same frame must not advance the previous depth phase.
    post.render()
    assert.equal(u.uJitter.value.z, last.x)
    assert.equal(u.uJitter.value.w, last.y)
    last.set(x, y)
  }
  post.dispose()
})

test('history reprojects at the original pixel centre and forgets discontinuities', () => {
  const { frame, camera, post, draws } = fixture()
  camera.position.set(-127, 10, 195)
  camera.lookAt(20, 22, -32)
  post.render()
  const u = draws[2].material!.uniforms
  const point = new Vector3(0, 15, -80)
  const previous = point.clone().project(camera)
  camera.position.x += 2
  camera.rotateY(-0.006)
  frame.time += 1 / 30
  post.render()
  const ndc = point.clone().project(camera)
  const ray = u.uRay.value
  const z = -point.clone().applyMatrix4(camera.matrixWorldInverse).z
  const fromView = new Vector3(((ndc.x + 1) * 0.5 * ray.x + ray.z) * z,
    ((ndc.y + 1) * 0.5 * ray.y + ray.w) * z, -z)
  assert.ok(fromView.applyMatrix4(u.uPreviousClip.value).distanceTo(previous) < 1e-8)
  function cut(change: () => void) {
    frame.time += 1 / 60
    post.render()
    assert.ok(u.uTemporal.value.x > 0)
    change()
    post.render()
    assert.equal(u.uTemporal.value.x, 0)
    assert.equal(u.uHistory.value, u.uCity.value)
  }
  cut(() => post.onEvent!({ kind: 'ui', action: 'reset' }))
  cut(() => { frame.time = 0 })
  cut(() => { frame.time += 2 })
  cut(() => { frame.daylight = 0.52 })
  cut(() => { frame.storm = 1 })
  cut(() => { frame.mode = 'street' })
  cut(() => { camera.fov = 64; camera.updateProjectionMatrix() })
  cut(() => { camera.position.y += 30 })
  cut(() => camera.rotateY(1))
  cut(() => post.resize(615, 403, 1.25))
  cut(() => { post.enabled = false; post.render(); post.enabled = true })
  post.dispose()
})

test('reconstruction keeps source sampling, history, highlights and lens in the correct grids', () => {
  const { post, draws, frame, camera, scene, renderer } = fixture()
  const width=1440, height=900, source=44/64
  const w=Math.floor(width*source), h=Math.floor(height*source)
  assert.equal(post.temporal,true)
  post.resize(width,height,source,1)
  post.render()
  assert.deepEqual(draws.map(d=>d.target&&[d.target.width,d.target.height]),
    [[990,618],[495,309],[1440,900],[720,450],[360,225],[180,113],null])
  const u=draws[2].material!.uniforms, finish=draws[6].material!.uniforms
  assert.equal(u.uReconstruct.value,true)
  assert.deepEqual(u.uTexel.value.toArray(),[1/width,1/height])
  assert.equal(finish.uTexel.value,u.uTexel.value)
  const p=camera.projectionMatrix.elements
  assert.deepEqual(u.uPitch.value.toArray(),[2/(p[0]*w),2/(p[5]*h)])
  const record=renderer.render
  const offsets:number[]=[]
  renderer.render=function(object){
    if(object===scene)offsets.push(p[8]*w*.5,p[9]*h*.5)
    record.call(this,object)
  }
  frame.time+=1/60
  post.render()
  assert.ok(Math.abs(offsets[0]-u.uJitter.value.x)<1e-12)
  assert.ok(Math.abs(offsets[1]-u.uJitter.value.y)<1e-12)
  assert.ok(u.uTemporal.value.x>0)
  // The output dimensions are unchanged. Stale colour samples from the old
  // input lattice must still be rejected when the scale changes.
  post.resize(width,height,51/64,1)
  post.render()
  assert.equal(u.uTemporal.value.x,0)
  assert.equal(u.uHistory.value,u.uCity.value)
  post.resize(width,height,1,1)
  post.render()
  assert.equal(u.uReconstruct.value,false)
  assert.deepEqual(u.uTexel.value.toArray(),[1/width,1/height])
  post.dispose()
})

test('a failed geometry draw restores both camera matrices and discards incomplete history', () => {
  const { frame, camera, renderer, post, draws } = fixture()
  const before = camera.projectionMatrix.clone(), inverse = camera.projectionMatrixInverse.clone()
  const render = renderer.render
  post.render()
  frame.time += 1 / 30
  renderer.render = () => {
    assert.ok(!camera.projectionMatrix.equals(before))
    throw new Error('frame aborted')
  }
  assert.throws(() => post.render(), /frame aborted/)
  assert.ok(camera.projectionMatrix.equals(before))
  assert.ok(camera.projectionMatrixInverse.equals(inverse))
  renderer.render = render
  post.render()
  assert.equal(draws.at(-5)!.material!.uniforms.uTemporal.value.x, 0)
  post.dispose()
})

test('mobile, low and half-float-only paths need one finish draw and no auxiliary buffers', () => {
  for (const { post, draws, renderer, frame, camera } of [fixture('high', true), fixture('low'), fixture('high', false, 'EXT_color_buffer_half_float')]) {
    assert.equal(post.temporal,false)
    const original = camera.projectionMatrix.clone()
    const render = renderer.render
    renderer.render = function (object) {
      assert.ok(original.equals(camera.projectionMatrix))
      render.call(this, object)
    }
    post.render()
    assert.equal(draws.length, 2)
    assert.equal(draws[0].target!.width, 1280)
    assert.equal(draws[1].target, null)
    assert.equal(draws[1].material!.defines.CITY_HIGH, undefined)
    frame.time += 1 / 30
    post.render()
    assert.equal(draws.length, 4)
    assert.equal(draws[1].material!.uniforms.uCity.value, draws[0].target!.texture)
    assert.equal(draws[1].material!.uniforms.uMedium.value, draws[0].target!.texture)
    post.dispose()
  }
})

test('direct mode and unavailable HDR each give exactly one visible draw', () => {
  for (const { scene, post, draws } of [fixture(), fixture('high', false, 'none')]) {
    post.enabled = !post.enabled // disable a supported post or try to enable an unsupported one
    post.render()
    assert.equal(draws.length, 1)
    assert.equal(draws[0].object, scene)
    assert.equal(draws[0].target, null)
    post.dispose()
  }
})

test('the renderer recovers its existing state even if a screen pass throws', () => {
  const { renderer, post, scene } = fixture()
  const prior = new WebGLRenderTarget(1, 1)
  renderer.setRenderTarget(prior)
  renderer.render = object => { if (object !== scene) throw new Error('interrupted') }
  assert.throws(() => post.render(), /interrupted/)
  assert.equal(renderer.getRenderTarget(), prior)
  assert.equal(renderer.autoClear, false)
  assert.equal(renderer.autoClearColor, false)
  assert.equal(renderer.autoClearDepth, false)
  assert.equal(renderer.info.autoReset, true)
  post.dispose()
  prior.dispose()
})

test('a city frame leaves the original lens, cube face and mip level ready for reflections', () => {
  const { renderer, post, camera, frame } = fixture()
  const prior = new WebGLCubeRenderTarget(4)
  const projection = camera.projectionMatrix.clone(), inverse = camera.projectionMatrixInverse.clone()
  const bind = renderer.setRenderTarget
  let face = 0, level = 0
  renderer.setRenderTarget = (t, f = 0, l = 0) => {
    bind(t)
    face = f
    level = l
  }
  bind(prior)
  for (let i = 0; i < 3; i++) {
    frame.time += 1 / 60
    post.render()
    assert.equal(renderer.getRenderTarget(), prior)
    assert.equal(face, 3)
    assert.equal(level, 1)
    assert.ok(camera.projectionMatrix.equals(projection))
    assert.ok(camera.projectionMatrixInverse.equals(inverse))
  }
  post.dispose()
  prior.dispose()
})

test('lightning haze follows the three return strokes and clears immediately on reset',()=>{
  const { frame, post, draws, camera } = fixture()
  const d = {type:'lightning',strength:1,age:0,x:4,y:12,z:-20} as Disaster
  frame.disasters.push(d)
  camera.position.set(5,9,10)
  const draw=()=>{post.render();return draws.at(-1)!.material!.uniforms.uStroke.value}
  assert.equal(draw().w,0)
  for(const tick of [9,25,52]){
    d.age=tick/60
    const now=draw().clone()
    assert.deepEqual([now.x,now.y,now.z],[-1,3,-30])
    assert.ok(now.w>.75)
    d.age+=.132
    assert.ok(draw().w<now.w*.31)
  }
  frame.reducedMotion=true
  assert.equal(draw().w,0)
  frame.reducedMotion=false
  frame.disasters.length=0
  assert.equal(draw().w,0)
  post.dispose()
})

test('displacements follow the current camera and simulation time, including pause, reset and reduced motion', () => {
  const { frame, post, draws, camera } = fixture()
  const d = { type: 'singularity', age: 3, x: 164, y: 120, z: -600, radius: 300 } as Disaster
  frame.disasters.push(d)
  camera.position.set(10, 100, 200)
  post.render()
  const u = draws.at(-1)!.material!.uniforms
  const ndc = new Vector3(d.x, d.y, d.z).project(camera)
  assert.ok(Math.abs(u.uLens.value.x - (ndc.x * 0.5 + 0.5)) < 1e-6)
  assert.ok(Math.abs(u.uLens.value.y - (ndc.y * 0.5 + 0.5)) < 1e-6)
  assert.ok(u.uLens.value.w > 0)
  const impact = () => post.onEvent!({ kind: 'hit', hit: { type: 'meteor', x: 0, y: 120, z: -800, radius: 160, energy: 1, seed: 1 } })
  impact()
  post.render()
  const initial = u.uShock.value.clone()
  assert.ok(initial.w > 0)
  post.render()
  assert.ok(initial.equals(u.uShock.value))
  frame.time += 0.1
  post.render()
  assert.ok(u.uShock.value.z > initial.z)
  post.onEvent!({ kind: 'ui', action: 'reset' })
  post.render()
  assert.equal(u.uShock.value.w, 0)
  impact()
  frame.reducedMotion = true
  post.render()
  assert.equal(u.uShock.value.w, 0)
  assert.equal(u.uLens.value.w, 0)
  frame.reducedMotion = false
  frame.time += 1
  d.z = 400
  post.render()
  assert.equal(u.uShock.value.w, 0)
  assert.equal(u.uLens.value.w, 0)
  post.dispose()
})
