import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'

export type P = [number, number, number]
export const tau = Math.PI * 2
export const wheel = .344, rear = -.502, front = .542, bb = -.078, axle = .282, crank = .167
export const enum Part { Fixed, Back, Front, Crank, LeftPedal, RightPedal }
export const enum Show { All, City, Road, Park, Ride, Basket, Pannier, Cradle }
export const enum Finish { Steel, Chrome, Enamel, Tyre, Hide, Grip, Decal, Red, White, Amber, Weave, Sidewall, Shade }

// The wheel planes face +X. The bicycle travels along local +Z. All dimensions
// are in metres. Part and option travel with each vertex into both GPU passes.
export class Frame {
  private positions: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private flags: number[] = []
  private index: number[] = []
  private shade = new Color()
  part = Part.Fixed
  show = Show.All
  finish = Finish.Steel
  constructor(readonly detail: boolean) {}

  coat(rgb: number, finish = Finish.Steel) {
    this.shade.setHex(rgb)
    this.finish = finish
  }
  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, value = 1) {
    this.positions.push(x,y,z)
    this.normals.push(nx,ny,nz)
    const {r,g,b} = this.shade
    this.colors.push(r*value,g*value,b*value)
    this.flags.push(this.part,this.show,this.finish)
  }
  private join(at: number, count: number, reverse = false) {
    for (let i = 0; i < count; i++) {
      const a = at+i, b = at+(i+1)%count
      if (reverse) this.index.push(a,a+count,b,b,a+count,b+count)
      else this.index.push(a,b,a+count,b,b+count,a+count)
    }
  }
  // Radius varies along the axis. End caps use a separate normal for a clean
  // highlight at the shoulder of a hub, spoke nipple, bolt or tube collar.
  tube(a: P, b: P, radius: number, sides = this.detail ? 10 : 6, end = radius, caps = false) {
    const u = new Vector3(...b).sub(new Vector3(...a)), length = u.length()
    if (length < 1e-6) return
    u.divideScalar(length)
    const v = new Vector3(0,0,1)
    if (Math.abs(u.z) > .88) v.set(1,0,0)
    v.cross(u).normalize()
    const w = new Vector3().crossVectors(u,v)
    const taper = (radius-end)/length, unit = 1/Math.sqrt(1+taper*taper)
    const at = this.positions.length/3
    for (let j=0;j<2;j++) {
      const r = j ? end : radius, p = j ? b : a
      for (let i=0;i<sides;i++) {
        const c = Math.cos(tau*i/sides), s = Math.sin(tau*i/sides)
        const x = v.x*c+w.x*s, y = v.y*c+w.y*s, z = v.z*c+w.z*s
        this.vertex(p[0]+r*x,p[1]+r*y,p[2]+r*z,
          (x+taper*u.x)*unit,(y+taper*u.y)*unit,(z+taper*u.z)*unit)
      }
    }
    this.join(at,sides)
    if (caps) for (let k=0;k<2;k++) {
      const cut = this.positions.length/3, sign = k*2-1
      for (let i=0;i<sides;i++) {
        const m = 3*(at+k*sides+i)
        this.vertex(this.positions[m],this.positions[m+1],this.positions[m+2],sign*u.x,sign*u.y,sign*u.z)
        if (i>1) this.index.push(cut,cut+i-k,cut+i-1+k)
      }
    }
  }
  // Transport one cross section down a pipe, using the averaged tangent at
  // bends. The mitres remain joined even in the handlebar return and cables.
  pipe(path: P[], r: number, n = this.detail ? 7 : 4) {
    const axis = new Vector3(), v = new Vector3(), w = new Vector3()
    for (let i=0;i<path.length;i++) {
      const p = path[i], a = path[Math.max(i-1,0)], b = path[Math.min(i+1,path.length-1)]
      axis.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
      if (i===0) v.set(Math.abs(axis.x)<.91?1:0,Math.abs(axis.x)<.91?0:1,0)
      w.crossVectors(axis,v).normalize()
      v.crossVectors(w,axis)
      const start = this.positions.length/3
      for (let j=0;j<n;j++) {
        const s = Math.sin(tau*j/n), c = Math.cos(tau*j/n)
        const x = c*v.x+s*w.x, y = c*v.y+s*w.y, z = c*v.z+s*w.z
        this.vertex(p[0]+r*x,p[1]+r*y,p[2]+r*z,x,y,z)
      }
      if (i) this.join(start-n,n)
    }
  }
  cable(a: P, b: P, c: P, d: P, radius: number, steps = this.detail ? 12 : 5, sides = 5) {
    const path: P[] = []
    for (let i=0;i<=steps;i++) {
      const t = i/steps, s = 1-t
      path.push(a.map((x,j)=>x*s**3+3*b[j]*t*s*s+3*c[j]*s*t*t+d[j]*t**3) as P)
    }
    this.pipe(path,radius,sides)
  }
  // A swept elliptical section. Thin flat sections form machined annuli,
  // and the larger aspect ratios form rims, mudguards and sidewalls.
  ring(p: P, radius: number, depth: number, width: number, steps: number, n=6, start=0, end=tau) {
    const at = this.positions.length/3, closed = end-start===tau
    for (let j=0;j<(closed?steps:steps+1);j++) {
      const a = start + (end-start)*j/steps, s = Math.sin(a), c = Math.cos(a)
      for (let i=0;i<n;i++) {
        const b = tau*i/n, h = Math.sin(b), k = Math.cos(b)
        const x = h/width, radial = k/depth, inv = 1/Math.sqrt(x*x+radial*radial)
        this.vertex(p[0]+h*width,p[1]+(radius+depth*k)*c,p[2]+(radius+depth*k)*s,
          x*inv,c*radial*inv,s*radial*inv,1+.12*k)
      }
      if (j) this.join(at+(j-1)*n,n,true)
    }
    if (closed) for (let i=0;i<n;i++) {
      const a = at+i, b = at+(i+1)%n, off = (steps-1)*n
      this.index.push(a+off,a,b+off,b+off,a,b)
    }
  }
  // Cross sections along +Z, each giving z, x-radius, y-radius and y centre.
  form(x: number, rings: [number,number,number,number][], n=10, square=false) {
    for (let i=0;i<rings.length;i++) {
      const [z,rx,ry,y] = rings[i], a = rings[Math.max(0,i-1)], b = rings[Math.min(i+1,rings.length-1)]
      const at = this.positions.length/3
      for (let j=0;j<n;j++) {
        const angle = j*tau/n, cs = Math.cos(angle), sn = Math.sin(angle)
        const c=square?Math.sign(cs)*Math.sqrt(Math.abs(cs)):cs
        const s=square?Math.sign(sn)*Math.sqrt(Math.abs(sn)):sn
        const u = (square?c**3:c)/rx, v = (square?s**3:s)/ry
        const w=-(u*(b[1]-a[1])*c+v*((b[2]-a[2])*s+b[3]-a[3]))/(b[0]-a[0])
        const inv = 1/Math.hypot(u,v,w)
        this.vertex(x+c*rx,y+s*ry,z,u*inv,v*inv,w*inv,.84+.16*s)
      }
      if (i) this.join(at-n,n)
    }
  }
  contact() {
    this.coat(0x161411,Finish.Shade)
    const at=this.positions.length/3
    for(const [x,z] of [[-.34,-.96],[-.34,.96],[.34,.96],[.34,-.96]])this.vertex(x,.006,z,0,1,0)
    this.index.push(at,at+1,at+2,at,at+2,at+3)
  }
  build() {
    const g = new BufferGeometry()
    g.setIndex(this.index)
    g.setAttribute('position',new Float32BufferAttribute(this.positions,3))
    g.setAttribute('normal',new Float32BufferAttribute(this.normals,3))
    g.setAttribute('color',new Float32BufferAttribute(this.colors,3))
    g.setAttribute('fitting',new Float32BufferAttribute(this.flags,3))
    g.computeBoundingSphere()
    return g
  }
}
