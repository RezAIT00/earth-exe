import { Finish as F, type Builder, type Point } from '../homes/contract'
import type { XZ } from '../../core/types'

export const fullUV: [XZ, XZ, XZ, XZ] = [[0,0],[1,0],[1,1],[0,1]]
export function tint(color:number, k:number) {
  return (Math.min(255,(color>>16)*k)<<16) | (Math.min(255,((color>>8)&255)*k)<<8) | Math.min(255,(color&255)*k)
}

/** Elevation in metre coordinates. x is to the viewer's right, z goes
 * toward the viewer. Rotating the plane also handles angled bay returns. */
export class Plane {
  constructor(readonly g:Builder,readonly ox:number,readonly oz:number,
              readonly tx:number,readonly tz:number,readonly projection=1) {}

  p(x:number,y:number,z:number):Point {
    const d=z<0?z:z*this.projection
    return [this.ox+x*this.tx-d*this.tz,y,this.oz+x*this.tz+d*this.tx]
  }
  face(x0:number,y0:number,x1:number,y1:number,z:number,m:F,c:number,unit=false) {
    if(x1-x0<.0005 || y1-y0<.0005)return
    this.g.quad(this.p(x0,y0,z),this.p(x1,y0,z),this.p(x1,y1,z),this.p(x0,y1,z),m,c,
      unit?fullUV:[[x0,y0],[x1,y0],[x1,y1],[x0,y1]])
  }
  slab(x0:number,y0:number,x1:number,y1:number,z:number,back:number,m:F,c:number,which:'all'|'rail'|'post'='all',unit=false) {
    this.face(x0,y0,x1,y1,z,m,c,unit)
    if(which!=='post'){
      this.ledge(x0,x1,y1,back,z,m,c)
      this.ledge(x0,x1,y0,z,back,m,tint(c,.82))
    }
    if(which!=='rail'){
      this.return(x0,y0,y1,z,back,m,c)
      this.return(x1,y0,y1,back,z,m,c)
    }
  }
  ledge(x0:number,x1:number,y:number,z0:number,z1:number,m:F,c:number) {
    this.g.quad(this.p(x0,y,z1),this.p(x1,y,z1),this.p(x1,y,z0),this.p(x0,y,z0),m,c)
  }
  return(x:number,y0:number,y1:number,z0:number,z1:number,m:F,c:number) {
    this.g.quad(this.p(x,y0,z1),this.p(x,y0,z0),this.p(x,y1,z0),this.p(x,y1,z1),m,c)
  }
  /** A moulding connecting two contours. Positive inset makes the opening
   * smaller. Positive depth points toward the street. */
  surround(l:number,b:number,r:number,t:number,back:number,z:number,inset:number,m:F,c:number) {
    const a=this.p(l,b,back), d=this.p(l,t,back), e=this.p(r,b,back), f=this.p(r,t,back)
    const u=this.p(l+inset,b+inset,z), v=this.p(r-inset,b+inset,z)
    const w=this.p(r-inset,t-inset,z), q=this.p(l+inset,t-inset,z)
    this.g.quad(a,e,v,u,m,c)
    this.g.quad(e,f,w,v,m,c)
    this.g.quad(f,d,q,w,m,c)
    this.g.quad(d,a,u,q,m,c)
  }
  /** Thin raised field with a sloping bevel. */
  panel(l:number,b:number,r:number,t:number,back:number,front:number,inset:number,m:F,c:number) {
    this.surround(l,b,r,t,back,front,inset,m,tint(c,.91))
    this.face(l+inset,b+inset,r-inset,t-inset,front,m,c)
  }
  /** Thick stroke in a vertical plane for metal straps and house numerals. */
  stroke(x0:number,y0:number,x1:number,y1:number,z:number,w:number,m:F,c:number) {
    const len=Math.hypot(x1-x0,y1-y0)
    if(len<.0001)return
    const u=(y1-y0)*w/(len*2), v=(x0-x1)*w/(len*2)
    this.g.quad(this.p(x0+u,y0+v,z),this.p(x1+u,y1+v,z),
      this.p(x1-u,y1-v,z),this.p(x0-u,y0-v,z),m,c)
  }
  pin(x:number,y:number,z:number,depth:number,radius:number,m:F,c:number,segments=6) {
    this.g.tube(this.p(x,y,z),this.p(x,y,z+depth),radius,m,c,segments,true)
  }
}
