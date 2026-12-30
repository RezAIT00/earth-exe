import {
  Color, DataTexture, DynamicDrawUsage, Group, InstancedBufferAttribute,
  InstancedMesh, LinearFilter, Matrix4, MeshBasicMaterial,
} from 'three'
import type { BufferGeometry, Material, MeshStandardMaterial } from 'three'
import { roofMaterial } from './atlas'
import { geometries, restMatrix, Shape, stride, triangles } from './parts'
import type { Plan } from './parts'

function contactMaterial() {
  // Transparent, feathered contact grime under the largest machines. Sits on
  // the existing facade membrane, so the roof surface and its damage survive.
  const data = new Uint8Array(64 * 64 * 4).fill(255)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const dx = Math.abs(x-31.5), dy = Math.abs(y-31.5)
    const d = Math.hypot(Math.max(0,dx-20),Math.max(0,dy-20))
    const t = Math.max(0, 1-d/11.5)
    data[(y * 64 + x) * 4 + 3] = 255 * t*t*(3-2*t)
  }
  const map = new DataTexture(data, 64, 64)
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  const material = new MeshBasicMaterial({
    map, opacity: .66, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 roofTile;\nvarying float tankPad;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>', '#include <uv_vertex>\ntankPad = float(roofTile.x == 5.);')
    shader.fragmentShader = 'varying float tankPad;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>', `#include <map_fragment>
        if (tankPad > .5) diffuseColor.a *= .73 * (1.-smoothstep(.13,.5,length(vMapUv-.5)));`)
  }
  material.customProgramCacheKey = () => 'roofs-grounding-1'
  return material
}

// Keep pending updates valid even when the renderer skips a frame or pass.
function dirty(attribute: InstancedBufferAttribute, first: number, end: number) {
  const range = attribute.updateRanges[0]
  const lo = first * attribute.itemSize, hi = end * attribute.itemSize
  if (range) {
    const last = Math.max(range.start + range.count, hi)
    range.start = Math.min(lo, range.start)
    range.count = last - range.start
  } else attribute.addUpdateRange(lo, hi - lo)
  attribute.needsUpdate = true
}

const rest = new Matrix4(), moved = new Matrix4(), tint = new Color()

/** Dense, stable instance slots. Only an evicted slot and its replacement move. */
class Batch {
  readonly mesh: InstancedMesh
  private readonly ids: Int32Array
  private readonly color: InstancedBufferAttribute
  private readonly tiles: InstancedBufferAttribute
  private first = Infinity
  private end = 0
  private colored = false

  constructor(shape: Shape, geometry: BufferGeometry, material: Material, size: number, cast: boolean) {
    const mesh = this.mesh = new InstancedMesh(geometry, material, size)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.color = mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(size * 3), 3)
    this.tiles = new InstancedBufferAttribute(new Uint8Array(size * 2), 2)
    this.color.setUsage(DynamicDrawUsage)
    this.tiles.setUsage(DynamicDrawUsage)
    geometry.setAttribute('roofTile', this.tiles)
    this.ids = new Int32Array(size)
    mesh.name = 'Roof ' + Shape[shape]
    mesh.count = 0
    mesh.matrixAutoUpdate = false
    mesh.frustumCulled = false // Cull the transformed roof sphere, not a city-wide aggregate.
    mesh.castShadow = cast && (shape === Shape.Mass || shape === Shape.Tank ||
      shape === Shape.Cap || shape === Shape.Pyramid)
    mesh.receiveShadow = shape !== Shape.Lamp && shape !== Shape.Flat
  }

  remove(slot: number, slots: Int32Array) {
    const last = --this.mesh.count
    if (slot === last) return
    this.ids[slot] = this.ids[last]
    slots[this.ids[slot]] = slot
    this.mesh.instanceMatrix.array.copyWithin(slot*16, last*16, last*16 + 16)
    this.color.array.copyWithin(slot*3, last*3, last*3 + 3)
    this.tiles.array.copyWithin(slot*2, last*2, last*2 + 2)
    this.first = Math.min(this.first, slot)
    this.end = Math.max(this.end, slot + 1)
    this.colored = true
  }

  put(id: number, slot: number, parts: Float32Array, offset: number, matrix: Matrix4) {
    if (slot < 0) {
      slot = this.mesh.count++
      this.ids[slot] = id
      this.mesh.setColorAt(slot, tint.setHex(parts[offset + 1]))
      const tile = parts[offset+2]
      this.tiles.setXY(slot, tile & 255, tile >>> 8)
      this.colored = true
    }
    restMatrix(parts, offset, rest)
    this.mesh.setMatrixAt(slot, moved.multiplyMatrices(matrix, rest))
    this.first = Math.min(this.first, slot)
    this.end = Math.max(this.end, slot + 1)
    return slot
  }

  flush() {
    const mesh = this.mesh, end = Math.min(mesh.count, this.end)
    mesh.visible = mesh.count > 0
    if (this.first < end) {
      dirty(mesh.instanceMatrix, this.first, end)
      if (this.colored) {
        dirty(this.color, this.first, end)
        dirty(this.tiles, this.first, end)
      }
    }
    this.first = Infinity
    this.end = 0
    this.colored = false
  }
}

export class RoofBatches {
  readonly group = new Group()
  private readonly finish: MeshStandardMaterial
  private readonly wetness = { value: 0 }
  private readonly dusk = { value: 0 }
  private readonly grime = contactMaterial()
  private readonly beacon = new MeshBasicMaterial({ color: 0xffffff })
  private readonly time = { value: 0 }
  private readonly batches: Batch[]
  private readonly base: Uint32Array
  private readonly slots: Int32Array
  private readonly previous: Matrix4[]
  readonly active: Uint8Array

  constructor(private readonly plans: Plan[], limit: number, cast: boolean) {
    this.finish = roofMaterial(cast, this.wetness, this.time, this.dusk)
    // Keep a sub-pixel red lens legible in the distance. The minimum apparent
    // diameter is about 1.3 px at 1080p. The physical fixture is unscaled up close.
    this.beacon.onBeforeCompile = shader => {
      shader.uniforms.roofTime = this.time
      shader.vertexShader = 'uniform float roofTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', `#include <begin_vertex>
          vec4 lampCenter = modelViewMatrix * instanceMatrix[3];
          transformed *= clamp(-lampCenter.z * .006 / projectionMatrix[1][1], 1., 10.);
          float phase = dot(instanceMatrix[3].xz, vec2(.038, .043));
          float pulse = roofTime < 0. ? .5 : pow(.5 + .5*cos(roofTime * 3.4 + phase), 5.);
          vColor.rgb *= 1.3 + pulse * 4.4;`)
    }
    this.beacon.customProgramCacheKey = () => 'roofs-obstruction-light-1'
    const totals = new Uint32Array(triangles.length)
    this.group.name = 'Rooftops'
    this.base = new Uint32Array(plans.length)
    this.active = new Uint8Array(plans.length)
    this.previous = plans.map(() => new Matrix4())
    let total = 0
    for (let i = 0; i < plans.length; i++) {
      this.base[i] = total
      const parts = plans[i].parts
      total += parts.length / stride
      for (let j = 0; j < parts.length; j += stride) totals[parts[j]]++
    }
    this.slots = new Int32Array(total)
    this.batches = geometries().map((geometry, shape) => {
      const material = shape === Shape.Flat ? this.grime : shape === Shape.Lamp ? this.beacon : this.finish
      const count = Math.min(totals[shape], Math.floor(limit / triangles[shape]))
      const batch = new Batch(shape, geometry, material, count, cast)
      if (count) this.group.add(batch.mesh)
      return batch
    })
  }

  apply(target: Uint8Array, time: number, reduced: boolean, storm = 0, daylight = 1) {
    // Free every outgoing slot before admitting replacements under the same cap.
    for (let i = 0; i < target.length; i++) {
      if (target[i] >= this.active[i]) continue
      const { parts, ends } = this.plans[i]
      for (let j = ends[this.active[i]] - 1; j >= ends[target[i]]; j--)
        this.batches[parts[j * stride]].remove(this.slots[this.base[i] + j], this.slots)
      this.active[i] = target[i]
    }
    for (let i = 0; i < target.length; i++) {
      if (!target[i]) continue
      const plan = this.plans[i], matrix = plan.section.matrix
      const added = plan.ends[this.active[i]]
      const first = this.previous[i].equals(matrix) ? added : 0
      const end = plan.ends[target[i]]
      for (let j = first; j < end; j++) {
        const id = this.base[i] + j, offset = j * stride
        this.slots[id] = this.batches[plan.parts[offset]].put(
          id, j < added ? this.slots[id] : -1, plan.parts, offset, matrix)
      }
      if (first < end) this.previous[i].copy(matrix)
      this.active[i] = target[i]
    }
    for (let i = 0; i < this.batches.length; i++) this.batches[i].flush()
    this.time.value = reduced ? -1 : time
    this.wetness.value = storm
    this.dusk.value = Math.max(0, 1-daylight*1.64)
  }

  dispose() {
    this.group.removeFromParent()
    for (const { mesh } of this.batches) {
      mesh.dispose()
      mesh.geometry.dispose()
    }
    this.group.clear()
    this.grime.map!.dispose()
    this.finish.map!.dispose()
    this.finish.normalMap?.dispose()
    this.finish.dispose()
    this.grime.dispose()
    this.beacon.dispose()
  }
}
