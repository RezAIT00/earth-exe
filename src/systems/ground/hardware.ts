import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshStandardMaterial } from 'three'
import type { Texture } from 'three'
import type { XZ } from '../../core/types'
import type { Output, Surface } from './sweep'

type Feature = {
  kind:'inlet'|'cover'|'curb'|'coping'
  x:number; z:number; dx:number; dz:number; length:number; y:number
}
type XYZ = [number,number,number]
const cell=40
const capacity=24576
const iron=0x100f0e, steel=0x262523, rust=0x241811
const tau=Math.PI*2
const dot = (x:number,z:number,dx:number,dz:number) => x*dx+z*dz
const side = (a:XZ,b:XZ,x:number,z:number) => (b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0])

/** Keep only the placement records city-wide. All visible shapes share one dynamic buffer
 * in world coordinates, so the impact system can cut through every piece of hardware.
 */
export class Hardware implements Output {
  private bins=new Map<number,Feature[]>()
  private nearby:{feature:Feature; distance:number}[]=[]
  private positions=new Float32Array(capacity*3)
  private normals=new Int8Array(capacity*3)
  private tint=new Uint8Array(capacity*3)
  private inset=new Int8Array(capacity*2)
  private indices=new Uint16Array(capacity*1.5)
  private count=0
  private lastX=Infinity
  private lastZ=Infinity
  private shape!:Feature
  readonly mesh:Mesh<BufferGeometry,MeshStandardMaterial>

  constructor(grain:{value:Texture},storm:{value:number},private radius=Infinity) {
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new BufferAttribute(this.positions,3).setUsage(DynamicDrawUsage))
    geometry.setAttribute('normal',new BufferAttribute(this.normals,3,true).setUsage(DynamicDrawUsage))
    geometry.setAttribute('color',new BufferAttribute(this.tint,3,true).setUsage(DynamicDrawUsage))
    geometry.setAttribute('capInset',new BufferAttribute(this.inset,2,true).setUsage(DynamicDrawUsage))
    for(let i=0,j=0;i<capacity;i+=4) {
      this.indices[j++]=i;this.indices[j++]=i+1;this.indices[j++]=i+2
      this.indices[j++]=i;this.indices[j++]=i+2;this.indices[j++]=i+3
    }
    geometry.setIndex(new BufferAttribute(this.indices,1))
    geometry.setDrawRange(0,0)
    const mat=new MeshStandardMaterial({side:DoubleSide,vertexColors:true,roughness:.76})
    mat.name='Ground / ironwork and curb caps'
    mat.onBeforeCompile=shader=>{
      shader.uniforms.gChip=grain
      shader.uniforms.gRain=storm
      shader.vertexShader='attribute vec2 capInset;varying vec3 gHardware;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        gHardware=position;
        float recess=smoothstep(17.,26.,distance(cameraPosition,position));
        transformed.y-=.054*recess;
        transformed.xz+=.13*recess*capInset;
      `)
      shader.fragmentShader='varying vec3 gHardware;uniform sampler2D gChip;uniform float gRain;\n'+shader.fragmentShader
        .replace('#include <metalnessmap_fragment>',`
          #include <metalnessmap_fragment>
          vec2 coord=gHardware.xz+vec2(.36,.88)*gHardware.y;
          vec3 grit=texture2D(gChip,coord*.57).rgb;
          float dust=texture2D(gChip,coord*.173).r;
          float metallic=1.-step(.16,diffuseColor.g);
          diffuseColor.rgb*=clamp(.98+(grit.r-.5)*1.37+(dust-.5)*1.09,.21,1.62);
          roughnessFactor=clamp(.789-.35*metallic+.29*(dust-.5)-gRain*.24,.21,.93);
          metalnessFactor=.55*metallic;
        `)
        .replace('#include <normal_fragment_maps>',`
          normal=normalize(normal+(viewMatrix*vec4(grit.g-.5,0.,grit.b-.5,0.)).xyz*.39);
        `)
    }
    this.mesh=new Mesh(geometry,mat)
    this.mesh.name=mat.name
    this.mesh.receiveShadow=true
    this.mesh.frustumCulled=false
  }

  private add(f:Feature) {
    if (!f.length && Math.max(Math.abs(f.x),Math.abs(f.z))+.52>this.radius) return
    const key=Math.floor((f.x+.5*f.length*f.dx)/cell)*65536+Math.floor((f.z+.5*f.length*f.dz)/cell)
    let items=this.bins.get(key)
    if(!items) this.bins.set(key,items=[])
    // A placement on the exact boundary of two sweep cells belongs to both.
    if (!f.length && items.some(v=>v.kind===f.kind && Math.abs(v.x-f.x)+Math.abs(v.z-f.z)<.025)) return
    items.push(f)
  }

  top(face:Surface, wet:boolean, a:XZ,b:XZ,c:XZ,d:XZ) {
    const r=face.run
    if (!r || wet || r.end<=r.start || r.half<1.75) return
    const {dx,dz}=r
    const origin=dot(r.x,r.z,dx,dz)-r.s
    const sa=dot(a[0],a[1],dx,dz)-origin, sb=dot(b[0],b[1],dx,dz)-origin
    const sc=dot(c[0],c[1],dx,dz)-origin, sd=dot(d[0],d[1],dx,dz)-origin
    const lo=Math.min(sa,sb,sc,sd),hi=Math.max(sa,sb,sc,sd)
    // Match the shader's road stations, but place the relief only in the winning
    // asphalt face. No ironwork in medians, water cuts or on top of cross streets.
    const place=(pitch:number,offset:number,t:number,inlet:boolean) => {
      for(let s=offset+pitch*Math.ceil((lo-offset)/pitch);s<=hi;s+=pitch) {
        if(inlet && Math.min(s-r.start,r.end-s)<1.7) continue
        const x=r.x+dx*(s-r.s)-dz*t, z=r.z+dz*(s-r.s)+dx*t
        if(side(a,b,x,z)>1e-7 || side(b,c,x,z)>1e-7 || side(c,d,x,z)>1e-7 || side(d,a,x,z)>1e-7) continue
        this.add({kind:inlet?'inlet':'cover',x,z,dx,dz,length:0,y:.025})
      }
    }
    place(53.7,9.49,-Math.min(1.08,r.half*.39),false)
    place(31.9,10.15,r.half-.302,true)
    place(31.9,-5.25,-r.half+.302,true)
  }

  edge(a:XZ,b:XZ,m:Surface|null,p:Surface|null,wm:boolean,wp:boolean) {
    let sea=false
    if(wm!==wp){
      if ((wm && m) || (wp && p)) return
      sea=true
    } else if (wm || !m || !p || (m.kind!=='asphalt' && p.kind!=='asphalt') || Math.max(m.y,p.y)!==.16) return
    if ((p?.y??-3)>(m?.y??-3)) [a,b]=[b,a]
    const u=b[0]-a[0],v=b[1]-a[1],length=Math.hypot(u,v)
    if(length<.48)return
    const dx=u/length,dz=v/length,y=Math.max(m?.y??-3,p?.y??-3)
    for(let i=0;i<length;i+=16) {
      this.add({kind:sea?'coping':'curb',x:a[0]+i*dx,z:a[1]+i*dz,length:Math.min(16,length-i),dx,dz,y})
    }
  }

  // Local coordinates are longitudinal, vertical and transverse in metres.
  private quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,color:number) {
    if(this.count+4>capacity)return
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2]
    const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2]
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
    const f=this.shape,k=127/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1)
    const rx=Math.round((nx*f.dx-nz*f.dz)*k), ry=Math.round(ny*k), rz=Math.round((nx*f.dz+nz*f.dx)*k)
    for (let i=0;i<4;i++) {
      const q=i===0?a:i===1?b:i===2?c:d,k=this.count*2,j=this.count++*3
      const shift=f.kind==='coping'?127:f.kind==='curb'?16:0
      this.inset[k]=Math.round(shift*f.dz)
      this.inset[k+1]=-Math.round(shift*f.dx)
      this.positions[j]=Math.min(this.radius,Math.max(-this.radius,f.x+q[0]*f.dx-q[2]*f.dz))
      this.positions[j+1]=f.y+q[1]
      this.positions[j+2]=Math.min(this.radius,Math.max(-this.radius,f.z+q[0]*f.dz+q[2]*f.dx))
      this.normals[j]=rx;this.normals[j+1]=ry;this.normals[j+2]=rz
      this.tint[j]=color>>16;this.tint[j+1]=color>>8&255;this.tint[j+2]=color&255
    }
  }

  private rail(x:number,z:number,halfX:number,halfZ:number,height:number,colour:number) {
    const x0=x-halfX,x1=x+halfX,z0=z-halfZ,z1=z+halfZ
    const bevel=.0035
    const a:XYZ=[x0+bevel,height,z0+bevel],b:XYZ=[x0+bevel,height,z1-bevel]
    const c:XYZ=[x1-bevel,height,z1-bevel],d:XYZ=[x1-bevel,height,z0+bevel]
    this.quad(a,b,c,d,colour)
    this.quad([x0,0,z0],[x0,0,z1],b,a,iron)
    this.quad([x1,0,z1],[x1,0,z0],d,c,iron)
    this.quad([x0,0,z1],[x1,0,z1],c,b,iron)
    this.quad([x1,0,z0],[x0,0,z0],a,d,iron)
  }

  private bolt(x:number,z:number,h:number,r:number) {
    const point=(i:number,top:boolean):XYZ=>{
      const angle=i*tau/6+.23, radius=r*(top?.74:1)
      return [x+Math.cos(angle)*radius,h+(top?.005:-.002),z+Math.sin(angle)*radius]
    }
    for(let i=0;i<6;i++)this.quad(point(i,false),point(i,true),point(i+1,true),point(i+1,false),iron)
    this.quad(point(0,true),point(5,true),point(4,true),point(3,true),0x4b4335)
    this.quad(point(3,true),point(2,true),point(1,true),point(0,true),0x4b4335)
  }

  private inlet() {
    for(const side of [-1,1]) {
      this.rail(0,side*.218,.451,.021,.018,steel)
      this.rail(side*.43,0,.021,.198,.018,rust)
      for(const end of [-1,1]) this.bolt(side*.43,end*.16,.018,.014)
    }
    this.rail(0,0,.409,.018,.0165,steel)
    for(let i=-5.5;i<=5.5;i++) this.rail(i*.074,0,.015,.197,.014,iron)
  }

  private cover() {
    const profile=[[.39,.0001],[.375,.013],[.348,.016],[.338,.006],[.33,.003],[.315,.013],[.306,.002]]
    const colours=[rust,steel,iron,0x080707,steel,iron]
    const ring=(j:number,i:number):XYZ=>[Math.cos(j*tau/40)*profile[i][0],profile[i][1],Math.sin(j*tau/40)*profile[i][0]]
    for(let j=0;j<40;j++) for (let i=0;i<6;i++)
      this.quad(ring(j,i),ring(j+1,i),ring(j+1,i+1),ring(j,i+1),colours[i])
    for(let i=-6;i<=6;i++) {
      const x=i*.042,half=Math.sqrt(.285**2-x*x)
      this.rail(x,0,.0053,half,.006,iron)
      this.rail(0,x,half,.0053,.0047,iron)
    }
    for(let i=0;i<6;i++){
      const phi=(i+.25)*tau/6
      this.bolt(.361*Math.cos(phi),.361*Math.sin(phi),.014,.013)
    }
  }

  private lip(shore:boolean) {
    const f=this.shape,pitch=shore?1.71:1.02
    const station=dot(f.x,f.z,f.dx,f.dz)
    const inset=shore?-.135:-.175,front=shore?.112:.012
    const h=shore?-.213:-.078
    for(let s=Math.floor(station/pitch)*pitch;s<station+f.length;s+=pitch){
      const x0=Math.max(0,s-station)+.004
      const x1=Math.min(f.length,s+pitch-station)-.004
      if(x1-x0<.04)continue
      const tone=Math.sin(s*99.17), settled=Math.cos(s*43.97)
      const tint=Math.floor((1+tone)*5)*0x010101
      const bevel=(shore?.032:.012)*(1.+.21*tone)
      const left=(shore?.039:.0125)+.0037*settled,right=left+.0029*tone
      const a:XYZ=[x0,left,inset],b:XYZ=[x0,left,front-bevel],c:XYZ=[x1,right,front-bevel],d:XYZ=[x1,right,inset]
      const l:XYZ=[x0,left-bevel,front],r:XYZ=[x1,right-bevel,front]
      this.quad(a,b,c,d,0x46443e+tint)
      this.quad(b,l,r,c,0x5b5951+tint)
      this.quad(l,[x0,h,front],[x1,h,front],r,0x383631+tint)
      this.quad([x0,-.007,inset],a,d,[x1,-.007,inset],0x393831)
      this.quad([x0,h,inset],[x0,h,front],b,a,0x292824)
      this.quad([x1,h,front],[x1,h,inset],d,c,0x292824)
      if(shore) this.quad([x0,h,front],[x0,h,0],[x1,h,0],[x1,h,front],0x292824)
    }
  }

  update(x:number,y:number,z:number) {
    if (y>30) {this.mesh.visible=false;this.lastX=Infinity;return}
    this.mesh.visible=true
    if((x-this.lastX)**2+(z-this.lastZ)**2<16)return
    this.lastX=x;this.lastZ=z;this.count=0
    const nearby=this.nearby
    nearby.length=0
    for(let i=Math.floor((x-40)/cell);i<=Math.floor((x+40)/cell);i++)
      for(let j=Math.floor((z-40)/cell);j<=Math.floor((z+40)/cell);j++){
        const list=this.bins.get(i*65536+j)
        if(!list)continue
        for(const f of list){
          const t=Math.min(f.length,Math.max(0,(x-f.x)*f.dx+(z-f.z)*f.dz))
          const distance=(x-f.x-f.dx*t)**2+(z-f.z-f.dz*t)**2
          if(distance<=30**2) nearby.push({feature:f,distance})
        }
      }
    // At a dense intersection, reserve the buffer for the closest complete objects.
    // Distant hardware already has a matching fallback painted into the road.
    nearby.sort((a,b)=>a.distance-b.distance)
    for(const {feature:f} of nearby){
      const start=this.count
      this.shape=f
      if(f.kind==='inlet')this.inlet()
      else if(f.kind==='cover')this.cover()
      else this.lip(f.kind==='coping')
      if(this.count===capacity){this.count=start;break}
    }
    const g=this.mesh.geometry
    g.setDrawRange(0,this.count*1.5)
    for(const name of ['position','normal','color','capInset']){
      const a=g.getAttribute(name) as BufferAttribute
      a.clearUpdateRanges()
      a.addUpdateRange(0,this.count*a.itemSize)
      a.needsUpdate=true
    }
  }

  dispose(){
    this.bins.clear()
    this.nearby.length=0
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
