import { BufferAttribute, BufferGeometry, DynamicDrawUsage, InterleavedBuffer, InterleavedBufferAttribute } from 'three'
import { Writer, stride } from './geometry'
import type { Bay } from './frontage'

interface Slot {
  id: number
  near: boolean
  start: number
  limit: number
  used: number
  bay?: Bay
}

export const detailQuads = 480
export const simpleQuads = 156

/** Fixed slices allow a single shop to change without regenerating its street. */
export class Pool {
  readonly geometry = new BufferGeometry()
  readonly near: number
  readonly capacity: number
  readonly visibility: Float32Array
  private slots: Slot[] = []
  private freeDetail: Slot[] = []
  private freeSimple: Slot[] = []
  private assigned = new Map<Bay, Slot>()
  private vertices: InterleavedBuffer
  private indices: BufferAttribute
  private writer: Writer

  constructor(low: boolean) {
    this.near = low ? 8 : 16
    this.capacity = this.near + (low ? 24 : 52)
    this.visibility = new Float32Array(this.capacity * 2)
    let quads = 0
    for (let i = 0; i < this.capacity; ++i) {
      const near = i < this.near
      const limit = near ? detailQuads : simpleQuads
      const slot = { id: i, near, start: quads, limit, used: 0 }
      this.slots.push(slot)
      this.freeList(near).push(slot)
      quads += limit
    }
    if (quads * 4 >= 65535) throw new Error('Shops: pool exceeds 16-bit vertex range')
    this.writer = new Writer(new Float32Array(quads * 4 * stride))
    const vertices = this.vertices = new InterleavedBuffer(this.writer.array, stride).setUsage(DynamicDrawUsage)
    vertices.onUpload(() => vertices.clearUpdateRanges())
    const attr = (name: string, n: number, start: number) => {
      this.geometry.setAttribute(name, new InterleavedBufferAttribute(vertices, n, start))
    }
    attr('position', 3, 0)
    attr('normal', 3, 3)
    attr('uv', 2, 6)
    attr('color', 3, 8)
    attr('shopFace', 4, 11)
    attr('shopLot', 4, 15)
    this.indices = new BufferAttribute(new Uint16Array(quads * 6), 1).setUsage(DynamicDrawUsage)
    this.geometry.setIndex(this.indices)
    this.geometry.setDrawRange(0, 0)
  }

  private freeList(near: boolean) {
    return near ? this.freeDetail : this.freeSimple
  }

  update(bays: Bay[], epoch: number) {
    let changed = false
    for (const slot of this.slots) {
      const bay = slot.bay
      if (bay && (bay.selected !== epoch || bay.close !== slot.near)) {
        this.assigned.delete(bay)
        this.freeList(slot.near).push(slot)
        slot.bay = undefined
        changed = true
      }
    }
    for (const bay of bays) {
      let slot = this.assigned.get(bay)
      if (!slot) {
        slot = this.freeList(bay.close).pop()!
        slot.used = this.writer.write(bay, slot.near, slot.start, slot.limit, slot.id)
        slot.bay = bay
        this.assigned.set(bay, slot)
        this.vertices.addUpdateRange(slot.start * stride * 4, slot.used * stride * 4)
        changed = true
      }
      // Two floats per bay can change on every camera sample without
      // touching either geometry buffer. The detail mask nests inside base.
      this.visibility[2 * slot.id] = bay.coverage
      this.visibility[2 * slot.id + 1] = bay.close ? bay.coverage * bay.trim : 0
    }
    if (!changed) return

    // Rebuild only the compact list of active indices. Nothing stale is drawn.
    const indices = this.indices.array
    let count = 0
    for (const slot of this.slots) {
      if (!slot.bay) continue
      // Submit the trim and glazing before the backing wall for early depth rejection.
      for (let q = slot.start + slot.used - 1; q >= slot.start; --q) {
        const n = q * 4
        indices[count++] = n
        indices[count++] = n + 1
        indices[count++] = n + 2
        indices[count++] = n
        indices[count++] = n + 2
        indices[count++] = n + 3
      }
    }
    if (this.vertices.updateRanges.length > 0) {
      // If a pass was skipped while the camera moved, bound pending ranges.
      if (this.vertices.updateRanges.length > this.capacity) {
        this.vertices.clearUpdateRanges()
        this.vertices.addUpdateRange(0, this.vertices.array.length)
      }
      this.vertices.needsUpdate = true
    }
    this.indices.clearUpdateRanges()
    if (count) this.indices.addUpdateRange(0, count)
    this.indices.needsUpdate = true
    this.geometry.setDrawRange(0, count)
  }
}
