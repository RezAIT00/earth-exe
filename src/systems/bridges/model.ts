import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Mesh, Uint8BufferAttribute } from 'three'
import type { Material } from 'three'
import type { Axis } from './sites'
import type { Member } from './motion'

export type P=[number,number,number]
export enum Finish { Steel, Stone, Road, Timber, Lamp, Marker, Glass, Flag, Wire, Cement, Stripe, Brass, Hillside, Union, London, Slate, BlueChain, TrimLight, Shell, Screen }
// The low five bits continue to identify the original finish after failure.
export const OUTAGE=32
const color=new Color()
const palette=new Map<number,number[]>()
function rgb(c:number){
  let result=palette.get(c)
  if(!result){result=color.setHex(c).toArray();palette.set(c,result)}
  return result
}
const unit:Axis={x:0,z:0,dx:1,dz:0}
export interface Run { start:number; end:number; position:BufferAttribute; normal:BufferAttribute; finish:BufferAttribute; backup?:Float32Array }

/** Indexed surface builder. Longitudinal station, height and cross-deck offset
 * are converted to local map coordinates once, including the face normals. */
export class Batch {
  axis:Axis=unit
  private pos:number[]=[]
  private normal:number[]=[]
  private indices:number[]=[]
  private uv:number[]=[]
  private color:number[]=[]
  private finish:number[]=[]
  private sections:{member:Member|undefined;start:number}[]=[]
  set member(m:Member|undefined) {
    if(this.sections.at(-1)?.member!==m)this.sections.push({member:m,start:this.pos.length})
  }
  get count(){return this.indices.length/3}

  // Thin wire has a cylindrical profile in the fragment shader. Store a
  // tangent in the normal channel so the same rigid motion works after a hit.
  strand(a:P,b:P,r:number,c:number){
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2]
    const l=Math.hypot(x,y,z),i=this.finish.length
    if(l<1e-6)return
    for(const p of [a,b])for(const side of [-r,r]){
      this.vertex(p,x/l,y/l,z/l,c,Finish.Wire,1,side,0)
    }
    this.indices.push(i,i+1,i+2,i+1,i+2,i+3)
  }

  private vertex(p:P,nx:number,ny:number,nz:number,c:number,f:Finish,scale:number,u:number,v:number){
    const {x,z,dx,dz}=this.axis
    this.pos.push(x+dx*p[0]-dz*p[2],p[1],z+dz*p[0]+dx*p[2])
    this.normal.push(dx*nx-dz*nz,ny,dz*nx+dx*nz)
    this.uv.push(u,v)
    const a=rgb(c)
    const l=255*scale
    this.color.push(Math.min(255,Math.round(a[0]*l)),Math.min(255,Math.round(a[1]*l)),Math.min(255,Math.round(a[2]*l)))
    this.finish.push(f)
  }
  quad(a:P,b:P,c:P,d:P,tint:number,f=Finish.Steel,gain=1,tex?:number[]) {
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2]
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
    const l=Math.sqrt(nx*nx+ny*ny+nz*nz)
    if(l<1e-9)return
    nx/=l;ny/=l;nz/=l
    const base=this.finish.length
    const horizontal=Math.abs(ny)>.707
    const across=!horizontal&&Math.abs(nx)>Math.abs(nz)
    const points=[a,b,c,d]
    for(let k=0;k<4;k++){
      const p=points[k]
      this.vertex(p,nx,ny,nz,tint,f,gain,tex?tex[2*k]:across?p[2]:p[0],tex?tex[2*k+1]:horizontal?p[2]:p[1])
    }
    this.indices.push(base,base+1,base+2)
    if(c!==d)this.indices.push(base,base+2,base+3)
  }
  // Four-sided taper with independent lower and upper dimensions.
  block(x:number,y:number,z:number,w:number,h:number,d:number,c:number,f=Finish.Steel,topW=w,topD=d) {
    const a:P=[x-w/2,y,z-d/2],b:P=[x+w/2,y,z-d/2],e:P=[x+w/2,y,z+d/2],g:P=[x-w/2,y,z+d/2]
    const i:P=[x-topW/2,y+h,z-topD/2],j:P=[x+topW/2,y+h,z-topD/2],k:P=[x+topW/2,y+h,z+topD/2],l:P=[x-topW/2,y+h,z+topD/2]
    this.quad(a,i,j,b,c,f)
    this.quad(b,j,k,e,c,f)
    this.quad(e,k,l,g,c,f)
    this.quad(g,l,i,a,c,f)
    this.quad(i,l,k,j,c,f,1.04)
    this.quad(a,b,e,g,c,f,.63)
  }
  // Rectangular beam, dimensioned across and normal to its own axis.
  beam(a:P,b:P,w:number,h:number,color:number,f=Finish.Steel,cap=false){
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2]
    const d=Math.sqrt(x*x+z*z),l=Math.sqrt(d*d+y*y)
    if(l<1e-6)return
    const ux=d>1e-6?-z/d:1,uz=d>1e-6?x/d:0
    const vx=y*uz/l,vy=(z*ux-x*uz)/l,vz=-y*ux/l
    const corner=(p:P,u:number,v:number):P=>[p[0]+u*ux+v*vx,p[1]+v*vy,p[2]+u*uz+v*vz]
    w/=2;h/=2
    const i=corner(a,w,-h),j=corner(a,w,h),k=corner(a,-w,h),m=corner(a,-w,-h)
    const r=corner(b,w,-h),s=corner(b,w,h),t=corner(b,-w,h),u=corner(b,-w,-h)
    this.quad(i,j,s,r,color,f)
    this.quad(j,k,t,s,color,f,.81)
    this.quad(k,m,u,t,color,f)
    this.quad(m,i,r,u,color,f,1.08)
    if(cap){this.quad(m,k,j,i,color,f);this.quad(r,s,t,u,color,f)}
  }
  // Shared ring vertices give smooth shading even for slender distant cables.
  rod(a:P,b:P,r:number,color:number,n=5,f=Finish.Wire,r2=r){
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2]
    const d=Math.sqrt(x*x+z*z),l=Math.sqrt(d*d+y*y)
    if(l<1e-6)return
    const ux=d>1e-6?-z/d:1,uz=d>1e-6?x/d:0
    const vx=y*uz/l,vy=(z*ux-x*uz)/l,vz=-y*ux/l
    const start=this.finish.length
    for(let i=0;i<n;i++){
      const angle=i*Math.PI*2/n,co=Math.cos(angle),si=Math.sin(angle)
      const nx=ux*co+vx*si,ny=vy*si,nz=uz*co+vz*si
      this.vertex([a[0]+nx*r,a[1]+ny*r,a[2]+nz*r],nx,ny,nz,color,f,1,i/n,0)
      this.vertex([b[0]+nx*r2,b[1]+ny*r2,b[2]+nz*r2],nx,ny,nz,color,f,1,i/n,l)
      const v=start+2*i,u=start+2*((i+1)%n)
      this.indices.push(v,u,u+1,v,u+1,v+1)
    }
  }
  build(name:string,material:Material) {
    const geometry=new BufferGeometry()
    const position=new Float32BufferAttribute(this.pos,3)
    const normal=new Float32BufferAttribute(this.normal,3)
    geometry.setAttribute('position',position)
    geometry.setAttribute('normal',normal)
    geometry.setAttribute('color',new Uint8BufferAttribute(this.color,3,true))
    geometry.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    const finish=new Uint8BufferAttribute(this.finish,1)
    geometry.setAttribute('bridgeKind',finish)
    geometry.setIndex(this.indices)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    for(let i=0;i<this.sections.length;i++){
      const {member,start}=this.sections[i],end=this.sections[i+1]?.start??this.pos.length
      if(member&&end>start)member.runs.push({position,normal,finish,start,end})
    }
    this.pos=[];this.normal=[];this.uv=[];this.indices=[];this.color=[];this.finish=[];this.sections=[]
    const mesh=new Mesh(geometry,material)
    mesh.name=name
    mesh.receiveShadow=true
    mesh.castShadow=true
    return mesh
  }
}
