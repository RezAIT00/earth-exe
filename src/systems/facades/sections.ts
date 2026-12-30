import { DataTexture, FloatType, Matrix4, RGBAFormat, Sphere, Vector3 } from 'three'
import {DISTRESSED,CRUSHED,NO_UNITS} from './draw'
import type { Section } from '../../core/types'
import { moduleSize, panelFor, styleKey, type Batch } from './geometry'

export const PER_ROW = 256
export const TEXELS = 6
export const STRIDE = 4 * TEXELS
const rowStride = STRIDE * PER_ROW
const identity = new Matrix4()

function separated(lower: Section, upper: Section) {
  return lower.phase === 'gone' || upper.phase === 'gone' ||
    Math.abs(lower.y1 - upper.y0) > .001 || !lower.matrix.equals(upper.matrix)
}

/** Three affine world rows followed by damage, block and module metadata.
 * The same texture drives visible surfaces, depth and point-light distance.
 * Flags 1/2 expose the lower/upper break, 4 removes it, 8 marks settled rubble,
 * 16 transfers the complete shell to the nearby broken floor mesh.
 */
export function sectionTable(batches: Batch[], count: number) {
  const rows = Math.max(1, Math.ceil(count / PER_ROW))
  const data = new Float32Array(rows * rowStride)
  const texture = new DataTexture(data, PER_ROW * TEXELS, rows, RGBAFormat, FloatType)
  texture.name = 'Facade section transforms'
  const ranges = Array.from({ length: rows }, (_, row) => ({ start: row * rowStride, count: rowStride }))
  const dirty = new Uint8Array(rows)
  let uploaded = false
  texture.onUpdate = () => { uploaded = true }
  const extents = new Float32Array(count)
  const states = new Uint8Array(count)
  const rest = batches.map(batch => batch.geometry.boundingSphere!.clone())
  const moving = new Sphere(new Vector3(), 0)

  for (const batch of batches) {
    for (const b of batch.buildings) {
      const { level, bay, height } = moduleSize(b)
      const key = styleKey(b), panel = panelFor(b)
      let radius = 0
      for (const p of b.outline) radius = Math.max(radius, Math.hypot(p[0] - b.x, p[1] - b.z))
      for (const s of b.sections) {
        const i = s.id * STRIDE
        data[i + 14] = s.y0
        data[i + 15] = s.y1
        data[i + 16] = b.sections[0].y0
        data[i + 17] = height
        data[i + 18] = key
        data[i + 20] = level
        data[i + 21] = bay
        data[i + 23] = panel
        extents[s.id] = Math.hypot(radius + 1.2, .5 * (s.y1 - s.y0))
      }
    }
  }

  function update(replacements?:Uint8Array) {
    let dirtyCount = 0
    for (let k = 0; k < batches.length; k++) {
      const batch = batches[k], bounds = batch.geometry.boundingSphere!
      let open = false, repack = false
      batch.detailed=false
      bounds.copy(rest[k])
      for (let j = 0; j < batch.buildings.length; j++) {
        const b = batch.buildings[j], sections = b.sections
        let lowerBreak = false
        for (let n = 0; n < sections.length; n++) {
          const s = sections[n], i = s.id * STRIDE
          const upperBreak = n + 1 < sections.length && separated(s, sections[n + 1])
          const flags = (lowerBreak ? 1 : 0) | (upperBreak ? 2 : 0) |
            (s.phase === 'gone' ? 4 : 0) | (s.phase === 'settled' ? 8 : 0) |
            (replacements?.[s.id] ? 16 : 0)
          if ((flags & 3) && !(flags & 4)) open = true
          lowerBreak = upperBreak
          const integrity = Math.fround(s.integrity), heat = Math.fround(s.heat)
          const moved = !s.matrix.equals(identity)
          if(moved||heat>0||integrity<1||s.phase!=='intact'||flags)batch.detailed=true
          if(batch.pack){
            const key=flags | (moved||heat>0||integrity<1||s.phase!=='intact'?DISTRESSED:0) |
              ((flags&8)||((flags&3)&&integrity<=Math.fround(.23))?CRUSHED:0) |
              (integrity<Math.fround(.33)?NO_UNITS:0)
            if(key!==states[s.id]){repack=true;states[s.id]=key}
          }
          if (moved && s.phase !== 'gone') {
            moving.center.set(b.x, (s.y0 + s.y1) * .5, b.z)
            moving.radius = extents[s.id]
            bounds.union(moving.applyMatrix4(s.matrix))
          }
          // Lane 22 caches the rest-pose test. No per-frame matrix repack on intact blocks.
          const state = moved ? 2 : 1
          if (state === 1 && data[i + 22] === 1 && data[i + 12] === integrity &&
              data[i + 13] === heat && data[i + 19] === flags) continue
          let changed = data[i + 12] !== integrity || data[i + 13] !== heat ||
            data[i + 19] !== flags || data[i + 22] !== state
          const m = s.matrix.elements
          for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 4; col++) {
              const at = i + 4 * row + col, value = Math.fround(m[row + 4 * col])
              if (data[at] !== value) {
                data[at] = value
                changed = true
              }
            }
          }
          if (!changed) continue
          data[i + 12] = integrity
          data[i + 13] = heat
          data[i + 19] = flags
          data[i + 22] = state
          const row = Math.floor(s.id / PER_ROW)
          if (!dirty[row]) { dirty[row] = 1; dirtyCount++ }
        }
      }
      if(batch.pack&&batch.detailed){
        if(repack)batch.pack(states)
        continue
      }
      const count = open ? batch.geometry.index!.count : batch.exteriorCount
      if (batch.geometry.drawRange.count !== count) batch.geometry.setDrawRange(0, count)
    }
    if (!dirtyCount) return
    // If the previous version hasn't been consumed (offscreen, paused), the
    // next upload must include all previous changes as well as this frame's.
    texture.clearUpdateRanges()
    if (uploaded && dirtyCount <= 8 && dirtyCount < rows) {
      for (let r = 0; r < rows; r++) if (dirty[r]) texture.updateRanges.push(ranges[r])
    }
    dirty.fill(0)
    uploaded = false
    texture.needsUpdate = true
  }
  update()
  return { texture, update }
}
