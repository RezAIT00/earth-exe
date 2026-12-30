import {
  BufferAttribute, Color, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, ShaderMaterial, Texture, TextureLoader
} from 'three'
import type { Coast } from './coast'

// Match the two triangles of each SF ground cell in core/horizon. Sampling
// its analytic surface at trunk positions would leave gaps on hillsides.
function hills(){
  const size=118,step=16400/size
  const height=new Float32Array((size+1)**2)
  for(let j=0;j<=size;j++)for(let i=0;i<=size;i++){
    const x=i*step-8200,z=j*step-8200
    const t=Math.min(1,Math.max(0,(Math.max(-x,z)-1600)/880))
    const west=Math.min(1,Math.max(0,(-x-1200)/1000))
    height[i+j*(size+1)]=t*t*(3-2*t)*west*(34+29*Math.cos(x*.0031+z*.0013)+24*Math.sin(z*.0037)
      +130*Math.exp(-((x+5100)**2+(z-3700)**2)/3900000))
  }
  return (x:number,z:number)=>{
    const u=(x+8200)/step,v=(z+8200)/step,i=Math.floor(u),j=Math.floor(v)
    const a=u-i,b=v-j,p=i+j*(size+1)
    return a+b<=1?height[p]*(1-a-b)+a*height[p+1]+b*height[p+size+1]
      :height[p+size+2]*(a+b-1)+(1-a)*height[p+size+1]+(1-b)*height[p+1]
  }
}

function geometry(data:Coast,low:boolean,sf:boolean){
  const v=data.view
  let count=0
  const start=12+27*data.triangles
  for(let i=start;i<v.byteLength;i+=8)if(!low || v.getUint8(i+7))count++
  const placements=new Float32Array(count*4)
  const variant=new Uint8Array(count)
  const elevation=new Float32Array(count)
  const ground=sf?hills():undefined
  for(let i=start,j=0;i<v.byteLength;i+=8){
    if(low && !v.getUint8(i+7))continue
    const x=v.getInt16(i,true)*.25,z=v.getInt16(i+2,true)*.25
    placements[4*j]=x
    placements[4*j+1]=z
    placements[4*j+2]=v.getUint8(i+4)*.1
    placements[4*j+3]=v.getUint8(i+5)*.1
    elevation[j]=(ground?.(x,z)??0)-.42
    variant[j++]=v.getUint8(i+6)
  }
  const g=new InstancedBufferGeometry()
  // One projection surface for the whole crown and a tapered trunk.
  // Neither geometry changes topology when the camera passes overhead.
  g.setAttribute('position',new BufferAttribute(new Float32Array([
    -1,-1,1, 1,-1,1, 1,1,1, -1,1,1,
    -1,0,0, 1,0,0, 1,1,0, -1,1,0
  ]),3))
  g.setAttribute('aStand',new InstancedBufferAttribute(placements,4))
  g.setAttribute('aVariety',new InstancedBufferAttribute(variant,1))
  g.setAttribute('aGround',new InstancedBufferAttribute(elevation,1))
  g.setIndex([0,1,2,0,2,3,4,5,6,4,6,7])
  g.instanceCount=count
  return g
}

const channels=/* glsl */`
  varying vec4 vPlane;
  varying vec4 vA;
  varying vec4 vB;
  varying vec4 vC;
  varying vec3 vLightA;
  varying vec3 vLightB;
  varying vec3 vLightC;
  varying vec3 vWeight;
  varying vec3 vTone;
`
const vertex=/* glsl */`
  attribute vec4 aStand;
  attribute float aVariety;
  attribute float aGround;
  uniform vec3 uSun;
  ${channels}
  #include <fog_pars_vertex>

  // Inverse hemispherical octahedral map. Each triangle of the direction
  // grid shares its boundary views with both neighbours, including the
  // view looking straight down. There is no yaw seam at the pole.
  void frame(vec2 ij,vec2 tile,vec3 plane,vec3 ray,vec3 sun,out vec4 sampleUV,out vec3 light){
    vec2 p=vec2(ij.x+ij.y-4.,ij.x-ij.y)*.25;
    vec3 eye=normalize(vec3(p.x,1.-abs(p.x)-abs(p.y),p.y));
    vec3 right=dot(p,p)<.001?vec3(1.,0.,0.):normalize(vec3(p.y,0.,-p.x));
    vec3 up=cross(eye,right);
    vec2 uv=vec2(dot(plane,right),dot(plane,up));
    vec2 slope=vec2(dot(ray,right),dot(ray,up));
    sampleUV=vec4(tile+ij+.5+.446*uv,.446*slope)*vec4(.05,.1,.05,.1);
    light=vec3(dot(sun,right),dot(sun,up),dot(sun,eye));
  }
  void main(){
    vec3 root=vec3(aStand.x,aGround,aStand.y);
    float seed=aVariety;
    float h=aStand.w,r=aStand.z;
    float angle=seed*2.39996;
    vec2 c=vec2(cos(angle),sin(angle));
    mat2 rot=mat2(c.x,c.y,-c.y,c.x);
    vec3 center=root+vec3(c.x*r*.077,h*.646,c.y*r*.077);
    vec3 look=normalize(cameraPosition-center);
    vec3 world;
    vec3 radii=vec3(r*1.11,h*(.402+.078*fract(seed*.436)),r*(.93+.19*fract(seed*.376)));
    if(position.z==0.){
      vec3 side=normalize(vec3(look.z,0.,-look.x)+vec3(.00001,0.,0.));
      world=mix(root,center,position.y)+side*position.x*r*(.055-.028*position.y);
      vPlane=vec4(position,-1.);
      vA=vec4(0.);
      vB=vec4(0.);
      vC=vec4(0.);
      vLightA=vec3(dot(side,uSun),uSun.y,dot(look,uSun));
      vLightB=vec3(0.);
      vLightC=vec3(0.);
      vWeight=vec3(1.,0.,0.);
    }else{
      vec3 axis=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
      vec3 right=normalize(axis-look*dot(look,axis));
      vec3 up=cross(look,right);
      float bound=max(radii.x,max(radii.y,radii.z));
      world=center+bound*((right*position.x+up*position.y)*1.04+look*.33);
      vec3 plane=world-center;
      plane.xz=rot*plane.xz;
      vec3 ray=look;
      ray.xz=rot*ray.xz;
      ray=normalize(ray/radii);
      vec3 sun=uSun;
      sun.xz=rot*sun.xz;
      sun=normalize(sun/radii);
      plane/=radii;
      plane-=ray*dot(plane,ray);
      float lod=clamp(log2(length(cameraPosition-center)*.028/r),0.,3.25);
      vPlane=vec4(plane,lod);
      vec2 grid=vec2(ray.x+ray.z,ray.x-ray.z)/(abs(ray.x)+max(ray.y,0.)+abs(ray.z));
      grid=clamp(grid*2.+2.,0.,3.99999);
      vec2 cell=floor(grid),t=fract(grid);
      vec2 mid=t.x>t.y?vec2(1.,0.):vec2(0.,1.);
      vWeight=vec3(1.-max(t.x,t.y),abs(t.x-t.y),min(t.x,t.y));
      vWeight*=vWeight;
      vWeight/=dot(vWeight,vec3(1.));
      vec2 tile=vec2(mod(seed,4.),mod(floor(seed*.25),2.))*5.;
      frame(cell,tile,plane,ray,sun,vA,vLightA);
      frame(cell+mid,tile,plane,ray,sun,vB,vLightB);
      frame(cell+1.,tile,plane,ray,sun,vC,vLightC);
    }
    float species=fract(seed*.27491);
    vTone=mix(vec3(.045,.085,.046),vec3(.126,.187,.077),species);
    vTone=mix(vTone,vec3(.125,.119,.059),step(.978,fract(seed*.33171)));
    // Blend the cooler shade of the Evanston avenues into the outlying
    // mature stands without creating a line at the district boundary.
    float exposure=smoothstep(1110.,1540.,max(abs(root.x),abs(root.z)));
    vTone*=mix(vec3(.62,.76,.77),vec3(1.),exposure);
    vec4 mvPosition=modelViewMatrix*vec4(world,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`

const fragment=/* glsl */`
  uniform sampler2D uCrown;
  uniform vec3 uBeam;
  uniform vec3 uFill;
  uniform float uDay;
  ${channels}
  #include <fog_pars_fragment>
  vec4 readFrame(vec4 proj,vec3 sun,float height,float lod){
    vec4 s=textureLod(uCrown,proj.xy+height*proj.zw,lod);
    vec3 f=s.rgb/max(s.a,.075);
    vec2 n=(f.rg-.5)*2.;
    float l=dot(n,sun.xy)+sqrt(max(.02,1.-dot(n,n)))*sun.z*.66;
    return vec4(max(0.,l),f.b,f.b*f.b,1.)*s.a;
  }
  void main(){
    vec3 linear;
    if(vPlane.w<0.){
      float bark=.5+.32*sin(vPlane.x*20.+vPlane.y*2.8);
      float side=max(0.,dot(vLightA,vec3(vPlane.x,.18,.61)));
      linear=vec3(.113,.076,.043)*(uFill+uBeam*side)*(.44+.47*bark);
    }else{
      float d=dot(vPlane.xyz,vPlane.xyz);
      if(d>1.05)discard;
      // Reproject each sample along its own ray onto a curved crown,
      // retaining leaf gaps and the branch relief when the camera moves.
      float height=.49*sqrt(max(0.,.82-d));
      vec4 hit=vWeight.x*readFrame(vA,vLightA,height,vPlane.w)
              +vWeight.y*readFrame(vB,vLightB,height,vPlane.w)
              +vWeight.z*readFrame(vC,vLightC,height,vPlane.w);
      if(hit.a<.399)discard;
      vec3 f=hit.rgb/hit.a;
      float sky=smoothstep(-.76,.75,vPlane.y);
      float bark=1.-smoothstep(.072,.136,f.y);
      vec3 tone=mix(vTone,vec3(.128,.083,.045),bark);
      float leaf=mix(.14+2.32*f.z,.54,bark);
      float scatter=.04+(.065+.58*f.x)*smoothstep(.23,.808,f.y);
      vec3 light=uFill*mix(.61,1.13,sky)+uBeam*scatter;
      linear=tone*light*leaf;
      linear=mix(linear,vec3(dot(linear,vec3(.23,.70,.07))),.14);
      linear+=vec3(.011,.015,.022)*uDay*smoothstep(.55,3.,vPlane.w);
    }
    linear+=vec3(.003,.005,.009)*(1.-uDay);
    gl_FragColor=vec4(linear,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function woodland(data:Coast,low:boolean,sf:boolean,sky:ShaderMaterial){
  const atlas=typeof document==='undefined'?new Texture():
    new TextureLoader().load((import.meta.env?.BASE_URL??'/')+'outskirts/canopy.webp')
  atlas.flipY=false
  const material=new ShaderMaterial({
    name:'Outer canopy',vertexShader:vertex,fragmentShader:fragment,fog:true,
    uniforms:{...sky.uniforms,uCrown:{value:atlas},fogColor:{value:new Color()},
      fogDensity:{value:.00032},fogNear:{value:1},fogFar:{value:10000}}
  })
  const mesh=new Mesh(geometry(data,low,sf),material)
  mesh.name='Outer tree canopy'
  mesh.frustumCulled=false
  mesh.renderOrder=5
  mesh.matrixAutoUpdate=false
  mesh.raycast=()=>{}
  return {mesh,dispose(){
    mesh.geometry.dispose()
    material.dispose()
    atlas.dispose()
  }}
}
