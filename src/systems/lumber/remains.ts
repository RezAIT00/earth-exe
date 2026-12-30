import {Vector3,type BufferGeometry} from 'three'
import {clamp,lerp,rng} from '../../core/math'
import type {Context,Section} from '../../core/types'
import type {DetailKit} from '../homes/builder'
import {Finish as F,type Home,type Point} from '../homes/contract'
import type {Footprints} from './contact'

export const timber=[0x98704b,0x76573b,0x957557,0xb1926c,0xd9b788,0xb9906b,0x806447]
export const clay=[0xa56848,0x995741,0x854d37,0xb7785e,0x804d40,0xca8b6d]
export const dust=[0x908473,0x645d55,0x89867f,0xada69a,0xbcb2a0,0x625954]
export const felt=[0x383736,0x2c2a29,0x423e3b,0x322f30]
export const pick=(list:number[],r:()=>number)=>list[Math.floor(r()*list.length)]
export const between=(a:Point,b:Point,t:number):Point=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)]
export type Level=0|1|2
type Ground=Context['groundDamage']

// Resolve the load-bearing face of the transformed prism. On a rolled floor
// the original wall can have more projected area than the floor itself.
// Keep shear, grade and slip, but cut individual boards in actual metres.
export class Remains {
  private origin:Vector3
  private u:Vector3
  private v:Vector3
  readonly a:number
  readonly b:number
  readonly height:number
  readonly seed:number
  readonly top:boolean
  readonly scale:number
  readonly grounded:boolean
  readonly limit:number
  readonly r:()=>number

  constructor(readonly g:DetailKit,readonly h:Home,s:Section,readonly level:Level,private ground?:Ground,readonly feet?:Footprints) {
    this.seed=h.seed^Math.imul(s.index+1,0x1f5571a)
    this.r=rng(this.seed)
    this.top=s.index===h.b.sections.length-1
    const c=Math.cos(h.yaw),k=Math.sin(h.yaw),m=s.matrix.elements
    const axis=(x:number,y:number,z:number)=>new Vector3(
      m[0]*x+m[4]*y+m[8]*z,m[1]*x+m[5]*y+m[9]*z,m[2]*x+m[6]*y+m[10]*z)
    let u=axis(c*h.w,0,-k*h.w),v=axis(k*h.d,0,c*h.d),w=axis(0,s.y1-s.y0,0)
    const area=(a:Vector3,b:Vector3)=>Math.abs(a.x*b.z-b.x*a.z)
    if(area(u,w)>area(u,v)&&area(u,w)>area(v,w))[w,v]=[v,w]
    else if(area(v,w)>area(u,v))[w,u]=[u,w]
    const det=u.x*v.z-u.z*v.x
    const rise=w.y-((w.x*v.z-w.z*v.x)*u.y+(u.x*w.z-u.z*w.x)*v.y)/(det||1)
    this.height=clamp(Math.abs(rise),.29,2.38)
    this.origin=new Vector3(h.x,(s.y0+s.y1)*.5,h.z).applyMatrix4(s.matrix)
    this.origin.y-=this.height*.5
    this.a=Math.max(.5,Math.hypot(u.x,u.z)*.5)
    this.b=Math.max(.5,Math.hypot(v.x,v.z)*.5)
    // Small garages and buried floors need much less fine scatter.
    const coverage=clamp(Math.abs(det)/91,.12,1)
    const ratio=(this.top?1:.81)*(.68+.32*coverage)
    this.limit=Math.round([1580,4950,10600][level]*ratio)
    this.u=u.multiplyScalar(.5/this.a)
    this.v=v.multiplyScalar(.5/this.b)
    this.scale=clamp(Math.min(this.a,this.b)/3,.57,1.12)
    const bottom=this.origin.y-Math.abs(this.u.y*this.a)-Math.abs(this.v.y*this.b)
    this.grounded=bottom-(ground?.(this.origin.x,this.origin.z)??.12)<.44
    g.start({...h,x:0,z:0,yaw:0})
  }

  point(x:number,z:number,y:number):Point {
    const o=this.origin,u=this.u,v=this.v
    return [o.x+u.x*x+v.x*z,o.y+u.y*x+v.y*z+y,o.z+u.z*x+v.z*z]
  }

  // The lowest floor can spill onto terrain. Upper floors fall away to
  // the underside of their own bearing, including those resting on roofs.
  bottom(x:number,z:number){
    if(!this.grounded)return -.14
    const p=this.point(x,z,0)
    return clamp((this.ground?.(p[0],p[2])??.15)-p[1],-3.2,.31)
  }
  terrain(p:Point){return this.ground?.(p[0],p[2])}
  room(triangles:number){return this.g.used/3+triangles<this.limit}

  // Rectangular section in a local orthonormal frame, with end grain and
  // a skew cut. Across the grain and along it have independent UVs.
  beam(a:Point,b:Point,w:number,d:number,tint:number,mat=F.Wood,cut=0) {
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],l=Math.sqrt(x*x+y*y+z*z)
    if(l<.018)return
    const t=Math.sqrt(x*x+z*z),nx=t>1e-6?-z/t:1,nz=t>1e-6?x/t:0
    const vx=nz*y/l,vy=-t/l,vz=-nx*y/l
    const pt=(p:Point,i:number,j:number,k:number):Point=>[
      p[0]+(nx*i*w+vx*j*d)*.5+x*k/l,
      p[1]+vy*j*d*.5+y*k/l,
      p[2]+(nz*i*w+vz*j*d)*.5+z*k/l]
    const a0=pt(a,-1,-1,0),a1=pt(a,1,-1,0),a2=pt(a,1,1,0),a3=pt(a,-1,1,0)
    const b0=pt(b,-1,-1,cut),b1=pt(b,1,-1,-cut),b2=pt(b,1,1,-cut),b3=pt(b,-1,1,cut)
    const g=this.g
    g.quad(a0,a1,b1,b0,mat,tint,[[0,0],[0,w],[l,w],[l,0]])
    g.quad(a1,a2,b2,b1,mat,tint,[[0,0],[0,d],[l,d],[l,0]])
    g.quad(a3,a0,b0,b3,mat,tint,[[0,0],[0,d],[l,d],[l,0]])
    if(this.level||Math.abs(y)>.57*l)g.quad(a2,a3,b3,b2,mat,tint,[[0,0],[0,w],[l,w],[l,0]])
    if(this.level){
      const end=mat===F.Wood||mat===F.Paint?0xc49b70:tint
      g.quad(a3,a2,a1,a0,mat,end)
      g.quad(b0,b1,b2,b3,mat,end)
    }
  }
}

// Bake local occlusion from the actual overlapping decks, framing and
// scree. A small height atlas is shared by successive builds. The two
// radii distinguish a deep cavity from the edge of one narrow batten.
const stride=96,grid=new Float32Array(stride*stride)
const rays=[1,-1,stride,-stride,stride+1,stride-1,1-stride,-1-stride]
export function occlude(g:BufferGeometry) {
  const p=g.getAttribute('position').array,c=g.getAttribute('color').array,idx=g.index!.array
  const {center,radius}=g.boundingSphere!
  const scale=(stride/2-6)/Math.max(radius,.1)
  const cx=stride*.5-center.x*scale,cz=stride*.5-center.z*scale
  grid.fill(-Infinity)
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]*3,b=idx[i+1]*3,d=idx[i+2]*3
    const x=p[a]*scale+cx,z=p[a+2]*scale+cz
    const ux=(p[b]-p[a])*scale,uz=(p[b+2]-p[a+2])*scale
    const vx=(p[d]-p[a])*scale,vz=(p[d+2]-p[a+2])*scale
    const det=ux*vz-uz*vx
    if(Math.abs(det)<.01)continue
    const maxX=x+Math.max(0,ux,vx),maxZ=z+Math.max(0,uz,vz)
    for(let j=Math.ceil(z+Math.min(0,uz,vz));j<=maxZ;j++){
      for(let k=Math.ceil(x+Math.min(0,ux,vx));k<=maxX;k++){
        const u=((k-x)*vz-(j-z)*vx)/det,v=((j-z)*ux-(k-x)*uz)/det
        if(u<0||v<0||u+v>1)continue
        const h=p[a+1]*(1-u-v)+u*p[b+1]+v*p[d+1]
        const id=j*stride+k
        grid[id]=Math.max(grid[id],h)
      }
    }
  }
  for(let i=0;i<p.length;i+=3){
    const id=Math.round(cx+p[i]*scale)+stride*Math.round(cz+p[i+2]*scale)
    const y=p[i+1]+.022
    let light=1
    for(const d of rays){
      const h=Math.max(grid[id+d]-y,(grid[id+3*d]-y)*.39)
      light-=.106*clamp(h*scale,0,1)
    }
    for(let j=i;j<i+3;j++)c[j]=Math.round(c[j]*light)
  }
}
