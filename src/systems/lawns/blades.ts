import {
  DynamicDrawUsage,Float32BufferAttribute,InstancedBufferAttribute,InstancedBufferGeometry,
  Mesh,Vector3,type MeshStandardMaterial,type PerspectiveCamera,
} from 'three'
import type {Edges} from './field'
import type {Finish} from './finish'
import {sod} from './parcels'

function hash(x:number,z:number){
  let a=Math.imul(x,7344823)^Math.imul(z,93476321)
  a=Math.imul(a^(a>>>16),0x45d9f3b)
  a=Math.imul(a^(a>>>16),0x45d9f3b)
  return (a^(a>>>16))>>>0
}

const vertex=/* glsl */`
attribute vec4 shoot;
attribute vec3 stemSeed;
varying vec3 stemColor;
varying vec3 lawnWorld;
uniform sampler2D grassSite;
uniform float gardenTime,gardenStorm,gardenRadius;
`
const normals=/* glsl */`
float angle=6.2831853*stemSeed.x;
float ca=cos(angle),sa=sin(angle);
mat2 turn=mat2(ca,sa,-sa,ca);
vec2 leaf=turn*shoot.xz;
// A grass blade transmits most of the light falling on its other side.
vec3 objectNormal=normalize(vec3(ca*.15+leaf.x*.56,1.,sa*.15+leaf.y*.56));
`
const growth=/* glsl */`
vec3 site=textureLod(grassSite,position.xz/(2.*gardenRadius)+.5,0.).rgb;
float moisture=.38+.42*site.r-.19*site.b;
float patchHeight=sin(dot(position.xz,vec2(2.151,-1.17)))*sin(dot(position.xz,vec2(1.338,3.43)));
float tall=smoothstep(.13,.72,patchHeight+.37*stemSeed.y);
float small=sin(dot(position.xz,vec2(10.1,4.4)))*sin(dot(position.xz,vec2(5.7,-14.63)));
float vigour=(.815+.29*stemSeed.y+.235*tall+.095*small)*(.75+.25*stemSeed.z);
float t=max(.0,shoot.y*10.);
float wind=sin(dot(position.xz,vec2(2.3,.349))+gardenTime*2.41);
wind+=.46*cos(dot(position.xz,vec2(1.13,3.71))+gardenTime*3.48);
vec2 bend=vec2(.84,-.36)*wind*t*t*(.006+gardenStorm*.027);
transformed.xz+=leaf+bend+vec2(.008,-.005)*vigour*t;
transformed.y+=shoot.y*vigour*fade-.006*(1.-fade);
lawnWorld=position;
float straw=clamp(.28+.63*stemSeed.y+.24*shoot.w-.44*moisture+.14*patchHeight,.0,1.);
vec3 head=mix(vec3(.183,.265,.079),vec3(.347,.306,.115),straw);
vec3 base=mix(vec3(.059,.104,.021),vec3(.126,.131,.038),straw);
float variation=.809+.168*shoot.w+.191*stemSeed.x+.34*(site.g-.5)+.112*small;
stemColor=mix(base,head,smoothstep(.0,1.07,t))*variation;
stemColor*=1.-.14*gardenStorm;
`
const tuftVertex=/* glsl */`
attribute vec2 tuftUV;
varying vec2 tipUV;
`
const tuftData=/* glsl */`
float shape=floor(fract(stemSeed.x*27.1+shoot.w*3.)*8.);
tipUV=(vec2(mod(shape,4.),floor(shape/4.))+mix(vec2(.024,.022),vec2(.976,.977),tuftUV))*vec2(.25,.5);
transformed.xz-=leaf*.55*(1.-stemSeed.z);
// Let individual blades define the foreground instead of showing the
// edges of the distant clumps directly under the camera.
transformed.y-=.009+max(0.,shoot.y)*(.92-.92*smoothstep(1.98,4.73,length(cameraPosition-position)));
float foot=clamp(tuftUV.y+.395,0.,1.);
stemColor=mix(stemColor,mix(base,head,.37+.40*foot)*variation,.51);
`

// A two-segment blade bends towards its tip. The surrounding short stems have
// fewer triangles. All roots are snapped to a world lattice, jittered, and culled
// by the same patch of lawn the ground material uses to show bare soil.
export class Blades {
  private lastX=Infinity
  private lastZ=Infinity
  private lastLook=new Vector3()
  private look=new Vector3()
  private roots:InstancedBufferAttribute
  private seeds:InstancedBufferAttribute
  private scale:number
  private reach:number
  readonly mesh:Mesh<InstancedBufferGeometry,MeshStandardMaterial>
  constructor(private edges:Edges,materials:Finish,lite:boolean,near:boolean){
    const count=near?(lite?11:16):3
    this.reach=near?(lite?5.76:6.65):13.4
    this.scale=near?(lite?8:11):6
    const capacity=Math.ceil(Math.PI*(this.reach*this.scale+.96)**2)
    const g=new InstancedBufferGeometry()
    const v:number[]=[],ids:number[]=[],uv:number[]=[]
    for(let i=0;i<count;i++){
      const a=i*2.39996323,cs=Math.cos(a),sn=Math.sin(a),b=hash(121,i)
      const spread=near?.061*Math.sqrt((i+.4)/count):.061
      const height=near?.052+.042*(b&255)/255:.119+.019*(b&255)/255
      const width=near?.00153+.00146*((b>>>8)&255)/255:.115
      const lean=(near?.026:.038)*(.24+((b>>>16)&255)/255)
      const rank=(b>>>24)/255
      const stem=(t:number,w:number)=>{
        const r=spread+lean*t*t,q=w*width+.011*t
        v.push(cs*r-sn*q,t*height-.004,sn*r+cs*q,rank)
      }
      const start=v.length/4
      stem(0,-1);stem(0,1)
      if(!near){
        stem(1,-1);stem(1,1)
        uv.push(0,0,1,0,0,1,1,1)
        ids.push(start,start+1,start+2,start+1,start+3,start+2)
      }else if(!lite&&i%4===0){
        stem(.54,-.71);stem(.54,.71);stem(1,0)
        ids.push(start,start+1,start+2,start+1,start+3,start+2,start+2,start+3,start+4)
      }else{
        stem(1,0)
        ids.push(start,start+1,start+2)
      }
    }
    g.setIndex(ids)
    g.setAttribute('shoot',new Float32BufferAttribute(v,4))
    if(!near)g.setAttribute('tuftUV',new Float32BufferAttribute(uv,2))
    this.roots=new InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage)
    this.seeds=new InstancedBufferAttribute(new Uint8Array(capacity*3),3,true).setUsage(DynamicDrawUsage)
    g.setAttribute('position',this.roots)
    g.setAttribute('stemSeed',this.seeds)
    g.instanceCount=0
    const f=near?(lite?'1.-smoothstep(3.2,5.03,length(cameraPosition-position))':
      '1.-smoothstep(3.86,6.08,length(cameraPosition-position))'):
      '(1.-smoothstep(7.,12.47,length(cameraPosition-position)))'
    const mat=materials.bladeMaterial(vertex+(near?'':tuftVertex),normals,
      'float fade='+f+';\n'+growth+(near?'':tuftData),near?'Bent grass':'Fescue',!near)
    this.mesh=new Mesh(g,mat)
    this.mesh.name=mat.name
    this.mesh.frustumCulled=false
    this.mesh.receiveShadow=true
  }
  update(camera:PerspectiveCamera){
    const {x,y,z}=camera.position,g=this.mesh.geometry
    if(y>this.reach+.25){this.mesh.visible=false;this.lastX=Infinity;return}
    const dir=this.look.set(0,0,-1).applyQuaternion(camera.quaternion)
    if((x-this.lastX)**2+(z-this.lastZ)**2<.39 && dir.dot(this.lastLook)>.95)return
    this.lastX=x;this.lastZ=z
    this.lastLook.copy(dir)
    const scale=this.scale,r=this.reach
    const i0=Math.floor((x-r)*scale),j0=Math.floor((z-r)*scale)
    const i1=Math.ceil((x+r)*scale),j1=Math.ceil((z+r)*scale)
    let n=0
    for(let j=j0;j<j1;j++)for(let i=i0;i<i1;i++){
      const seed=hash(i,j)
      const u=(i+.04+.92*(seed&255)/255)/scale,v=(j+.04+.92*((seed>>>8)&255)/255)/scale
      const dx=u-x,dz=v-z,dist2=dx*dx+dz*dz+(sod-y)**2
      if(dist2>r*r||dir.x*dx+dir.z*dz+dir.y*(sod-y)<-1.13)continue
      const depth=this.edges.depth(u,v)
      if(depth<.055||n===this.roots.count)continue
      this.roots.setXYZ(n,u,sod,v)
      this.seeds.array[n*3]=seed>>>16&255
      this.seeds.array[n*3+1]=seed>>>24
      this.seeds.array[n*3+2]=Math.min(255,depth*765)
      n++
    }
    g.instanceCount=n
    this.mesh.visible=n>0
    if(!n)return
    for(const a of [this.seeds,this.roots]){
      a.clearUpdateRanges()
      a.addUpdateRange(0,3*n)
      a.needsUpdate=true
    }
  }
  dispose(){
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
