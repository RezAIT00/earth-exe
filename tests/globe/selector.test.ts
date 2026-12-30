import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import sharp from 'sharp'
import createGlobe from '../../src/systems/globe/index.ts'
import { regions } from '../../src/systems/globe/regions.ts'

class Surface extends EventTarget {
  clientWidth = 1280
  clientHeight = 800
  style = { touchAction: 'pan-y' }
  captures = new Set<number>()
  getBoundingClientRect() { return { left: 30, top: 50, width: this.clientWidth, height: this.clientHeight } }
  setPointerCapture(id: number) { this.captures.add(id) }
  hasPointerCapture(id: number) { return this.captures.has(id) }
  releasePointerCapture(id: number) { this.captures.delete(id) }
  fire(type: string, x = 640, y = 400, pointerId = 1) {
    const e = Object.assign(new Event(type, { cancelable: true }), {
      clientX: x + 30, clientY: y + 50, button: 0, pointerId, deltaY: -125, deltaMode: 0,
    })
    this.dispatchEvent(e)
    return e.defaultPrevented
  }
}

test('selector loads local maps, scopes controls to the active canvas, and releases its resources', async t => {
  const canvas = new Surface()
  const textures: string[] = []
  let freed = 0, renders = 0, materialFreed = 0, geometryFreed = 0
  t.mock.method(THREE.TextureLoader.prototype, 'load', (url: string, onLoad: (texture: THREE.Texture) => void) => {
    textures.push(url)
    const tex = new THREE.Texture()
    tex.addEventListener('dispose', () => freed++)
    queueMicrotask(() => onLoad(tex))
    return tex
  })
  const renderer = {
    capabilities: { maxTextureSize: 2048, getMaxAnisotropy: () => 4 },
    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      assert.ok(camera.isPerspectiveCamera)
      assert.equal(scene.children.length, 1)
      if (renders++ > 0) return
      const mesh = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
      assert.equal(mesh.material.defines.LOW_TIER, 1)
      assert.equal(mesh.geometry.getAttribute('position').count, 3)
      mesh.material.addEventListener('dispose', () => materialFreed++)
      mesh.geometry.addEventListener('dispose', () => geometryFreed++)
    },
  }
  const globe = createGlobe(renderer as unknown as THREE.WebGLRenderer, canvas as unknown as HTMLCanvasElement, 'high')
  assert.equal(await globe.ready, true)
  assert.equal(textures.length, 4)
  assert.ok(textures.every(name => /^\.\/globe\/[a-z]+-low\.webp$/.test(name)))
  const picks: number[][] = []
  globe.onPick = (lat, lon) => picks.push([lat, lon])
  const tap = (x: number, y: number) => {
    canvas.fire('pointerdown', x, y)
    canvas.fire('pointerup', x, y)
  }
  tap(640, 400)
  assert.equal(canvas.fire('wheel'), false)
  assert.equal(picks.length, 0)
  globe.setActive(true)
  globe.setActive(true)
  assert.equal(canvas.style.touchAction, 'none')
  tap(640, 400)
  tap(0, 0)
  assert.equal(picks.length, 1)
  assert.ok(Math.abs(picks[0][0] - 40.7095) < 1e-7)
  assert.ok(Math.abs(picks[0][1] + 74.0113) < 1e-7)
  const reference = () => globe.project(40, -67).x
  const initial = reference()
  assert.equal(canvas.fire('wheel'), true)
  globe.render(.1)
  assert.ok(reference() > initial)

  const afterWheel = reference()
  canvas.fire('pointerdown', 540, 400, 11)
  canvas.fire('pointerdown', 740, 400, 12)
  canvas.fire('pointermove', 440, 400, 11)
  canvas.fire('pointermove', 840, 400, 12)
  canvas.fire('pointerup', 440, 400, 11)
  canvas.fire('pointerup', 840, 400, 12)
  globe.render(.1)
  assert.ok(reference() > afterWheel)
  assert.equal(picks.length, 1)

  canvas.fire('pointerdown')
  canvas.fire('pointermove', 674, 416)
  assert.ok(canvas.captures.size)
  globe.setActive(false)
  assert.equal(canvas.captures.size, 0)
  assert.equal(canvas.style.touchAction, 'pan-y')
  globe.focus(41.886, -87.626, true)
  globe.focus(37.7925, -122.3989)
  globe.zoomToCity(1)
  await Promise.resolve()
  canvas.clientWidth = 400
  canvas.clientHeight = 800
  globe.render(0)
  const sf = globe.project(37.7925, -122.3989)
  assert.ok(sf.visible && Math.abs(sf.x - 200) < .001 && Math.abs(sf.y - 400) < .001)
  assert.equal(freed, 2)
  globe.zoomToCity(0)
  globe.setActive(true)
  globe.dispose()
  globe.dispose()
  tap(200, 400)
  globe.render(.1)
  assert.equal(renders, 3)
  assert.equal(picks.length, 1)
  assert.equal(canvas.style.touchAction, 'pan-y')
  assert.equal(canvas.fire('wheel'), false)
  assert.equal(freed, textures.length)
  assert.equal(materialFreed, 1)
  assert.equal(geometryFreed, 1)
})

test('both tiers ship decodable surface, terrain, weather, and native geographic map bounds', async () => {
  for (const tier of ['high', 'low']) {
    const factor = tier === 'high' ? 1 : .5
    const maps: [string, number, number][] = [
      ['surface', 4096, 2048], ['terrain', 4096, 2048], ['clouds', 2048, 1024],
    ]
    for (const region of regions) maps.push([region.id, 1920, 1536])
    for (const [name, width, height] of maps) {
      const map = sharp(`public/globe/${name}-${tier}.webp`)
      const meta = await map.metadata()
      assert.equal(meta.width, width * factor)
      assert.equal(meta.height, height * factor)
      assert.equal(meta.format, 'webp')
      const image = await map.resize(16, 8).removeAlpha().raw().toBuffer()
      assert.ok(Math.max(...image) > Math.min(...image))
    }
  }
})
