import * as T from 'three'
import { STRIDE, type Model } from './form'
import type { Plant } from './layout'
import type { Context } from '../../core/types'
import type { Disturbance } from '../botany/weather'
import { surface } from './mulch'

const base=new T.Color(0xc0c0c0).r
// One compact, indexed stream per distance band. Reuse the backing arrays
// across teleports. This also keeps a single draw per band on phones without
// WEBGL_multi_draw. Colour and stiffness fit in a single RGBA8 attribute.
export class Stream {
  readonly mesh:T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>
  private readonly buffer:T.BufferAttribute[]=[]
  private readonly pos:Float32Array
  private readonly normal:Int8Array
  private readonly uv:Uint16Array
  private readonly pigment:Uint8ClampedArray
  private readonly index:Uint16Array|Uint32Array
  private readonly leaf=new T.Color()
  private readonly bloom=new T.Color()
  private vertices=0
  private count=0
  private soilIndices=0
  constructor(name:string,capacity:number,material:T.MeshLambertMaterial,shadow?:T.MeshDepthMaterial) {
    const g=new T.BufferGeometry()
    this.mesh=new T.Mesh(g,material)
    this.mesh.name='gardens/'+name
    this.mesh.frustumCulled=false
    this.mesh.receiveShadow=true
    this.mesh.castShadow=!!shadow
    this.mesh.customDepthMaterial=shadow
    this.mesh.raycast=()=>{}
    this.mesh.visible=false
    this.pos=new Float32Array(capacity*3)
    this.normal=new Int8Array(capacity*3)
    this.uv=new Uint16Array(capacity*2)
    this.pigment=new Uint8ClampedArray(capacity*4)
    this.index=capacity<65535?new Uint16Array(capacity*3):new Uint32Array(capacity*3)
    const attr=(a:T.TypedArray,n:number,normalize=true)=>{
      const b=new T.BufferAttribute(a,n,normalize).setUsage(T.DynamicDrawUsage)
      this.buffer.push(b)
      return b
    }
    g.setAttribute('position',attr(this.pos,3,false))
    g.setAttribute('normal',attr(this.normal,3))
    g.setAttribute('uv',attr(this.uv,2))
    g.setAttribute('pigment',attr(this.pigment,4))
    g.setIndex(attr(this.index,1,false))
    g.setDrawRange(0,0)
  }
  clear(){this.count=this.vertices=this.soilIndices=0}
  ground(m:Model,ctx:Context,damage:Disturbance){
    const v=m.verts,n=v.length/STRIDE,base=this.vertices
    // Keep the same visible parcels before and after a blast. A crater
    // shouldn't cause a distant bed to appear by freeing index capacity.
    if(base+n>this.pos.length/3||this.soilIndices+m.ids.length>this.index.length)return
    this.soilIndices+=m.ids.length
    const {pos,normal,uv,pigment}=this
    for(let i=0,j=base;i<v.length;i+=STRIDE,j++){
      const x=v[i],z=v[i+2],shade=surface(ctx,damage,x,z)
      pos[j*3]=x;pos[j*3+1]=v[i+1];pos[j*3+2]=z
      normal[j*3]=v[i+3]*127;normal[j*3+1]=v[i+4]*127;normal[j*3+2]=v[i+5]*127
      uv[j*2]=v[i+6]*65535;uv[j*2+1]=v[i+7]*65535
      const tone=shade*v[i+8]*85
      pigment[j*4]=tone; pigment[j*4+1]=tone; pigment[j*4+2]=tone
    }
    for(let i=0;i<m.ids.length;i+=3){
      const a=base+m.ids[i],b=base+m.ids[i+1],c=base+m.ids[i+2]
      if(!pigment[a*4]||!pigment[b*4]||!pigment[c*4])continue
      this.index[this.count++]=a; this.index[this.count++]=b; this.index[this.count++]=c
    }
    this.vertices+=n
  }
  append(s:Plant,m:Model,flat:number,soot:number){
    const nv=m.verts.length/STRIDE
    if(this.vertices+nv>this.pos.length/3||this.count+m.ids.length>this.index.length)return false
    const v=m.verts,baseIndex=this.vertices
    const depth=s.depth,w=s.radius,h=s.height*flat
    const c=Math.cos(s.yaw),q=Math.sin(s.yaw)
    const tone=85*(.88+.24*(s.seed%971)/971)*(1-.87*soot)
    const leaf=this.leaf.setHex(s.shade).multiplyScalar(tone/base)
    const bloom=this.bloom.setHex(s.bloom).multiplyScalar(tone)
    const {pos,normal,uv,pigment}=this
    for(let i=0,j=baseIndex;i<v.length;i+=STRIDE,j++){
      const x=v[i]*w,z=v[i+2]*depth
      pos[j*3]=s.x+c*x+q*z
      pos[j*3+1]=s.y+v[i+1]*h
      pos[j*3+2]=s.z+c*z-q*x
      const nx=v[i+3]/w,ny=v[i+4]/h,nz=v[i+5]/depth
      const length=127/Math.sqrt(nx*nx+ny*ny+nz*nz||1)
      normal[j*3]=(c*nx+q*nz)*length
      normal[j*3+1]=ny*length
      normal[j*3+2]=(c*nz-q*nx)*length
      uv[j*2]=v[i+6]*65535
      uv[j*2+1]=v[i+7]*65535
      const color=v[i+12]?bloom:leaf
      pigment[j*4]=v[i+8]*color.r
      pigment[j*4+1]=v[i+9]*color.g
      pigment[j*4+2]=v[i+10]*color.b
      pigment[j*4+3]=v[i+11]*127*flat
    }
    for(let i=0;i<m.ids.length;i++)this.index[this.count+i]=baseIndex+m.ids[i]
    this.vertices+=nv;this.count+=m.ids.length
    return true
  }
  flush(){
    const g=this.mesh.geometry
    g.setDrawRange(0,this.count)
    this.mesh.visible=this.count>0
    if(!this.count)return
    for(const b of this.buffer){
      b.clearUpdateRanges()
      b.addUpdateRange(0,b===g.index?this.count:this.vertices*b.itemSize)
      b.needsUpdate=true
    }
  }
}

