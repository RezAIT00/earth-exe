import {BufferAttribute,BufferGeometry,Color,Float16BufferAttribute,Vector3} from 'three'
import {Finish as F,type Home,type Builder,type Level,type Point} from './contract'
import type {XZ} from '../../core/types'

const axis=new Vector3(),v=new Vector3(),u=new Vector3(),n=new Vector3(),T=2*Math.PI
const colors=new Map<number,Point>()
const lookup=new Color()
function srgb(tint:number):Point {
  let c=colors.get(tint)
  if(c)return c
  lookup.setHex(tint)
  c=[Math.round(255*lookup.r),Math.round(255*lookup.g),Math.round(255*lookup.b)]
  if(colors.size<4000)colors.set(tint,c)
  return c
}
const signed=(x:number)=>Math.round(x*127)
export class DetailKit implements Builder {
  level:Level=0
  count=0
  used=0
  private capacity=32768
  private pos=new Float32Array(this.capacity*3)
  private col=new Uint8Array(this.capacity*3)
  private nor=new Int8Array(this.capacity*3)
  private uv=new Float32Array(this.capacity*2)
  private finish=new Uint8Array(this.capacity)
  private seed=new Uint16Array(this.capacity)
  private section=new Uint16Array(this.capacity)
  private faces=new Uint32Array(this.capacity*3)
  private x=0
  private z=0
  private cs=1
  private sn=0
  private lotSeed=0
  private floor=0
  private split=100
  private upstairs=0
  private second=100
  private base=0
  private cap=0
  start(h:Home) {
    this.x=h.x;this.z=h.z;this.cs=Math.cos(h.yaw);this.sn=Math.sin(h.yaw)
    this.lotSeed=h.seed&65535
    this.base=h.b.sections[0].id
    this.cap=h.b.sections.at(-1)!.id
    this.split=h.b.sections[0].y1
    this.upstairs=h.b.sections[1]?.id??this.cap
    this.second=h.b.sections[1]?.y1??this.split
  }
  private grow() {
    this.capacity*=2
    function double<T extends Float32Array|Uint8Array|Int8Array|Uint16Array|Uint32Array>(data:T):T {
      const ctor=data.constructor as {new(size:number):T}
      const next=new ctor(data.length*2)
      next.set(data);return next
    }
    this.pos=double(this.pos);this.col=double(this.col);this.nor=double(this.nor)
    this.uv=double(this.uv);this.finish=double(this.finish);this.seed=double(this.seed)
    this.section=double(this.section);this.faces=double(this.faces)
  }
  private vertex(a:Point,nx:number,ny:number,nz:number,mat:number,c:Point,r:number,s:number){
    const i=this.count++,k=i*3
    this.pos[k]=a[0]*this.cs+a[2]*this.sn+this.x
    this.pos[k+1]=a[1]
    this.pos[k+2]=a[2]*this.cs-a[0]*this.sn+this.z
    this.nor[k]=signed(nx*this.cs+nz*this.sn)
    this.nor[k+1]=signed(ny)
    this.nor[k+2]=signed(nz*this.cs-nx*this.sn)
    this.col[k]=c[0];this.col[k+1]=c[1];this.col[k+2]=c[2]
    this.uv[i*2]=r;this.uv[i*2+1]=s
    this.finish[i]=mat;this.seed[i]=this.lotSeed;this.section[i]=this.floor
  }
  private face(a:Point,b:Point,c:Point,d:Point|undefined,mat:F,tint:number,uv?:XZ[]) {
    const bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2]
    const cx=c[0]-a[0],cy=c[1]-a[1],cz=c[2]-a[2]
    let nx=by*cz-bz*cy,ny=bz*cx-bx*cz,nz=bx*cy-by*cx
    const len=Math.sqrt(nx*nx+ny*ny+nz*nz)
    if(len<1e-10)return
    nx/=len;ny/=len;nz/=len
    const i=this.count,k=this.used
    if(i+4>=this.capacity)this.grow()
    const color=srgb(tint)
    const cy0=(a[1]+b[1]+c[1]+(d?.[1]??0))/(d?4:3)
    this.floor=cy0>=this.second?this.cap:cy0>=this.split?this.upstairs:this.base
    const face=mat===F.Glass||mat===F.Frosted||mat===F.Shutter||mat===F.Vent
    const top=Math.abs(ny)>.79||mat===F.Roof
    const side=Math.abs(nx)>Math.abs(nz)
    for(let j=0;j<(d?4:3);j++){
      const p=j===0?a:j===1?b:j===2?c:d!
      const r=uv?uv[j][0]:face?Number(j===1||j===2):top?p[0]:side?p[2]:p[0]
      const s=uv?uv[j][1]:face?Number(j>1):top?p[2]:p[1]
      this.vertex(p,nx,ny,nz,mat,color,r,s)
    }
    this.faces[k]=i;this.faces[k+1]=i+1;this.faces[k+2]=i+2;this.used+=3
    if(d){this.faces[k+3]=i;this.faces[k+4]=i+2;this.faces[k+5]=i+3;this.used+=3}
  }
  quad(a:Point,b:Point,c:Point,d:Point,mat:F,color:number,uv?:[XZ,XZ,XZ,XZ]){this.face(a,b,c,d,mat,color,uv)}
  tri(a:Point,b:Point,c:Point,mat:F,color:number,uv?:[XZ,XZ,XZ]){this.face(a,b,c,undefined,mat,color,uv)}
  box(x:number,y:number,z:number,w:number,h:number,d:number,mat:F,color:number,yaw=0){
    const cs=Math.cos(yaw),sn=Math.sin(yaw)
    const pt=(i:number,j:number,k:number):Point=>[x+(i*w*cs+k*d*sn)*.5,y+j*h*.5,z+(k*d*cs-i*w*sn)*.5]
    const a=pt(-1,-1,-1),b=pt(1,-1,-1),c=pt(1,-1,1),e=pt(-1,-1,1)
    const p=pt(-1,1,-1),q=pt(1,1,-1),r=pt(1,1,1),s=pt(-1,1,1)
    this.quad(e,c,r,s,mat,color);this.quad(b,a,p,q,mat,color)
    this.quad(c,b,q,r,mat,color);this.quad(a,e,s,p,mat,color)
    this.quad(s,r,q,p,mat,color);this.quad(a,b,c,e,mat,color)
  }
  tube(a:Point,b:Point,radius:number,mat:F,color:number,segments=6,capped=false,topRadius=radius){
    axis.set(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const len=axis.length()
    if(len<.00001 || !(radius>0))return
    axis.multiplyScalar(1/len)
    if(Math.abs(axis.y)>.96)u.set(1,0,0);else u.set(0,1,0)
    u.cross(axis).normalize();v.crossVectors(axis,u)
    const c=srgb(color),m=this.count
    if(m+segments*(capped?8:2)+4>=this.capacity)this.grow()
    const mid=(a[1]+b[1])*.5
    this.floor=mid>=this.second?this.cap:mid>=this.split?this.upstairs:this.base
    const ring1:Point[]=[],ring2:Point[]=[]
    for(let i=0;i<segments;i++){
      n.copy(u).multiplyScalar(Math.cos(T*i/segments)).addScaledVector(v,Math.sin(T*i/segments))
      const p:Point=[a[0]+n.x*radius,a[1]+n.y*radius,a[2]+n.z*radius]
      const q:Point=[b[0]+n.x*topRadius,b[1]+n.y*topRadius,b[2]+n.z*topRadius]
      if(capped){ring1.push(p);ring2.push(q)}
      this.vertex(p,n.x,n.y,n.z,mat,c,i/segments,0)
      this.vertex(q,n.x,n.y,n.z,mat,c,i/segments,len)
      const j=m+2*i,k=m+2*((i+1)%segments)
      this.faces[this.used++]=j;this.faces[this.used++]=k;this.faces[this.used++]=j+1
      this.faces[this.used++]=j+1;this.faces[this.used++]=k;this.faces[this.used++]=k+1
    }
    if(capped)for(let i=1;i<segments-1;i++){
      this.tri(ring1[0],ring1[i+1],ring1[i],mat,color)
      this.tri(ring2[0],ring2[i],ring2[i+1],mat,color)
    }
  }
  build(){
    const g=new BufferGeometry(),k=this.count
    g.setAttribute('position',new BufferAttribute(this.pos.slice(0,3*k),3))
    g.setAttribute('normal',new BufferAttribute(this.nor.slice(0,3*k),3,true))
    g.setAttribute('color',new BufferAttribute(this.col.slice(0,3*k),3,true))
    g.setAttribute('uv',new Float16BufferAttribute(this.uv.subarray(0,2*k),2))
    g.setAttribute('finish',new BufferAttribute(this.finish.slice(0,k),1))
    g.setAttribute('seed',new BufferAttribute(this.seed.slice(0,k),1,true))
    g.setAttribute('partIndex',new BufferAttribute(this.section.slice(0,k),1))
    g.setIndex(new BufferAttribute(k<65536?new Uint16Array(this.faces.subarray(0,this.used)):this.faces.slice(0,this.used),1))
    g.computeBoundingSphere()
    this.count=this.used=0
    return g
  }
}
