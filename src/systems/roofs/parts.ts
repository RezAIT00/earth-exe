import {
  BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, Float32BufferAttribute,
  Matrix4, OctahedronGeometry, PlaneGeometry, Quaternion, Vector3,
} from 'three'
import type { Building, Section } from '../../core/types'
import { Tile } from './atlas'
import type { Deck } from './footprint'
import { exhaust, fanShroud, foliage, hoop, impeller } from './hardware'

export enum Shape {
  Mass, Steel, Flat, Tank, Cap, Ridge, Plant, Lamp, Pyramid, Pipe, Hoop, Fan, Exhaust, Rotor,
}
export const triangles = [10, 12, 2, 72, 24, 6, 80, 8, 4, 32, 144, 240, 304, 294]
export const levels = 5

// Two pitched panes and two triangular ends, closed underneath by the curb.
function ridge() {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([
    -.5, -.5, .5, .5, -.5, .5, .5, .5, 0, -.5, .5, 0,
    .5, -.5, -.5, -.5, -.5, -.5, -.5, .5, 0, .5, .5, 0,
    -.5, -.5, -.5, -.5, -.5, .5, -.5, .5, 0,
    .5, -.5, .5, .5, -.5, -.5, .5, .5, 0,
  ], 3))
  g.setAttribute('uv', new Float32BufferAttribute([
    0,0, 1,0, 1,1, 0,1, 0,0, 1,0, 1,1, 0,1, 0,0, 1,0, .5,1, 0,0, 1,0, .5,1,
  ], 2))
  g.setIndex([0,1,2, 0,2,3, 4,5,6, 4,6,7, 8,9,10, 11,12,13])
  g.computeVertexNormals()
  return g
}

export function geometries() {
  const mass = new BoxGeometry()
  const index = Array.from(mass.index!.array)
  index.splice(18, 6) // -Y is buried in a roof or another housing
  mass.setIndex(index)
  const pyramid = new ConeGeometry(Math.SQRT1_2, 1, 4, 1, true, Math.PI / 4).toNonIndexed()
  pyramid.computeVertexNormals()
  const tank = new CylinderGeometry(.5, .5, 1, 24)
  const sides = Array.from(tank.index!.array)
  sides.splice(144, 72) // covered by the conical cap
  tank.setIndex(sides)
  const shapes = [
    mass, new BoxGeometry(), new PlaneGeometry().rotateX(-Math.PI / 2),
    tank, new ConeGeometry(.5, 1, 24, 1, true), ridge(), foliage(), new OctahedronGeometry(.5), pyramid,
    new CylinderGeometry(.5, .5, 1, 8), hoop(), fanShroud(), exhaust(), impeller(),
  ]
  for (const g of shapes) {
    g.clearGroups()
    if (!g.hasAttribute('color')) {
      const pos = g.getAttribute('position'), tint = new Float32Array(pos.count*3).fill(1)
      if (g === mass) for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) < 0) tint.fill(.71, i*3, i*3+3)
      }
      g.setAttribute('color', new Float32BufferAttribute(tint,3))
    }
  }
  return shapes
}

export interface Plan {
  building: Building
  section: Section
  deck: Deck
  radius: number
  // Packed in additive LOD order. Each record holds shape, sRGB, both atlas
  // indices in one word, and a 3x4 affine rest-world transform.
  parts: Float32Array
  ends: Uint16Array
  costs: Uint16Array
}
export const stride = 15

// A roof can have several plans, including annexes on a setback. Only
// substantial housings, tanks and enclosed floors need a camera allowance.
// Antennas, wires and rails should never throw the observer up into the air.
export function cameraRoofs(plans:Plan[],sections:number) {
  const heights=new Float32Array(sections)
  for(const {section,parts,ends} of plans){
    for(let i=0;i<ends[3]*stride;i+=stride){
      const shape=parts[i]
      if(shape!==Shape.Mass&&shape!==Shape.Steel&&shape!==Shape.Tank&&shape!==Shape.Cap&&shape!==Shape.Pyramid)continue
      const w=Math.hypot(parts[i+3],parts[i+5]),d=Math.hypot(parts[i+9],parts[i+11])
      if(Math.min(w,d)<.76||w*d<2.4)continue
      const top=parts[i+13]+(Math.abs(parts[i+4])+Math.abs(parts[i+7])+Math.abs(parts[i+10]))*.5
      if(top>section.y1+.3)heights[section.id]=Math.max(heights[section.id],Math.min(section.y1+32,top))
    }
  }
  return heights
}

const up = new Vector3(0, 1, 0)

export function restMatrix(row: Float32Array, i: number, out: Matrix4) {
  return out.set(
    row[i+3], row[i+6], row[i+9], row[i+12],
    row[i+4], row[i+7], row[i+10], row[i+13],
    row[i+5], row[i+8], row[i+11], row[i+14],
    0, 0, 0, 1)
}

/** Reuse the scratch rows across lots, then keep a single tight array per lot. */
export class Builder {
  private rows = Array.from({ length: levels }, () => new Float32Array(128 * stride))
  private offsets = new Uint32Array(levels)
  private costs = new Uint16Array(levels)
  private basis = new Matrix4()
  private local = new Matrix4()
  private world = new Matrix4()
  private direction = new Vector3()
  private rotation = new Quaternion()
  private scale = new Vector3()
  private center = new Vector3()
  private radius = 0
  constructor(readonly lastLevel = levels - 1) {}

  begin(deck: Deck, y: number, flip: boolean) {
    this.offsets.fill(0)
    this.costs.fill(0)
    this.radius = 0
    this.basis.makeRotationY(deck.yaw + (flip ? Math.PI : 0)).setPosition(deck.x, y, deck.z)
  }

  point(x: number, z: number) {
    return this.center.set(x, 0, z).applyMatrix4(this.basis)
  }

  /** World-space wall segment, recessed just inside the measured outline. */
  edge(ax: number, az: number, bx: number, bz: number, h: number, color: number, winding: number, guard=false) {
    const m = this.basis.elements
    const dx = bx-ax, dz = bz-az, length = Math.hypot(dx,dz)
    const x = (ax+bx)*.5 - m[12] - winding*dz*.143/length
    const z = (az+bz)*.5 - m[14] + winding*dx*.143/length
    const u = x*m[0] + z*m[2], v = x*m[8] + z*m[10]
    const yaw = Math.atan2(-dz,dx) - Math.atan2(m[8],m[0])
    this.part(1, Shape.Mass, color, u, 0, v, length, h, .263, Tile.Coping, Tile.Paint, yaw)
    this.part(3, Shape.Steel, 0xbabbb4, u, h-.021, v, length, .089, .31, Tile.Coping, Tile.Paint, yaw)
    if(guard) this.guard(u,v,h,length,yaw)
    this.radius = Math.max(this.radius, (Math.hypot(u,v) + length*.5)**2 + h*h)
  }

  /** Galvanized two-rail protection along a selected exposed edge. The
   * stanchions bolt into the parapet even without the close-up coping. */
  guard(x: number, z: number, bottom: number, width: number, yaw=0) {
    const span=Math.min(width-.83,18.3), height=Math.max(.61,1.36-bottom)
    const n=Math.ceil(span/2.32)
    for(let i=0;i<=n;i++) {
      const at=(i/n-.5)*span, u=x+Math.cos(yaw)*at, v=z-Math.sin(yaw)*at
      this.part(2,Shape.Steel,0x737976,u,bottom-.02,v,.069,height+.064,.075,Tile.Paint,Tile.Paint,yaw)
      this.part(3,Shape.Steel,0x4a5352,u,bottom+.068,v,.146,.081,.137,Tile.Paint,Tile.Paint,yaw)
    }
    for(const t of [.54,1])
      this.part(2,Shape.Steel,t===1?0xbec1b8:0x828c8b,x,bottom+t*height,z,span+.08,.068,.067,Tile.Paint,Tile.Paint,yaw)
  }

  private write(level: number, shape: Shape, color: number, top: Tile, side: Tile) {
    const i = this.offsets[level]
    let row = this.rows[level]
    if (i + stride > row.length) {
      this.rows[level] = new Float32Array(row.length * 2)
      this.rows[level].set(row)
      row = this.rows[level]
    }
    row[i] = shape
    row[i + 1] = color
    row[i + 2] = top | (side << 8)
    const e = this.world.multiplyMatrices(this.basis, this.local).elements
    for (let j=0; j<4; j++) {
      row[i+3+j*3] = e[j*4]
      row[i+4+j*3] = e[j*4+1]
      row[i+5+j*3] = e[j*4+2]
    }
    this.costs[level] += triangles[shape]
    this.offsets[level] += stride
  }

  /** y is the bottom elevation measured from the structural roof. */
  part(level: number, shape: Shape, color: number, x: number, y: number, z: number,
       w: number, h: number, d: number, top = Tile.Paint, side = Tile.Paint, yaw = 0) {
    if (level > this.lastLevel) return
    if (yaw) this.local.makeRotationY(yaw).scale(this.scale.set(w,h,d))
    else this.local.makeScale(w,h,d)
    this.local.setPosition(x, shape === Shape.Flat ? y : y + h / 2, z)
    const rx = Math.abs(x) + w / 2, rz = Math.abs(z) + d / 2, ry = Math.abs(y) + h
    this.radius = Math.max(this.radius, rx * rx + ry * ry + rz * rz)
    this.write(level, shape, color, top, side)
  }

  tie(level: number, color: number, x0: number, y0: number, z0: number,
      x1: number, y1: number, z1: number, thickness: number, shape = Shape.Steel) {
    if (level > this.lastLevel) return
    const v = this.direction.set(x1 - x0, y1 - y0, z1 - z0)
    const length = v.length()
    this.rotation.setFromUnitVectors(up, v.divideScalar(length))
    this.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    this.local.compose(this.center, this.rotation, this.scale.set(thickness, length, thickness))
    this.radius = Math.max(this.radius, x0*x0 + y0*y0 + z0*z0, x1*x1 + y1*y1 + z1*z1)
    this.write(level, shape, color, Tile.Paint, Tile.Paint)
  }

  finish(building: Building, section: Section, deck: Deck): Plan {
    const ends = new Uint16Array(levels + 1)
    for (let i = 0; i < levels; i++) ends[i + 1] = ends[i] + this.offsets[i] / stride
    const parts = new Float32Array(ends[levels] * stride)
    for (let i = 0; i < levels; i++) parts.set(this.rows[i].subarray(0, this.offsets[i]), ends[i] * stride)
    return { building, section, deck, radius: Math.sqrt(this.radius) + 1, parts, ends, costs: this.costs.slice() }
  }
}
