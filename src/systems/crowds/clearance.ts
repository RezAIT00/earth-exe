import type { InstancedMesh, Object3D } from 'three'
import { clamp } from '../../core/math'
import { bounds, containsArea } from '../../core/city'
import type { Context } from '../../core/types'
import type { Walk } from './paths'

// The street layer streams its nearest objects into named instance buffers.
// Sample the active bases read-only. This also follows props after they move
// and avoids running a second full-district prop placement pass at startup.
// A square street guard extends 0.656 m each way from the tree. Allow for a
// swinging foot before reaching the leading corner, even during a sprint.
const tree: [number, number] = [.97, .56]
const footprints: Record<string, [number, number]> = {
  tree, near: tree, mid: tree, stoneware: [.86, 0], lamp: [.54, 0], signal: [.5, 0],
  sign: [.39, 0], bench: [.64, .88], rack: [.68, .86], hydrant: [.47, 0],
  mail: [.59, 0], bin: [.61, 0], shelter: [1.06, 2.06],
}
export class Clearance {
  private group?: Object3D
  private garden?: Object3D
  private bases = new Float32Array(512 * 4)
  private count = 0
  private plazas
  constructor(private ctx: Context) {
    this.plazas = ctx.city.map.areas.filter(a => a.kind === 'plaza')
      .map(area => ({ area, ...bounds(area.outline) }))
  }

  // The ground pass bridges narrow gaps between a sidewalk and the paved
  // forecourt of a plaza. Only use the extra space on the building side.
  private forecourt(x: number, z: number, path: Walk) {
    const sign = -Math.sign(path.minSide + path.maxSide)
    if (!sign) return 0
    const offset = sign > 0 ? path.maxSide + 1.55 : path.minSide - 1.55
    const px = x - path.dz * offset, pz = z + path.dx * offset
    for (const b of this.plazas) {
      if (px < b.x1 || px > b.x2 || pz < b.z1 || pz > b.z2) continue
      if (containsArea(px, pz, b.area)) return sign * 1.24
    }
    return 0
  }

  sample() {
    this.count = 0
    const camera = this.ctx.camera.position
    if (camera.y > 65) return
    if (this.ctx.frame.mode === 'street') {
      this.bases[0] = camera.x; this.bases[1] = camera.z
      this.bases[2] = .74; this.bases[3] = 0
      this.count = 4
    }
    this.group ??= this.ctx.root.getObjectByName('streets')
    this.garden ??= this.ctx.root.getObjectByName('Botany')
    this.collect(this.group)
    this.collect(this.garden)
  }

  private collect(group?: Object3D) {
    if (!group?.visible) return
    const camera = this.ctx.camera.position
    for (const child of group.children) {
      const mesh = child as InstancedMesh
      const size = footprints[child.name.slice(child.name.indexOf('/') + 1)]
      if (!size || !mesh.visible || !mesh.isInstancedMesh) continue
      const m = mesh.instanceMatrix.array
      for (let i = 0; i < mesh.count && this.count < this.bases.length; i++) {
        const at = i * 16, x = m[at + 12], z = m[at + 14]
        if (m[at + 13] > 1.9 || (camera.x - x) ** 2 + (camera.z - z) ** 2 > 63 ** 2) continue
        this.bases[this.count++] = x; this.bases[this.count++] = z
        this.bases[this.count++] = size[0]; this.bases[this.count++] = size[1]
      }
    }
  }

  steer(path: Walk, s: number, lateral: number) {
    const x = path.a.x + path.dx * s, z = path.a.z + path.dz * s
    const camera = this.ctx.camera.position
    if (!this.count || (x - camera.x) ** 2 + (z - camera.z) ** 2 > 56 ** 2) return lateral
    const a = this.bases
    let side = lateral, min = path.minSide, max = path.maxSide, first = true
    for (let i = 0; i < this.count; i += 4) {
      const dx = a[i] - x, dz = a[i + 1] - z
      if (dx * dx + dz * dz > 30) continue
      const along = Math.abs(dx * path.dx + dz * path.dz) - a[i + 3]
      const across = dz * path.dx - dx * path.dz, clear = a[i + 2]
      if (along > 2.35 || Math.abs(side - across) > clear) continue
      if (first) {
        const extra = this.forecourt(x, z, path)
        min += Math.min(0, extra)
        max += Math.max(0, extra)
        first = false
      }
      const left = across - clear, right = across + clear
      const chooseLeft = left < min && right > max
        ? across - min > max - across
        : right > max || (left >= min && lateral < across)
      const target = clamp(chooseLeft ? left : right, min, max)
      const t = clamp((2.35 - along) / 1.64, 0, 1)
      const shift = side + (target - side) * (t * t * (3 - 2 * t))
      const sx = x - path.dz * shift, sz = z + path.dx * shift
      if (this.ctx.city.at(sx, sz, 1) || this.ctx.city.waterAt(sx, sz)) continue
      side = shift
      // A second fixture cannot push the walker back through the first.
      if (chooseLeft) max = side
      else min = side
    }
    return side
  }
}
