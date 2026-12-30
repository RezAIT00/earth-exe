import {BackSide, DoubleSide, MeshStandardMaterial, RepeatWrapping, Texture, TextureLoader} from 'three'
import {Finish as F} from '../homes/contract'

// The instance attribute carries a linear paint color and house number. The
// fractional part of the latter offsets the grain per panel, even in flight.
export function coating(low:boolean) {
  const rain={value:0}
  const atlas=typeof document==='undefined'?new Texture():
    new TextureLoader().load((import.meta.env?.BASE_URL??'./')+'boundaries/grain.webp')
  atlas.wrapS=atlas.wrapT=RepeatWrapping
  atlas.anisotropy=low?2:4
  const material=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,map:atlas})
  material.name='Garden boundaries | cedar, castings and enamel'
  material.shadowSide=BackSide
  material.onBeforeCompile=shader=>{
    shader.uniforms.bRain=rain
    shader.vertexShader='attribute float finish; attribute vec4 boundaryLot; flat varying vec4 vCoat; varying vec2 vPart;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vCoat=boundaryLot;
        vPart=vec2(finish,position.y);
      `)
    shader.fragmentShader='uniform float bRain; flat varying vec4 vCoat; varying vec2 vPart;\n'+
      shader.fragmentShader.replace('#include <map_fragment>','').replace('#include <color_fragment>',`
        #include <color_fragment>
        int f=int(vPart.x+.5);
        float seed=fract(vCoat.w);
        vec2 coord=vMapUv;
        vec2 sampleAt=coord+vec2(floor(seed*4.)*.25,seed*.136);
        vec3 scan=texture2D(map,sampleAt).rgb;
        float grain=scan.r-.51;
        float stain=scan.g-.46;
        float spec=.019;
        float gloss=.73;
        float relief=0.;
        float dust=1.-smoothstep(.04,.34,vPart.y+.074*grain);
        if(f==${F.Board} || f==${F.Wood} || f==${F.Paint}){
          bool raw=f==${F.Wood};
          if(f!=${F.Paint})diffuseColor.rgb*=vCoat.rgb;
          float chips=1.-smoothstep(.05,.21,scan.r+.14*stain);
          float exposed=raw?0.:.49*chips;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.215,.124),exposed);
          diffuseColor.rgb*=1.+(raw?1.04:.46)*grain+.06*(seed-.5);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.65,.59,.5),dust);
          relief=(raw?.00076:.00037)*grain;
          gloss=raw?.87:.56+.21*chips;
        }else if(f==${F.Glass}){
          float number=floor(vCoat.w);
          float count=number<10.?1.:number<100.?2.:number<1000.?3.:number<10000.?4.:5.;
          vec2 p=vec2((coord.x-.5)*max(3.85,count)+count*.5,coord.y);
          float digit=mod(floor(number/pow(10.,count-1.-floor(p.x))),10.);
          vec2 uv=vec2((mod(digit,5.)+fract(p.x))*.2,
            1.-floor(digit/5.)*.5-(.5+(.5-p.y)*.756)*.5);
          float ink=smoothstep(.28,.76,texture2D(map,uv).b)*step(0.,p.x)*(1.-step(count,p.x));
          diffuseColor.rgb=mix(vec3(.015,.022,.021),diffuseColor.rgb,ink);
          gloss=.35;spec=.27;
        }else if(f==${F.Brick}||f==${F.Concrete}||f==${F.Stone}){
          float aggregate=texture2D(map,coord*2.7+seed).g-.5;
          bool fired=f==${F.Brick}||f==${F.Stone};
          diffuseColor.rgb*=1.+stain*(fired?.84:.24)+aggregate*(fired?.68:.42);
          diffuseColor.rgb*=1.-dust*.24;
          relief=aggregate*.0017+stain*.00082;
          gloss=.884;
        }else{
          if(f==${F.Metal}||f==${F.Frosted})diffuseColor.rgb*=vCoat.rgb;
          spec=f==${F.Shiny}?.72:.265;
          gloss=(f==${F.Shiny}?.274:.39)+grain*.15;
          diffuseColor.rgb*=(.99+stain*.123)*(1.-dust*.18);
        }
        diffuseColor.rgb*=1.-.135*bRain;
      `)
        .replace('#include <roughnessmap_fragment>','float roughnessFactor=max(.163,gloss-.29*bRain);')
        .replace('#include <metalnessmap_fragment>','float metalnessFactor=spec;')
        .replace('#include <normal_fragment_maps>',low?'':`
          vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
          vec3 ux=cross(dy,normal),uy=cross(normal,dx);
          float area=dot(dx,ux);
          vec3 lift=dFdx(relief)*ux+dFdy(relief)*uy;
          normal=normalize(normal-sign(area)*lift/max(abs(area),.0000008));
        `)
  }
  material.customProgramCacheKey=()=>low?'garden-small':'garden-full'
  return {material,rain,dispose(){material.dispose();atlas.dispose()}}
}
