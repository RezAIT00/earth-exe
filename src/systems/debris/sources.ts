import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'
import type { Building, Context, Section, SimEvent } from '../../core/types'
import { clamp } from '../../core/math'
import { moduleSize } from '../facades/geometry'

export type Impact = Extract<SimEvent, {kind:'hit'|'break'|'settle'|'glass'}>
export type Slot = { event: Impact | null; transform: Matrix4; priority: number; distanceSq: number }

// Separate limits prevent a flash of glass events from starving a subsequent
// structural failure. Rejecting a lower priority event is constant time.
export class Queue {
  slots: Slot[]
  count = 0
  private weakest = 0
  constructor(n: number) {
    this.slots = Array.from({length:n}, () => ({ event:null, transform:new Matrix4(), priority:0, distanceSq:0 }))
  }
  accept(e: Impact, ctx: Context) {
    const p = e.kind === 'hit' ? e.hit : e
    const force = e.kind === 'hit' ? e.hit.energy : e.force
    if (!(force > .015) || !Number.isFinite(p.x+p.y+p.z+force)) return
    const camera = ctx.camera.position
    const d2 = (p.x-camera.x)**2+(p.z-camera.z)**2+(p.y-camera.y)**2
    const priority = (.24 + Math.min(force,2))/(1+d2/160000)
    if (this.count === this.slots.length && this.slots[this.weakest].priority >= priority) return
    const i = this.count < this.slots.length ? this.count++ : this.weakest
    const s = this.slots[i]
    s.event = e
    s.priority = priority
    s.distanceSq = d2
    if (e.kind !== 'hit') s.transform.copy(e.s.matrix)
    if (this.count === this.slots.length) {
      this.weakest = 0
      for (let k=1; k<this.count; k++) if (this.slots[k].priority < this.slots[this.weakest].priority) this.weakest = k
    }
  }
  clear() {
    for (let i=0; i<this.count; i++) this.slots[i].event = null
    this.count = 0
  }
}

// Sample in the original footprint, then move the release position and basis
// into the section pose captured at the instant of fracture. Arc length is
// independent of winding, concavities and redundant survey points.
export class Source {
  point = new Vector3()
  normal = new Vector3()
  rotation = new Quaternion()
  private up = new Vector3()
  private tangent = new Vector3()
  private basis = new Matrix4()
  private contact = new Vector3()
  private perimeter = 0
  private nearest = 0
  private closestSq = 0
  private sign = 1
  private ends = new Float64Array(64)
  private matrix = new Matrix4()
  private normals = new Matrix3()
  private building!: Building
  private section!: Section
  private pitch = 0
  private bay = 0

  bind(b: Building, s: Section, matrix: Matrix4, x: number, y: number, z: number) {
    this.building = b
    this.section = s
    this.matrix.copy(matrix)
    this.normals.getNormalMatrix(matrix)
    const p = this.contact.set(x,y,z).applyMatrix4(this.basis.copy(matrix).invert())
    this.up.set(0,1,0).transformDirection(matrix)
    const a = s.plan ?? b.outline
    if (a.length > this.ends.length) this.ends = new Float64Array(a.length)
    let area = 0, perimeter = 0, best = Infinity
    for (let i=0; i<a.length; i++) {
      const u = a[i], v = a[(i+1)%a.length]
      const dx = v[0]-u[0], dz = v[1]-u[1], len = Math.sqrt(dx*dx+dz*dz)
      area += u[0]*v[1]-v[0]*u[1]
      if (len > .0001) {
        const t = clamp(((p.x-u[0])*dx+(p.z-u[1])*dz)/(len*len),0,1)
        const dsq = (u[0]+dx*t-p.x)**2+(u[1]+dz*t-p.z)**2
        if (dsq < best) {
          best = dsq
          this.nearest = perimeter + len*t
        }
        perimeter += len
      }
      this.ends[i] = perimeter
    }
    this.perimeter = perimeter
    this.sign = Math.sign(area)
    this.closestSq = best
    if (perimeter < .01 || !this.sign || !b.sections.length) return false
    const pitch = moduleSize(b)
    this.pitch = pitch.level
    this.bay = pitch.bay
    return true
  }

  sample(random: () => number, window: boolean, settling: boolean) {
    const s = this.section, b = this.building
    const local = this.closestSq < 2.25 && random() < (window ? .95 : .58)
    const arc = local
      ? ((this.nearest + (random()-.5)*(window ? 8 : 16)) % this.perimeter + this.perimeter) % this.perimeter
      : random()*this.perimeter
    const outline = s.plan ?? b.outline
    let lo = 0, hi = outline.length-1
    while (lo < hi) {
      const mid = (lo+hi) >> 1
      if (this.ends[mid] <= arc) lo = mid+1
      else hi = mid
    }
    const a = outline[lo], c = outline[(lo+1)%outline.length]
    const start = lo ? this.ends[lo-1] : 0, length = this.ends[lo]-start
    const dx = (c[0]-a[0])/length, dz = (c[1]-a[1])/length
    let along = arc-start
    let y = local ? this.contact.y+(random()-.5)*7.5 : s.y0+random()*(s.y1-s.y0)
    if (window) {
      const bay = length / Math.max(1, Math.round(Math.round(length*32)/(32*this.bay)))
      along = (Math.floor(along/bay)+.5+(random()-.5)*.63)*bay
      const base = b.sections[0].y0
      y = base + (Math.floor((clamp(y,s.y0,s.y1-.001)-base)/this.pitch)+.53+(random()-.5)*.42)*this.pitch
    }
    if (settling) {
      const edge = Math.min(1.65,s.y1-s.y0) * random()
      y = this.up.y >= 0 ? s.y0+edge : s.y1-edge
    }
    this.point.set(a[0]+dx*along,clamp(y,s.y0,s.y1),a[1]+dz*along).applyMatrix4(this.matrix)
    this.normal.set(this.sign*dz,0,-this.sign*dx).applyNormalMatrix(this.normals)
    this.tangent.crossVectors(this.up,this.normal).normalize()
    this.rotation.setFromRotationMatrix(this.basis.makeBasis(this.tangent,this.up,this.normal))
  }
}
