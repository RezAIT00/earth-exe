import { Finish, type Builder, type Point } from '../homes/contract'
import type { Porch } from './plan'

/** Construct in a door-centred frame. The shared assembler supplies the
 * site transform, material slots, normals, shadows and fracture groups. */
export class Joinery {
  private x: number
  private z: number
  constructor(readonly g: Builder, readonly plan: Porch) {
    this.x = plan.h.doorX
    this.z = plan.h.d * .5
  }

  private at(p: Point): Point { return [p[0] + this.x, p[1], p[2] + this.z] }

  quad(a: Point, b: Point, c: Point, d: Point, f: Finish, color: number) {
    this.g.quad(this.at(a), this.at(b), this.at(c), this.at(d), f, color)
  }

  // Alfresco timber is cut along the grain. Keep the long UV axis along
  // the member through changes of direction, including battered columns.
  private board(a: Point, b: Point, c: Point, d: Point, f: Finish, color: number) {
    if (f !== Finish.Wood && f !== Finish.Paint) return this.quad(a,b,c,d,f,color)
    const length = Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2])
    const width = Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const u = a[1] + a[0]*.221, v = a[2] + a[0]*.137
    this.g.quad(this.at(a),this.at(b),this.at(c),this.at(d),f,color,
      [[u,v],[u,v+width],[u+length,v+width],[u+length,v]])
  }

  tri(a: Point, b: Point, c: Point, f: Finish, color: number) {
    this.g.tri(this.at(a), this.at(b), this.at(c), f, color)
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, f: Finish, color: number) {
    this.g.box(x + this.x, y, z + this.z, w, h, d, f, color)
  }

  tube(a: Point, b: Point, r: number, f: Finish, color: number, n = 8, caps = false, r2 = r) {
    this.g.tube(this.at(a), this.at(b), r, f, color, n, caps, r2)
  }

  top(x: number, y: number, z: number, w: number, d: number, f: Finish, color: number) {
    const l = x - w / 2, r = x + w / 2, a = z - d / 2, b = z + d / 2
    this.quad([l,y,b],[r,y,b],[r,y,a],[l,y,a],f,color)
  }

  front(x: number, y: number, z: number, w: number, h: number, f: Finish, color: number) {
    const l = x - w / 2, r = x + w / 2, a = y - h / 2, b = y + h / 2
    this.quad([l,a,z],[r,a,z],[r,b,z],[l,b,z],f,color)
  }

  /** Tapered four-sided stock. The ends die into the cap and base. */
  shaft(x: number, z: number, y0: number, y1: number, width: number, f: Finish, color: number, end = width) {
    const w = width * .5, e = end * .5
    const a: Point = [x-w,y0,z+w], b: Point = [x+w,y0,z+w], c: Point = [x+w,y0,z-w], d: Point = [x-w,y0,z-w]
    const A: Point = [x-e,y1,z+e], B: Point = [x+e,y1,z+e], C: Point = [x+e,y1,z-e], D: Point = [x-e,y1,z-e]
    this.board(a,b,B,A,f,color)
    this.board(b,c,C,B,f,color)
    this.board(c,d,D,C,f,color)
    this.board(d,a,A,D,f,color)
  }

  /** Rectangular stock following a rake, stair pitch or diagonal brace.
   * Width is across the member. Height is normal to its pitch. */
  beam(a: Point, b: Point, w: number, h: number, f: Finish, color: number, caps = false) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
    const run = Math.hypot(dx,dz), len = Math.hypot(run,dy)
    const ux = run ? dz / run : 1, uz = run ? -dx / run : 0
    const vx = uz * dy / len, vy = run / len, vz = -ux * dy / len
    const corner = (p: Point, u: number, v: number): Point => [
      p[0] + ux*u + vx*v, p[1] + vy*v, p[2] + uz*u + vz*v,
    ]
    w /= 2
    h /= 2
    const p = corner(a,-w,-h), q = corner(a,w,-h), r = corner(a,w,h), s = corner(a,-w,h)
    const P = corner(b,-w,-h), Q = corner(b,w,-h), R = corner(b,w,h), S = corner(b,-w,h)
    this.board(p,q,Q,P,f,color)
    this.board(q,r,R,Q,f,color)
    this.board(r,s,S,R,f,color)
    this.board(s,p,P,S,f,color)
    if (caps) {
      this.quad(s,r,q,p,f,color)
      this.quad(P,Q,R,S,f,color)
    }
  }
}
