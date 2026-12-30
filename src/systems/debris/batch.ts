import {
  Box3, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4,
  PlaneGeometry, Quaternion, Sphere, Vector3,
} from 'three'
import type { Group, Material } from 'three'
import { model, type Kind } from './models'
import { Body, integrate, supportPoints, type Air, type Pavement } from './physics'

// [moving, at rest]. Resting debris has its own eviction order. Big fragments
// never compete with a hail of small shards for either space or draw calls.
export const limits: Record<Kind, [number, number]> = {
  splinter: [3072,128], pane: [1280,192], chip: [640,768], concrete: [128,184],
  wall: [72,112], girder: [56,76], pile: [0,144],
}

const matrix = new Matrix4()
const position = new Vector3(), size = new Vector3()
const yaw = new Quaternion(), up = new Vector3(0,1,0)
const horizontal = new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-Math.PI/2)
const normal = new Vector3(), align = new Quaternion()
// The debris palette is shared across thousands of pieces. Convert an sRGB
// swatch to scene-linear once instead of exponentiating it per shard per frame.
const swatches=new Map<number,Color>()
function tint(hex:number) {
  let c=swatches.get(hex)
  if(!c){c=new Color(hex);swatches.set(hex,c)}
  return c
}
const color = new Color()

export function configure(root: Group, mesh: InstancedMesh) {
  mesh.name = mesh.geometry.name
  mesh.frustumCulled = false
  mesh.boundingSphere = new Sphere()
  mesh.raycast = () => {}
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  // The renderer can warm up all three materials on the first frame. A count
  // of zero skips the actual draw without hiding any shader from compile().
  mesh.count = 0
  root.add(mesh)
}

function include(box: Box3, p: Vector3, r: number) {
  box.min.x = Math.min(box.min.x,p.x-r)
  box.min.y = Math.min(box.min.y,p.y-r)
  box.min.z = Math.min(box.min.z,p.z-r)
  box.max.x = Math.max(box.max.x,p.x+r)
  box.max.y = Math.max(box.max.y,p.y+r)
  box.max.z = Math.max(box.max.z,p.z+r)
}

export function upload(a: InstancedBufferAttribute, first: number, end: number) {
  // Preserve pending edits if the renderer skipped this group on the last frame.
  const start = first*a.itemSize, stop = end*a.itemSize
  if (a.updateRanges.length) {
    const range = a.updateRanges[0]
    const lo = Math.min(start,range.start)
    range.count = Math.max(stop, range.start + range.count) - lo
    range.start = lo
  } else a.addUpdateRange(start,stop-start)
  a.needsUpdate = true
}

// Each parked block keeps its contact slot for as long as it exists.
export class Shadows {
  mesh: InstancedMesh
  private solidCount=0
  private first = Infinity
  private bounds = new Box3()
  constructor(root: Group, material: Material, capacity: number) {
    const plane = new PlaneGeometry()
    plane.name = 'debris/contact'
    this.mesh = new InstancedMesh(plane,material,capacity)
    configure(root,this.mesh)
    this.mesh.renderOrder = -1
  }
  put(index: number, b: Body, ground: number, pile: boolean) {
    const i = index < 0 ? this.solidCount++ : index
    if(index<0) {
      // All parked pieces have stable indices. Move a temporary slope mask
      // to the tail if this new piece needs the same slot.
      if(i < this.mesh.count) {
        this.mesh.getMatrixAt(i,matrix)
        this.mesh.setMatrixAt(this.mesh.count,matrix)
      }
      this.mesh.count++
    }
    const breadth = pile ? b.size.z : b.size.y
    size.set(b.size.x*1.55, breadth*1.6+.12, 1)
    position.set(b.p.x,ground+.004,b.p.z)
    yaw.copy(b.rotation)
    if (pile) yaw.multiply(horizontal)
    this.mesh.setMatrixAt(i,matrix.compose(position,yaw,size))
    include(this.bounds,position,.5*size.length())
    this.first = Math.min(this.first,i)
    return i
  }
  clearSlopes() { this.mesh.count=this.solidCount }
  slope(x:number,y:number,z:number,rotation:Quaternion,scale:number) {
    const i=this.mesh.count++
    yaw.copy(rotation).multiply(horizontal)
    size.set(scale*11.7,scale*9.6,1)
    position.set(x,y+.004,z)
    this.mesh.setMatrixAt(i,matrix.compose(position,yaw,size))
    include(this.bounds,position,.5*size.length())
    this.first=Math.min(this.first,i)
  }
  flush() {
    if (this.first < this.mesh.count) {
      upload(this.mesh.instanceMatrix,this.first,this.mesh.count)
      this.bounds.getBoundingSphere(this.mesh.boundingSphere!)
      this.mesh.frustumCulled = true
    }
    this.first = Infinity
  }
  reset() {
    this.mesh.count = this.solidCount = 0
    this.first = Infinity
    this.bounds.makeEmpty()
  }
}

export class Batch {
  readonly mesh: InstancedMesh
  readonly glass: boolean
  private readonly points: Float32Array
  private readonly bodies: Body[]
  private readonly shadowIds: Int32Array
  private readonly floors: Float32Array
  private readonly headings: Float32Array
  private readonly cells: Int32Array
  private readonly occupied = new Map<number,number>()
  private readonly pitch: number
  private flying = 0
  private parked = 0
  private next = 0
  private recycle = 0
  private first = Infinity
  private changed = false
  private tintChanged = false
  private tick = 0
  revision = 0
  private bounds = new Box3()
  private floorBounds = new Box3()
  constructor(readonly kind: Kind, low: boolean, root: Group, material: Material, private ao: Shadows) {
    const k = low ? .25 : 1
    const [moving,sleeping] = limits[kind]
    this.bodies = Array.from({length: moving*k}, () => new Body())
    this.shadowIds = new Int32Array(sleeping*k).fill(-1)
    this.floors = new Float32Array(sleeping*k)
    this.headings = new Float32Array(sleeping*k)
    this.cells = new Int32Array(sleeping*k)
    this.pitch = (kind==='chip'?11:kind==='girder'?37:26)*(low?1.6:1)
    this.glass = kind === 'pane' || kind === 'splinter'
    const geometry = model(kind,low)
    this.points = supportPoints(geometry)
    const capacity = (moving+sleeping)*k
    this.mesh = new InstancedMesh(geometry,material,capacity)
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage)
    this.mesh.receiveShadow = !this.glass
    configure(root,this.mesh)
  }

  get restingCount() { return this.parked }

  // The streets can be excavated after these pieces have stopped simulating.
  // Re-seat both the solid and its contact mask on a changed crater profile.
  refreshGround(ground:Pavement, scratch:Body) {
    const pile = this.kind==='pile'
    this.floorBounds.makeEmpty()
    for (let i=0; i<this.parked; i++) {
      const {p,rotation:q,size:s} = scratch
      this.mesh.getMatrixAt(i,matrix)
      matrix.decompose(p,q,s)
      const y = ground.level(p.x,p.z)
      const h = (p.y-this.floors[i]) * normal.set(0,pile?1:0,pile?0:1).applyQuaternion(q).y
      ground.normal(p.x,p.z,s.x,normal)
      p.y = y + h/normal.y
      this.floors[i] = y
      scratch.yaw = this.headings[i]
      q.setFromAxisAngle(up,scratch.yaw)
      if (!pile) q.multiply(horizontal)
      q.premultiply(align.setFromUnitVectors(up,normal))
      this.mesh.setMatrixAt(i,matrix.compose(p,q,s))
      include(this.floorBounds,p,s.length())
      if (!this.glass) this.ao.put(this.shadowIds[i],scratch,y,pile)
    }
    if (this.parked) { this.first = 0; this.changed = true }
  }

  // A local frame for small chips ringing a resting girder or slab.
  footing(i:number, out:Matrix4) {
    this.mesh.getMatrixAt(i,out)
    const e = out.elements
    position.set(e[12],this.floors[i]+.004,e[14])
    size.setFromMatrixScale(out)
    const len = this.kind==='chip'?.44+size.x*1.43:size.x
    const wide = size.y
    normal.set(e[8],e[9],e[10]).normalize()
    yaw.setFromAxisAngle(up,this.headings[i]).premultiply(align.setFromUnitVectors(up,normal))
    return out.compose(position,yaw,size.set(len,Math.min(1,len*.4),wide+.55))
  }

  acquire() {
    let i = this.flying
    if (this.flying < this.bodies.length) this.flying++
    else {
      // Give a fresh piece at least part of its arc under an event storm.
      i = this.recycle
      if (this.bodies[i].age < 1.5) return
      this.recycle = (i+1) % this.bodies.length
    }
    const b = this.bodies[i]
    b.age = b.hits = b.yaw = 0
    this.changed = this.tintChanged = true
    return b
  }
  // A late tower may shed hundreds of pieces into a single block. Reuse a
  // slot from that block or one of a crowded block's duplicate slots. Bound
  // the search even when every remaining slot serves a different street.
  private landing(p:Vector3) {
    const key=Math.floor(p.x/this.pitch)*65536+Math.floor(p.z/this.pitch)
    let slot=this.parked
    if(slot<this.cells.length)this.parked++
    else{
      slot=this.next
      for(let i=0;i<12;i++){
        const candidate=(this.next+i)%this.cells.length
        const cell=this.cells[candidate]
        if(cell===key || this.occupied.get(cell)! > 1){slot=candidate;break}
      }
      const old=this.cells[slot],n=this.occupied.get(old)!
      if(n===1)this.occupied.delete(old)
      else this.occupied.set(old,n-1)
      this.next=(slot+1)%this.cells.length
    }
    this.cells[slot]=key
    this.occupied.set(key,(this.occupied.get(key)??0)+1)
    return slot
  }
  park(b: Body, ground: number) {
    this.revision++
    const slot = this.landing(b.p)
    this.mesh.setMatrixAt(slot,matrix.compose(b.p,b.rotation,b.size))
    this.floors[slot] = ground
    this.headings[slot] = b.yaw
    this.mesh.setColorAt(slot,color.copy(tint(b.color)).multiplyScalar(this.glass ? .8 : .86))
    include(this.floorBounds,b.p,b.size.length())
    if (!this.glass) this.shadowIds[slot] = this.ao.put(this.shadowIds[slot],b,ground,this.kind === 'pile')
    this.first = Math.min(slot,this.first)
    this.changed = this.tintChanged = true
  }
  step(dt: number, air: Air, ground: Pavement) {
    if (!this.flying) return
    this.changed = true
    const probe = this.kind === 'wall' || this.kind === 'girder' || this.kind === 'concrete'
    this.tick++
    for (let i=this.flying-1; i>=0; i--) {
      const b = this.bodies[i]
      const result = integrate(b,dt,air,ground,this.points,this.glass)
      if (result === 'moving') {
        if (probe && (i+this.tick)%3 === 0) ground.deflect(b,dt*3)
        continue
      }
      if (result === 'park') this.park(b,b.ground)
      // Swap remove. The tail was already integrated on this tick.
      this.bodies[i] = this.bodies[--this.flying]
      this.bodies[this.flying] = b
      this.tintChanged = true
    }
  }
  flush() {
    if (!this.changed) return
    // Sleeping matrices are a ring at the start of the same draw. Only
    // repack the moving suffix, even when several fixed steps ran this frame.
    const count = this.mesh.count = this.parked + this.flying
    this.bounds.copy(this.floorBounds)
    for (let i=0; i<this.flying; i++) {
      const b = this.bodies[i], slot = this.parked + i
      include(this.bounds,b.p,b.radius)
      this.mesh.setMatrixAt(slot,matrix.compose(b.p,b.rotation,b.size))
      if (this.tintChanged) {
        const c=tint(b.color), dst=this.mesh.instanceColor!.array, i=slot*3
        dst[i]=c.r;dst[i+1]=c.g;dst[i+2]=c.b
      }
    }
    this.bounds.getBoundingSphere(this.mesh.boundingSphere!)
    this.mesh.frustumCulled = true
    const first = Math.min(this.first,this.parked)
    if (first < count) {
      upload(this.mesh.instanceMatrix,first,count)
      if (this.tintChanged) upload(this.mesh.instanceColor!,first,count)
    }
    this.changed = this.tintChanged = false
    this.first = Infinity
  }
  reset() {
    this.mesh.count = this.parked = this.flying = this.next = this.recycle = this.tick = this.revision = 0
    this.first = Infinity
    this.floorBounds.makeEmpty()
    this.shadowIds.fill(-1)
    this.occupied.clear()
    this.changed = this.tintChanged = false
  }
}
