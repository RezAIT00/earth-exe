import { clamp, rng } from '../../core/math'
import { Finish as F, type Builder, type Home, type Point } from '../homes/contract'

export function shade(c:number, k:number) {
  return (Math.min(255, (c>>16)*k)<<16) | (Math.min(255, ((c>>8)&255)*k)<<8) | Math.min(255,(c&255)*k)
}

// Look at one facade from outside. u goes right, y up, v towards the viewer.
// Slope corners are (±x,lip,z), ridge endpoints (±end,ridge,stop).
export class Face {
  readonly x:number
  readonly z:number
  readonly w:number
  readonly d:number
  readonly end:number
  readonly stop:number
  readonly lip:number
  readonly pitch:number
  readonly run:number
  readonly sloped:boolean
  readonly edge:number
  readonly shingles:number
  readonly trim:number
  constructor(readonly g:Builder, readonly h:Home, readonly dir:number, spanX:number, spanZ:number,
              alongZ:boolean, length:number, lip:number) {
    const odd = dir%2 === 1
    this.x = odd ? spanZ : spanX
    this.z = odd ? spanX : spanZ
    this.w = (odd ? h.d : h.w)*.5
    this.d = (odd ? h.w : h.d)*.5
    const shortEnd = odd !== alongZ
    this.sloped = !shortEnd || h.roof === 'hip'
    this.end = shortEnd ? 0 : length
    this.stop = shortEnd ? length : 0
    this.edge = this.z-this.d
    this.lip = lip
    this.run = this.z - this.stop
    this.pitch = (h.ridge-lip)/(this.sloped ? this.run : this.x)
    // Shingle batches fade at different rates. Keep the variation continuous
    // on each pitch, including the caps, exposed tabs and any repairs.
    const age=((h.seed>>>5)&255)/255
    const exposure=((h.seed>>>(dir*8))&255)/255
    this.shingles=shade(h.shingles,(h.garage?.85:.81)+age*.318+exposure*.112)
    this.trim=shade(h.trim,.985-age*.108)
  }
  p(u:number,y:number,v:number):Point {
    switch (this.dir) {
      case 0: return [u,y,v]
      case 1: return [v,y,-u]
      case 2: return [-u,y,-v]
      default: return [-v,y,u]
    }
  }
  at(v:number) { return this.lip + (this.z-v)*this.pitch }
  span(v:number) { return this.x - (this.x-this.end)*(this.z-v)/this.run }
  // On the roof plane. Lift is vertical, including on intersecting dormer roofs.
  s(u:number,v:number,lift=0) { return this.p(u,this.at(v)+lift,v) }
  // Rectangular surface parallel to the shingles. a is uphill, b downhill.
  patch(x:number,a:number,b:number,w:number,lift:number,m:F,c:number) {
    this.g.quad(this.s(x-w*.5,b,lift),this.s(x+w*.5,b,lift),this.s(x+w*.5,a,lift),this.s(x-w*.5,a,lift),m,c)
  }
  // Box with its lower edge at y.
  block(x:number,y:number,z:number,w:number,h:number,d:number,m:F,c:number) {
    const p=this.p(x,y+h*.5,z)
    this.g.box(p[0],p[1],p[2],w,h,d,m,c,this.dir*Math.PI*.5)
  }
  panel(x:number,y:number,z:number,w:number,h:number,m:F,c:number) {
    const l=x-w*.5, r=x+w*.5
    this.g.quad(this.p(l,y,z),this.p(r,y,z),this.p(r,y+h,z),this.p(l,y+h,z),m,c,
      m===F.Glass||m===F.Vent||m===F.Frosted ? [[0,0],[1,0],[1,1],[0,1]] : undefined)
  }
}

export function faces(g:Builder,h:Home) {
  const r = rng(h.seed ^ 0x693e1253)
  const hip = h.roof==='hip'
  const alongZ = hip ? h.d>=h.w : h.roof==='gable'
  const over = h.garage ? .19+.13*r() : (hip ? .51 : .37)+r()*.2
  const rake = h.garage ? .19 : .22+r()*.19
  const spanX = h.w*.5+clamp(Math.min(h.left,h.right)-.15,.045,hip||alongZ ? over : rake)
  const spanZ = h.d*.5+clamp(h.front-.15,.045,hip||!alongZ ? over : rake)
  const z = alongZ ? spanZ : spanX, x = alongZ ? spanX : spanZ
  const halfRidge = hip ? Math.max(.25,z-x*(.77+.29*r())) : z
  const lip = h.eave+(h.garage ? .167 : .198+.05*r())
  return [0,1,2,3].map(i=>new Face(g,h,i,spanX,spanZ,alongZ,halfRidge,lip))
}
