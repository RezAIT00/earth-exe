import { DoubleSide, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader,
  Vector2, Vector3, Vector4 } from 'three'
import type { Frame } from '../../../core/types'

export function scans(low:boolean){
  function load(path:string,color:boolean){
    const t=typeof document==='undefined' ? new Texture() :
      new TextureLoader().load(import.meta.env.BASE_URL+path)
    if(color)t.colorSpace=SRGBColorSpace
    t.wrapS=t.wrapT=RepeatWrapping
    t.anisotropy=low?1:4
    return t
  }
  const rock=load('materials/rubble-diff.webp',true)
  const relief=low?null:load('materials/rubble-nor.webp',false)
  const street=load('materials/worn_asphalt-diff.webp',true)
  const clouds=load('fire/billows.png',false)
  return {rock,relief,street,clouds,dispose(){
    rock.dispose();relief?.dispose();street.dispose();clouds.dispose()
  }}
}

// Use Three's lit surface and shadow receivers. Evaluate the sun's path
// back through the mouth as well, since the terrain is cut in the color
// pass and the underground walls do not cast into the city's shadow map.
export function stone(maps:ReturnType<typeof scans>,frame:Frame){
  const state=new Vector4()
  const neighbors=[new Vector3(),new Vector3(),new Vector3()]
  const material=new MeshStandardMaterial({
    name:'Sinkhole | strata and broken pavement',map:maps.rock,normalMap:maps.relief,
    normalScale:new Vector2(.78,.78),vertexColors:true,flatShading:true,
    side:DoubleSide,roughness:.92,
  })
  material.onBeforeCompile=shader=>{
    shader.uniforms.holeState={value:state}
    shader.uniforms.holeSun={value:frame.sun}
    shader.uniforms.pavingScan={value:maps.street}
    shader.uniforms.adjacentHoles={value:neighbors}
    const vary=/* glsl */`
      varying vec3 pitPosition;
      varying float pitKind;
    `
    shader.vertexShader=vary+'attribute float substrate;\n'+shader.vertexShader.replace('#include <begin_vertex>',/* glsl */`
      #include <begin_vertex>
      pitKind=substrate;
      #ifdef USE_INSTANCING
        pitPosition=(instanceMatrix*vec4(transformed,1.)).xyz;
        vec2 pitScale=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
      #else
        pitPosition=mat3(modelMatrix)*transformed;
        pitPosition.y+=modelMatrix[3].y;
        vec2 pitScale=vec2(length(modelMatrix[0].xyz));
      #endif
      vMapUv*=pitScale*.164;
      #ifdef USE_INSTANCING
        vMapUv+=fract(float(gl_InstanceID)*vec2(.3649,.7131));
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv=vMapUv;
      #endif
    `)
    shader.fragmentShader=vary+/* glsl */`
      uniform vec4 holeState; // mouth, ultimate radius, leading edge of cracks, other pits
      uniform vec3 holeSun;
      uniform sampler2D pavingScan;
      uniform vec3 adjacentHoles[3];
    `+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',/* glsl */`
        #include <clipping_planes_fragment>
        float pitRadius=length(pitPosition.xz);
        if(pitKind>3.5 && (pitRadius<holeState.x || pitRadius>holeState.z))discard;
        // Two pits may intersect. Open the shared wall down to the bed of
        // the other one. The three slope breaks match bed() in pulse.ts.
        for(int ni=0;ni<3;ni++){
          if(float(ni)>=holeState.w)break;
          vec3 other=adjacentHoles[ni];
          float q=length(pitPosition.xz-other.xy);
          if(q<other.z){
            float base=-.64*other.z+dot(max(vec3(0.),q-other.z*vec3(.25,.55,.8)),vec3(.08,.2,.1));
            if(pitPosition.y>base+.045)discard;
          }
        }
      `)
      .replace('#include <map_fragment>',/* glsl */`
        vec3 grains=texture2D(map,vMapUv).rgb;
        vec3 stoneValue=clamp(grains*vec3(2.72,3.33,3.93),.19,2.08);
        vec2 longUV=vMapUv*vec2(.21,.91);
        float deposit=texture2D(map,longUV+vec2(.713,.323)).g;
        float silt=smoothstep(.16,.43,deposit+grains.g*.19);
        vec3 earth=mix(vec3(.51,.45,.39),vec3(1.22,1.13,1.02),silt);
        if(pitKind<.5){
          vec2 seam=vMapUv*vec2(.29,.72)+vec2(.12*grains.g,.055*stoneValue.r);
          vec3 ore=texture2D(map,seam).rgb;
          float iron=smoothstep(.087,.29,ore.g-.084*grains.g);
          diffuseColor.rgb*=stoneValue*earth*mix(vec3(.64,.70,.74),vec3(1.05,.98,.92),iron);
        }
        else if(pitKind<1.5)diffuseColor.rgb*=stoneValue;
        else if(pitKind<2.5){
          vec3 tar=texture2D(pavingScan,vMapUv*1.4).rgb;
          diffuseColor.rgb*=clamp(tar*vec3(15.,22.,31.),.37,1.64);
        }else if(pitKind<3.5){
          float rust=smoothstep(.31,.54,deposit+.33*grains.g);
          diffuseColor.rgb*=mix(vec3(.91,.96,1.03),vec3(1.16,.54,.29),rust)*(.72+.29*stoneValue);
        }
      `)
      .replace('#include <metalnessmap_fragment>',/* glsl */`
        #include <metalnessmap_fragment>
        if(pitKind>2.5 && pitKind<3.5){
          metalnessFactor=.39;
          roughnessFactor=.48+.26*silt;
        }
      `)
      .replace('#include <normal_fragment_maps>',/* glsl */`
        #ifdef USE_NORMALMAP
          vec3 pitFace=normal;
          #include <normal_fragment_maps>
          normal=normalize(mix(pitFace,normal,pitKind<1.5?.91:.29));
        #endif
      `)
      .replace('#include <aomap_fragment>',/* glsl */`
        #include <aomap_fragment>
        float below=max(0.,-pitPosition.y);
        float pitDepth=clamp(below/max(.1,holeState.x),0.,1.);
        vec2 skyExit=pitPosition.xz+below*holeSun.xz/max(.05,holeSun.y);
        float margin=length(skyExit)-holeState.x;
        float shade=smoothstep(-.8-.077*below,.25+.067*below,margin)*smoothstep(.03,1.7,below);
        float directPath=(1.-.94*shade)*(1.-.68*pitDepth);
        vec3 skyPath=mix(vec3(1.),vec3(.29,.333,.384),smoothstep(.0,.71,pitDepth));
        reflectedLight.directDiffuse*=directPath;
        reflectedLight.directSpecular*=directPath;
        reflectedLight.indirectDiffuse*=skyPath;
        reflectedLight.indirectSpecular*=skyPath*(1.-.74*pitDepth);
      `)
  }
  return {material,state,neighbors}
}
