import * as THREE from 'three'
import type { Tier } from '../../core/types'
import { controls } from './input'
import { Orbit, wrap } from './orbit'
import { regionFor, regionHeight, regionWidth } from './regions'
import { vertexShader, fragmentShader } from './shaders'

export interface Globe {
  /** Resolves false if at least one of the three global maps failed to load. */
  readonly ready: Promise<boolean>
  onPick?: (lat: number, lon: number) => void
  restoreGraphics(next: THREE.WebGLRenderer): void
  render(dt: number): void
  focus(lat: number, lon: number, instant?: boolean): void
  project(lat: number, lon: number): { x: number; y: number; visible: boolean }
  setActive(value: boolean): void
  zoomToCity(t: number): void
  dispose(): void
}

export default function createGlobe(renderer: THREE.WebGLRenderer, canvas: HTMLCanvasElement, tier: Tier): Globe {
  const orbit = new Orbit()
  const scene = new THREE.Scene()
  const low = tier === 'low' || renderer.capabilities.maxTextureSize < 4096
  const suffix = low ? 'low' : 'high'
  const directory = (import.meta.env?.BASE_URL ?? './') + 'globe/'
  const loader = new THREE.TextureLoader()
  const anisotropy = Math.min(low ? 2 : 4, renderer.capabilities.getMaxAnisotropy())
  let disposed = false, detailId = '', hasDetail = false
  function resize() {
    const w = canvas.clientWidth || canvas.width || 1, h = canvas.clientHeight || canvas.height || 1
    if (w !== orbit.width || h !== orbit.height) orbit.resize(w, h)
  }
  orbit.resize(1, 1)
  resize()

  const uniforms = {
    uSpan: { value: orbit.span }, uSun: { value: orbit.sun }, uTarget: { value: orbit.normal },
    uRegion: { value: new THREE.Vector4() }, uTime: { value: 0 }, uDive: { value: 0 },
    uReady: { value: 0 }, uPatch: { value: 0 },
    uSurface: { value: null as THREE.Texture | null },
    uFields: { value: null as THREE.Texture | null },
    uClouds: { value: null as THREE.Texture | null },
    uDetail: { value: null as THREE.Texture | null },
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    defines: low ? { LOW_TIER: 1 } : {},
    depthTest: false, depthWrite: false,
  })
  const globe = new THREE.Mesh(geometry, material)
  globe.frustumCulled = false
  globe.name = 'Earth • orbital view'
  scene.add(globe)

  // Keep one regional map resident. A late load from a previous destination
  // can never replace the current one or re-upload a disposed texture.
  function load(slot: { value: THREE.Texture | null }, name: string) {
    const isPatch = slot === uniforms.uDetail
    return new Promise<boolean>(resolve => {
      const texture = loader.load(directory + name + '-' + suffix + '.webp', image => {
        if (disposed || slot.value !== image) { resolve(false); return }
        if (slot === uniforms.uSurface) uniforms.uReady.value = 1
        if (isPatch) hasDetail = true
        resolve(true)
      }, undefined, () => resolve(false))
      texture.name = 'globe/' + name
      texture.colorSpace = slot === uniforms.uSurface || isPatch ? THREE.SRGBColorSpace : THREE.NoColorSpace
      texture.wrapS = isPatch ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
      texture.anisotropy = anisotropy
      slot.value = texture
    })
  }
  function loadDetail(lat: number, lon: number) {
    const region = regionFor(lat, wrap(lon))
    if (!region || disposed || detailId === region.id) return
    uniforms.uDetail.value?.dispose()
    uniforms.uPatch.value = 0
    hasDetail = false
    detailId = region.id
    uniforms.uRegion.value.set(.5 + region.lon / 360, .5 + region.lat / 180, 360 / regionWidth, 180 / regionHeight)
    void load(uniforms.uDetail, detailId)
  }
  const ready = Promise.all([
    load(uniforms.uSurface, 'surface'),
    load(uniforms.uFields, 'terrain'),
    load(uniforms.uClouds, 'clouds'),
  ]).then(results => results.every(Boolean))
  loadDetail(orbit.lat, orbit.lon)
  const input = controls(canvas, orbit, (lat, lon) => api.onPick?.(lat, lon))
  const api: Globe = {
    ready,
    restoreGraphics(next) {renderer=next},
    focus(lat, lon, instant = false) {
      input.release()
      orbit.focus(lat, lon, instant)
      loadDetail(lat, lon)
    },
    project(lat, lon) {
      return orbit.project(lat, lon)
    },
    setActive(value) {
      if (!disposed) input.setActive(value)
    },
    zoomToCity(t) {
      if (!Number.isFinite(t)) return
      if (t > 0) input.release()
      orbit.zoomToCity(t)
    },
    render(dt) {
      if (disposed) return
      resize()
      const seconds = Number.isFinite(dt) ? THREE.MathUtils.clamp(dt, 0, .1) : 0
      orbit.advance(seconds, input.dragging())
      if (orbit.travel > .65) loadDetail(orbit.lat, orbit.lon)
      uniforms.uTime.value += seconds
      uniforms.uDive.value = orbit.travel
      if (hasDetail) uniforms.uPatch.value = seconds ? Math.min(1, uniforms.uPatch.value + seconds * 6) : 1
      renderer.render(scene, orbit.camera)
    },
    dispose() {
      if (disposed) return
      disposed = true
      input.setActive(false)
      api.onPick = undefined
      scene.clear()
      for (const slot of [uniforms.uSurface, uniforms.uFields, uniforms.uClouds, uniforms.uDetail]) {
        slot.value?.dispose()
        slot.value = null
      }
      geometry.dispose()
      material.dispose()
    },
  }
  return api
}
