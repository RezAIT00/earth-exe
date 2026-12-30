import { CustomBlending, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, OneMinusSrcAlphaFactor, ShaderMaterial, Sphere, SrcAlphaFactor, UniformsLib, UniformsUtils,
  Vector3, ZeroFactor, type Texture } from 'three'
import type { Frame } from '../../../core/types'

// The dark feet under resting slabs and the two dust sources (lip and
// impact) share an octagonal fan. Contact patches follow the talus slope.
export function dust(atlas:Texture,capacity:number){
  const g=new InstancedBufferGeometry()
  const pos=[0,0,.31],idx:number[]=[]
  for(let i=0;i<8;i++){
    const a=(i+.5)*Math.PI/4
    pos.push(1.0824*Math.cos(a),1.0824*Math.sin(a),0)
    idx.push(0,i+1,(i+1)%8+1)
  }
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setIndex(idx)
  const center=new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  const shape=new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  g.setAttribute('originSize',center)
  g.setAttribute('parcel',shape)
  g.instanceCount=0
  g.boundingSphere=new Sphere(new Vector3(),200)
  const sun={value:new Vector3()},day={value:1}
  const material=new ShaderMaterial({
    name:'Sinkhole | dust and contact',transparent:true,depthWrite:false,fog:true,
    blending:CustomBlending,blendSrc:SrcAlphaFactor,blendDst:OneMinusSrcAlphaFactor,
    blendSrcAlpha:ZeroFactor,blendDstAlpha:OneMinusSrcAlphaFactor,
    uniforms:{...UniformsUtils.clone(UniformsLib.fog),sun,day,atlas:{value:atlas}},
    vertexShader:/* glsl */`
      #include <fog_pars_vertex>
      uniform vec3 sun;
      attribute vec4 originSize;
      attribute vec4 parcel;
      varying vec2 patchUV;
      varying vec4 info;
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(originSize.xyz,1.);
        float c=cos(parcel.y),s=sin(parcel.y);
        vec2 p=mat2(c,s,-s,c)*(position.xy*vec2(originSize.w,parcel.x));
        if(parcel.w<0.){
          mvPosition+=modelViewMatrix*vec4(p.x,(-parcel.w-1.)*dot(p,vec2(c,s)),-p.y,0.);
        }else{
          mvPosition.xyz+=vec3(p,position.z*parcel.x);
        }
        vec3 key=mat3(viewMatrix)*sun;
        info=vec4(parcel.zw,.52+.46*dot(p,key.xy)/originSize.w+.22*key.z,
          mix(.33,1.,smoothstep(-27.,1.,originSize.y)));
        patchUV=position.xy;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:/* glsl */`
      #include <fog_pars_fragment>
      uniform sampler2D atlas;
      uniform float day;
      varying vec2 patchUV;
      varying vec4 info;
      void main(){
        float r2=dot(patchUV,patchUV);
        if(r2>1.)discard;
        if(info.y<0.){
          gl_FragColor=vec4(.002,.0015,.001,info.x*(1.-smoothstep(.12,1.,r2)));
        }else{
          float tile=floor(info.y);
          vec2 p=patchUV+.058*sin(vec2(7.,9.)*patchUV.yx+info.y*.21);
          vec2 uv=(clamp(.5+p*.5,.018,.982)+vec2(mod(tile,8.),floor(tile/8.)))/vec2(8.,6.);
          vec2 f=texture2D(atlas,uv,-.44).rg;
          vec2 nextTile=texture2D(atlas,uv+vec2(.125,0.),-.44).rg;
          f=mix(f,nextTile,fract(info.y));
          float density=smoothstep(.03,.91,f.r)*(1.-smoothstep(.55,1.,r2));
          vec3 hue=mix(vec3(.011,.012,.015),vec3(.39,.266,.168),day);
          gl_FragColor=vec4(hue*(.34+1.45*f.g*info.z)*info.w,info.x*density);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const mesh=new Mesh(g,material)
  mesh.name=material.name
  mesh.renderOrder=11
  mesh.raycast=()=>{}
  let count=0
  return {mesh,
    put(x:number,y:number,z:number,w:number,h:number,angle:number,alpha:number,tile:number){
      if(count===capacity||alpha<.002)return
      center.setXYZW(count,x,y,z,w)
      shape.setXYZW(count++,h,angle,alpha,tile)
    },
    finish(){
      mesh.visible=count>0
      g.instanceCount=count
      for(const attr of [center,shape]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,4*count)
        attr.needsUpdate=true
      }
      count=0
    },
    light(frame:Frame){
      sun.value.copy(frame.sun)
      day.value=frame.daylight*(1-.63*(frame.storm??0))
    },
    dispose(){g.dispose();material.dispose()},
  }
}
