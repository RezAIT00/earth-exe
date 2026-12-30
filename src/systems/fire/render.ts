import * as THREE from 'three'
import { rng, saturate } from '../../core/math'
import type { Frame } from '../../core/types'
import { frontFragment, frontVertex, puffFragment, puffVertex } from './shaders'
import { createThermalVolume } from './thermalVolume'

// Tileable, band-limited vector field. The same small texture advects the atlas
// coordinates, modulates ignition and breaks up the compression wave.
let cachedField: Uint8Array<ArrayBuffer> | undefined
function flowField() {
  const size = 128
  if (!cachedField) {
    const random = rng(0x3b71d)
    const planes = new Float32Array(size * size * 4)
    const data = new Uint8Array(size * size * 4)
    const grid = new Float32Array(size * size)
    for (let channel = 0; channel < 4; channel++) {
      let gain = .68
      for (let n = channel === 3 ? 16 : channel === 2 ? 8 : 4; n <= 128; n *= 2) {
        for (let i = 0; i < n*n; i++) grid[i] = random() - .5
        for (let y = 0; y < size; y++) {
          const v = y*n/size, iy = Math.floor(v), fy = v-iy
          const wy = fy*fy*(3-2*fy)
          const a = iy*n, b = ((iy+1)%n)*n
          for (let x = 0; x < size; x++) {
            const u = x*n/size, ix = Math.floor(u), j = (ix+1)%n, fx = u-ix
            const wx = fx*fx*(3-2*fx)
            const bottom = grid[a+ix]*(1-wx) + grid[a+j]*wx
            const top = grid[b+ix]*(1-wx) + grid[b+j]*wx
            planes[(y*size+x)*4+channel] += gain*(bottom*(1-wy)+top*wy)
          }
        }
        gain *= .59
      }
    }
    for (let i = 0; i < data.length; i++) data[i] = 255*saturate(.5+planes[i])
    cachedField = data
  }
  const texture = new THREE.DataTexture(cachedField, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.generateMipmaps = true
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

function makeBody(low: boolean) {
  const g = new THREE.InstancedBufferGeometry()
  // The extra ring keeps intersections with walls off the plane through
  // the particle centre. Preserve the single, eight-triangle fan on mobile.
  const positions = [0, 0, .34]
  const indices: number[] = []
  const sides = low ? 8 : 12
  for (let ring = 0; ring < (low ? 1 : 2); ring++) {
    const inner = !low && !ring
    const r = inner ? .64 : 1 / Math.cos(Math.PI/sides)
    for (let i = 0; i < sides; i++) {
      const a = (i+.5)*2*Math.PI/sides
      positions.push(Math.cos(a)*r, Math.sin(a)*r, inner ? .236 : 0)
      const j = i+1, k = (i+1)%sides+1
      if (ring) indices.push(j,j+sides,k+sides, j,k+sides,k)
      else indices.push(0,j,k)
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions,3))
  g.setIndex(indices)
  return g
}

function makeFront(low: boolean) {
  const g = new THREE.InstancedBufferGeometry()
  const positions: number[] = [], indices: number[] = []
  const n = low ? 80 : 144
  const slices = [0, .06, .125, .22, .41, .68, 1]
  for (let row = 0; row < slices.length; row++) {
    for (let i = 0; i < n; i++) {
      const a = 2*Math.PI*i/n
      positions.push(Math.cos(a),slices[row],Math.sin(a))
      if (row > 0) {
        const j = row*n+i, k = row*n+(i+1)%n
        indices.push(j-n,k-n,k,k,j,j-n)
      }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions,3))
  g.setIndex(indices)
  return g
}

function batch(root: THREE.Group, geometry: THREE.InstancedBufferGeometry, material: THREE.ShaderMaterial,
               names: string[], capacity: number, name: string, order: number) {
  const stride = 4*names.length
  const array = new Float32Array(capacity*stride)
  const buffer = new THREE.InstancedInterleavedBuffer(array,stride)
  buffer.setUsage(THREE.DynamicDrawUsage)
  names.forEach((key,i) => {
    geometry.setAttribute(key,new THREE.InterleavedBufferAttribute(buffer,4,4*i))
  })
  // A zero instance count allows Three to compile the shaders before first hit.
  geometry.instanceCount = 0
  const mesh = new THREE.Mesh(geometry,material)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.renderOrder = order
  root.add(mesh)
  return {
    array,
    upload(count: number) {
      geometry.instanceCount = count
      if (!count) return
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,count*stride)
      buffer.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

export function createBatches(root: THREE.Group, low: boolean, count: number, waves: number) {
  const field = flowField()
  const volume = low ? undefined : createThermalVolume()
  const turbulence = {value: field}, sun = {value: new THREE.Vector3()}, daylight = {value: 1}
  const baked = {value: false}, storm = {value: 0}
  let disposed = false
  const atlas = typeof document === 'undefined' ? new THREE.Texture() :
    new THREE.TextureLoader().load(import.meta.env.BASE_URL+'fire/billows.png', () => {
      if (!disposed) baked.value = true
    })
  atlas.colorSpace = THREE.NoColorSpace
  const puffs = batch(root, makeBody(low), new THREE.ShaderMaterial({
    uniforms: {...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), turbulence,
      daylight, storm, sun, atlas: {value: atlas}, baked,
      ...(volume && { eddies: { value: volume } })},
    defines: low ? {} : {FIRE_DETAIL: 1, FIRE_VOLUME: 1},
    vertexShader: puffVertex, fragmentShader: puffFragment,
    // RGB is ordinary back-to-front extinction. The scene starts with A=1,
    // so each puff multiplies its remaining transmission into the city mask.
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    transparent: true, depthWrite: false, fog: true,
  }), ['centerRadius','appearance','evolution','medium'], count,'Fire · smoke, dust and embers', 12)
  const fronts = batch(root, makeFront(low), new THREE.ShaderMaterial({
    uniforms: {...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), turbulence, daylight},
    vertexShader: frontVertex, fragmentShader: frontFragment,
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, forceSinglePass: true,
  }), ['centerRadius','profile'], waves, 'Fire · pressure fronts', 11)
  return {
    puffs, fronts,
    light(frame: Frame) {
      sun.value.copy(frame.sun)
      daylight.value = frame.daylight
      storm.value = frame.storm ?? 0
    },
    dispose() {
      disposed = true
      puffs.dispose()
      fronts.dispose()
      atlas.dispose()
      volume?.dispose()
      field.dispose()
    },
  }
}
