import * as T from 'three'
import { rng } from '../../../core/math'
import { bodyFragment, bodyVertex, slushFragment, slushVertex, sprayFragment, sprayVertex } from './ice'
import { curtainFragment, curtainVertex, sleetFragment, sleetVertex } from './weather'

function quads(count: number, slices = false) {
  const g = new T.InstancedBufferGeometry()
  const xyz = new Int8Array(count * 12), seeds = new Float32Array(count * 16)
  const indices = new Uint16Array(count * 6)
  const random = rng(0x4897a0)
  for (let i = 0; i < count; ++i) {
    const a = slices ? 1 - 2 * (i + .5) / count : random()
    const b = random(), c = random(), d = random()
    for (let j = 0; j < 4; ++j) {
      const k = (4 * i + j)
      xyz[3 * k] = j & 1 ? 1 : -1
      xyz[3 * k + 1] = j & 2 ? 1 : -1
      seeds[4 * k] = a
      seeds[4 * k + 1] = b
      seeds[4 * k + 2] = c
      seeds[4 * k + 3] = d
    }
    const k = i * 4, offset = i * 6
    indices[offset] = k
    indices[offset + 1] = indices[offset + 4] = k + 1
    indices[offset + 2] = indices[offset + 3] = k + 2
    indices[offset + 5] = k + 3
  }
  g.setIndex(new T.BufferAttribute(indices, 1))
  g.setAttribute('position', new T.BufferAttribute(xyz, 3))
  g.setAttribute('detail', new T.BufferAttribute(seeds, 4))
  return g
}

function stone(low: boolean) {
  const g = new T.InstancedBufferGeometry()
  const shell = new T.IcosahedronGeometry(1, low ? 0 : 1)
  g.setAttribute('position', shell.getAttribute('position'))
  return g
}

function batch(root: T.Group, shared: Record<string, T.IUniform>, name: string, order: number,
  geometry: T.InstancedBufferGeometry, max: number, vs: string, fs: string, double = false) {
  const attribute = () => new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage)
  const site = attribute(), flow = attribute(), state = attribute()
  const fields = [site, flow, state]
  geometry.setAttribute('site', site)
  geometry.setAttribute('flow', flow)
  geometry.setAttribute('state', state)
  geometry.instanceCount = 0
  const material = new T.ShaderMaterial({
    name: 'Hail | ' + name, vertexShader: vs, fragmentShader: fs,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), ...shared },
    transparent: true, depthWrite: false, fog: true, forceSinglePass: true,
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    side: double ? T.DoubleSide : T.FrontSide,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = material.name
  mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false
  mesh.renderOrder = order
  mesh.raycast = () => {}
  root.add(mesh)
  let used = 0
  return {
    geometry,
    add(x: number, y: number, z: number, size: number, dx: number, dz: number, age: number, seed: number,
      a: number, b: number, alpha: number, kind: number) {
      if (used === max) return
      site.setXYZW(used, x, y, z, size)
      flow.setXYZW(used, dx, dz, age, seed)
      state.setXYZW(used, a, b, alpha, kind)
      ++used
    },
    end() {
      geometry.instanceCount = used
      mesh.visible = used > 0
      if (used) for (const field of fields) {
        field.clearUpdateRanges()
        field.addUpdateRange(0, used * 4)
        field.needsUpdate = true
      }
      used = 0
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

export function batches(low: boolean) {
  const root = new T.Group()
  root.name = 'Hail'
  root.visible = false
  const random = rng(0x696365)
  const grain = new T.DataTexture(Uint8Array.from({length: 128 * 128 * 4}, () => random() * 256), 128, 128)
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.magFilter = T.LinearFilter
  grain.minFilter = T.LinearMipmapLinearFilter
  grain.generateMipmaps = grain.needsUpdate = true
  const uniforms = {
    grain: { value: grain }, sun: { value: new T.Vector3() }, day: { value: 1 },
    storm: { value: 0 }, motion: { value: 1 }, focal: { value: 810 },
  }
  const drops = low ? 4608 : 12288, slices = low ? 3 : 5
  const slush = batch(root, uniforms, 'Frozen spall', 10.7, quads(1), low ? 880 : 1760, slushVertex, slushFragment, true)
  const curtain = batch(root, uniforms, 'Rain shafts', 13.1, quads(slices, true), 8, curtainVertex, curtainFragment, true)
  const sleet = batch(root, uniforms, 'Sleet', 13.2, quads(drops), 8, sleetVertex, sleetFragment)
  const spray = batch(root, uniforms, 'Ice spray', 13.3, quads(low ? 40 : 96), low ? 152 : 320, sprayVertex, sprayFragment)
  const body = batch(root, uniforms, 'Rime', 13.4, stone(low), low ? 490 : 1240, bodyVertex, bodyFragment)
  const all = [slush, curtain, sleet, spray, body]
  return {
    root, uniforms, slush, curtain, sleet, spray, body,
    commit(cells: number) {
      // Keep the central rain shafts under load. Each slice can cover the
      // whole viewport from a street inside the storm.
      const layers = Math.min(slices, Math.max(1, Math.ceil((low ? 4 : 6) / Math.max(1, cells))))
      curtain.geometry.setDrawRange(6 * Math.floor((slices - layers) / 2), 6 * layers)
      sleet.geometry.setDrawRange(0, 6 * Math.floor(drops / Math.max(1, cells) ** .76))
      for (const layer of all) layer.end()
      root.visible = all.some(layer => layer.geometry.instanceCount > 0)
    },
    dispose() {
      root.removeFromParent()
      for (const layer of all) layer.dispose()
      grain.dispose()
      root.clear()
    },
  }
}
