import * as T from 'three'
import type { Frame, Hit } from '../../core/types'
import { clamp, saturate } from '../../core/math'

export function paint(low:boolean) {
  const atlas=typeof document==='undefined'?new T.Texture():
    new T.TextureLoader().load(new URL('./shoots.webp',import.meta.url).href)
  atlas.name='Private gardens / leaves, flowers and stone'
  atlas.colorSpace=T.SRGBColorSpace
  atlas.anisotropy=low?2:4
  const relief=typeof document==='undefined'?new T.Texture():
    new T.TextureLoader().load(new URL('./relief.webp',import.meta.url).href)
  relief.name='Private gardens / leaf and bark tangent XY, roughness'
  relief.anisotropy=atlas.anisotropy
  const common={map:atlas,alphaTest:.33,side:T.DoubleSide}
  const leaves=new T.MeshLambertMaterial(common)
  const depth=new T.MeshDepthMaterial({...common,depthPacking:T.RGBADepthPacking})
  const feet=new T.MeshBasicMaterial({transparent:true,depthWrite:false,color:0x0f1008,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const wind={value:new T.Vector4()},impact={value:new T.Vector4()},core={value:new T.Vector4()}
  const sun={value:new T.Vector3()},light={value:new T.Vector2()}
  function bend(shader:T.WebGLProgramParametersWithUniforms) {
    Object.assign(shader.uniforms,{wind,impact,core})
    shader.vertexShader='attribute vec4 pigment; varying vec4 garden; uniform vec4 wind,impact,core;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        garden=pigment;
        float h=pigment.w*2.;
        if(h>0.){
          float phase=dot(position.xz,vec2(.45,.38));
          float wave=sin(wind.z*1.4-phase)+.45*sin(wind.z*2.1+phase*.64);
          float flutter=sin(wind.z*5.9+dot(position,vec3(6.8,4.1,7.1)));
          vec2 drift=wind.xy*(.0025+.0027*wave+.0014*flutter);
          if(impact.w>0.){
            vec2 d=position.xz-impact.xy;
            float range=length(d);
            drift+=d/max(.7,range)*impact.w*(1.-smoothstep(0.,impact.z,range));
          }
          if(core.w>0.){
            vec2 d=position.xz-core.xy;
            float r=length(d);
            drift+=(vec2(-d.y,d.x)-d*.63)/max(1.,r)*core.w*(1.-smoothstep(0.,core.z,r));
          }
          vec2 motion=h*h*drift;
          transformed.xz+=motion;
          transformed.y-=min(.45,length(motion)*.33)*max(0.,position.y-.18);
        }
      `)
  }
  depth.onBeforeCompile=bend
  leaves.onBeforeCompile=shader=>{
    bend(shader)
    Object.assign(shader.uniforms,{gardenLight:light,gardenSun:sun,gardenRelief:{value:relief}})
    shader.fragmentShader='varying vec4 garden; uniform vec2 gardenLight; uniform vec3 gardenSun; uniform sampler2D gardenRelief;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        diffuseColor.rgb*=garden.rgb*3.;
        // Keep the darkest greens cool, while preserving saturated petal edges.
        float living=smoothstep(.001,.048,garden.w);
        float luma=dot(diffuseColor.rgb,vec3(.27,.61,.12));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(luma)*vec3(1.,1.,.93),living*.109);
      `)
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        normal*=faceDirection;
        // A view-space tangent frame follows the bent and wind-deformed
        // blade, even on back faces. Only the last row has relief data.
        float wax=0.;
        if(vMapUv.y<.25){
          vec2 uvR=vMapUv*vec2(1.,4.);
          vec3 detail=texture2D(gardenRelief,uvR).rgb;
          vec3 dp1=cross(-dFdy(vViewPosition),normal);
          vec3 dp2=cross(normal,-dFdx(vViewPosition));
          vec2 dx=dFdx(uvR),dy=dFdy(uvR);
          vec3 tangent=dp1*dx.x+dp2*dy.x;
          vec3 bitangent=dp1*dx.y+dp2*dy.y;
          tangent*=inversesqrt(max(1e-19,dot(tangent,tangent)));
          bitangent*=inversesqrt(max(1e-19,dot(bitangent,bitangent)));
          vec2 reliefXY=(detail.xy*2.-1.)*.74;
          normal=normalize(normal*sqrt(max(.12,1.-dot(reliefXY,reliefXY)))+
            tangent*reliefXY.x+bitangent*reliefXY.y);
          if(vMapUv.x<.8333)wax=living*clamp(1.22-detail.z,.15,1.);
        }
      `)
      .replace('#include <opaque_fragment>',`
        float day=gardenLight.x, wet=gardenLight.y;
        vec3 eye=normalize(vViewPosition);
        float rim=pow(max(0.,1.-abs(dot(normal,eye))),3.);
        float green=smoothstep(.0,.19,diffuseColor.g);
        float glint=pow(max(0.,dot(normal,normalize(eye+gardenSun))),18.);
        // Transmitted skylight under the crown, direct highlights only on
        // surfaces that are lit through the actual tree and house shadows.
        vec3 through=diffuseColor.rgb*vec3(.082,.092,.057)*day*(1.-.76*wet);
        outgoingLight+=living*(through*(.51+green)+reflectedLight.indirectDiffuse*(.08+.18*rim));
        outgoingLight+=reflectedLight.directDiffuse*glint*(.16+.18*living+.43*wet);
        // A broad transmitted lobe on backlit fronds. Both this and the
        // narrow waxy highlight are attenuated by the actual shadow map.
        float back=pow(max(0.,dot(-gardenSun,eye)),4.);
        outgoingLight+=reflectedLight.directDiffuse*wax*(vec3(.91,1.,.48)*back*1.26+rim*.29);
        outgoingLight+=vec3(.91,.98,.93)*dot(reflectedLight.directDiffuse,vec3(.24,.63,.13))*wax*glint*1.46;
        outgoingLight*=1.-.17*wet;
        #include <opaque_fragment>
      `)
  }
  feet.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 patchUv;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npatchUv=uv*2.-1.;')
    shader.fragmentShader='varying vec2 patchUv;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      'diffuseColor.a*=1.-smoothstep(.034,1.,dot(patchUv,patchUv));')
  }
  let when=-20,power=0
  return {leaves,depth,feet,
    hit(h:Hit,time:number){
      if(h.radius<=0||h.energy<=0||h.type==='collapse'&&h.y>h.radius+1)return
      const a=Math.min(.64,h.energy*.63)
      if(a<power*Math.exp(-3.8*(time-when)))return
      when=time;power=a
      impact.value.set(h.x,h.z,h.radius,a)
    },
    update(f:Frame,view:T.Matrix4){
      const storm=saturate(f.storm??0),amount=f.reducedMotion?0:1
      const flow=amount*(1+.47*storm)
      wind.value.set(f.wind.x*flow,f.wind.y*flow,f.time,0)
      light.value.set(f.daylight,storm)
      sun.value.copy(f.sun).transformDirection(view)
      const age=Math.max(0,f.time-when)
      impact.value.w=amount*power*Math.exp(-3.8*age)*(.75+.25*Math.cos(age*19))
      core.value.w=0
      for(const d of f.disasters){
        if(d.type!=='tornado'&&d.type!=='singularity')continue
        core.value.set(d.x,d.z,Math.max(1,1.26*d.radius),amount*clamp(d.age,0,1)*d.strength*.62)
        break
      }
      feet.opacity=.56+.19*f.daylight-.08*storm
    },
    reset(){power=0;when=-20;impact.value.w=0;core.value.w=0},
    dispose(){atlas.dispose();relief.dispose();leaves.dispose();depth.dispose();feet.dispose()}
  }
}

