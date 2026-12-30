import {
  DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter,
  MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping,
  ShaderChunk, SRGBColorSpace, Texture, TextureLoader, Vector2,
} from 'three'
import { clamp, rng } from '../../core/math'
import type {Frame} from '../../core/types'

function lumberMap(name:string,low:boolean){
  const t=typeof document==='undefined'?new Texture()
    :new TextureLoader().load(import.meta.env.BASE_URL+'lumber/'+name+'.webp')
  t.name='lumber/'+name
  t.wrapS=t.wrapT=RepeatWrapping
  t.anisotropy=low?2:4
  if(name==='Diffuse')t.colorSpace=SRGBColorSpace
  return t
}

// The two channels serve different depths. The red one breaks up plaster
// dust into billows. Green is a smooth penumbra in the contact plane.
function powder() {
  const r=rng(93459),n=128
  const bytes=new Uint8Array(n*n*4)
  const values=Float32Array.from({length:64*64},()=>r())
  const pick=(x:number,y:number)=>values[(x&63)+(y&63)*64]
  function noise(x:number,y:number){
    const a=Math.floor(x),b=Math.floor(y),fx=x-a,fy=y-b
    const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy)
    return (pick(a,b)*(1-u)+pick(a+1,b)*u)*(1-v)+(pick(a,b+1)*(1-u)+pick(a+1,b+1)*u)*v
  }
  for(let i=0;i<n*n;i++) {
    const x=(i%n+.5)*2/n-1, y=(Math.floor(i/n)+.5)*2/n-1
    const d=Math.max(0,1-x*x-y*y)
    let t=0
    for(let j=0;j<5;j++)t+=noise(x*2**(j+1)+3.8,y*2**(j+1)+4.3)*.51**(j+1)
    bytes[i*4]=clamp((t-.24)*2.48*d,0,1)*255
    bytes[i*4+1]=d*d*255
    bytes[i*4+2]=r()*255
    bytes[i*4+3]=255
  }
  const map=new DataTexture(bytes,n,n)
  map.name='lumber/plaster dust'
  map.wrapS=map.wrapT=RepeatWrapping
  map.magFilter=LinearFilter
  map.minFilter=LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  return map
}

export function finishes(low:boolean) {
  const map=lumberMap('Diffuse',low),normalMap=lumberMap('nor_gl',low)
  const mask=powder()
  const clock={value:0}
  const stock=new MeshStandardMaterial({vertexColors:true,map,normalMap,
    normalScale:new Vector2(.82,.82),roughness:.84,side:DoubleSide})
  stock.name='Pine, gypsum and broken joinery'
  stock.customProgramCacheKey=()=> 'lumber-stock-1'
  stock.onBeforeCompile=shader=>{
    shader.uniforms.granules={value:mask}
    shader.uniforms.burnTime=clock
    shader.vertexShader=`
      attribute vec4 palette;
      attribute vec4 distress;
      attribute vec4 ember;
      uniform float burnTime;
      attribute float stock;
      varying vec4 timber;
      varying vec4 incidentHeat;
      vec3 pigment(float packedRGB) {
        vec3 c=mod(floor(packedRGB/vec3(65536.,256.,1.)),256.)/255.;
        return pow(c,vec3(2.2));
      }
    `+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      float code=mod(stock,16.);
      if (distress.y>0. && ((code==0. && distress.y!=5.) || (code==6. && distress.y==5.))) code=distress.y;
      if(code==2.) vColor.rgb*=pigment(palette.x);
      if(code==3.) vColor.rgb*=pigment(palette.y);
      if(code==4.) vColor.rgb*=pigment(palette.z);
      if(code==5.) vColor.rgb*=pigment(palette.w);
      float heat=distress.x*(.84+.51*dot(position,vec3(.66,.195,.41)))+.25*distress.x*distress.z;
      timber=vec4(code,heat,distress.z,distress.w);
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      if(stock>=16. && distress.y<0.) transformed=vec3(0.);
      // Reflected firelight stays local to the hot fracture, cools off on
      // the simulation clock and never adds a global light to the district.
      vec3 delta=ember.xyz-(instanceMatrix*vec4(transformed,1.)).xyz;
      float cooling=max(0.,distress.x-.13*(burnTime-ember.w));
      incidentHeat=vec4(mat3(viewMatrix)*delta,cooling*(1.-distress.w));
    `)
    shader.fragmentShader='varying vec4 timber,incidentHeat; uniform sampler2D granules; uniform float burnTime;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        float code=floor(timber.x+.5);
        vec3 board=texture2D(map,vMapUv).rgb;
        vec3 dust=texture2D(map,vMapUv*3.84+vec2(.047,.84)).rgb;
        float gritNoise=texture2D(granules,vMapUv*2.79).b;
        float grain=dot(board,vec3(.28,.59,.13));
        float grit=clamp(dust.g*3.9,.15,1.);
        float heat=smoothstep(.42,.92,timber.y+.26*(.51-grain)+.36*(.67-grit));
        float wet=timber.w;
        vec3 albedo=mix(vec3(.4),vec3(1.26),smoothstep(.08,.32,grain));
        if(code==0.) albedo=board*vec3(1.12,1.06,.93);
        if(code==1.) albedo=vec3(.94,.74,.51)*(.6+grit*.36);
        if(code>=2. && code<=4.) {
          float peeled=1.-smoothstep(.025,.089,grain+.026*grit);
          albedo=mix(vec3(.88),albedo,.48)*(.77+.32*grit);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.43,.254,.119),peeled);
        }
        if(code==5. || code==12.) albedo=vec3(.16+.21*grit+1.39*gritNoise);
        if(code==6. || code==7.) albedo=vec3(.43+.28*grit+.39*gritNoise);
        if(code==8.) albedo=vec3(.96);
        if(code==9.) {
          // Fine wire lattice with a stable distant coverage threshold.
          vec2 p=vMapUv*148.;
          vec2 wire=abs(fract(p)-.5);
          float filterWidth=clamp(max(fwidth(p.x),fwidth(p.y)),.0,1.);
          float lattice=1.-smoothstep(.057,.116,min(wire.x,wire.y));
          float coverage=mix(lattice,.296,smoothstep(.16,.78,filterWidth));
          float pixel=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          if(coverage<pixel) discard;
          albedo=vec3(.57+.28*filterWidth);
        }
        if(code==10. || code==11.) albedo=vec3(.7+.34*grit);
        albedo*=.86+timber.z*.27;
        diffuseColor.rgb=mix(diffuseColor.rgb*albedo,vec3(.024,.016,.011)*(.41+grit),heat);
        diffuseColor.rgb*=1.-.32*wet;
      `)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=code==8.?.084:code==10.?.29:code==11.?.47:.86;
        roughnessFactor=mix(roughnessFactor,.97,heat)*(1.-.54*wet);
      `)
      .replace('#include <metalnessmap_fragment>',`
        float metalnessFactor=(code==8.?.77:code==10.?.84:code==11.?.67:0.)*(1.-heat);
      `)
      .replace('#include <normal_fragment_maps>',ShaderChunk.normal_fragment_maps.replace(
        'mapN.xy *= normalScale;', 'mapN.xy*=normalScale*(code==0.?1.1:code<5.?.34:code<8.?.41:.025);'))
      .replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        float distSq=dot(incidentHeat.xyz,incidentHeat.xyz);
        float incidence=max(.04,dot(normal,incidentHeat.xyz)*inversesqrt(.01+distSq));
        float flux=incidentHeat.w*(1.0+.074*sin(18.*burnTime)+.13*sin(9.3*burnTime));
        totalEmissiveRadiance+=vec3(1.,.225,.042)*(.063+diffuseColor.rgb)*incidence*flux*8./(1.6+.21*distSq);
      `)
  }
  const effects=new MeshBasicMaterial({map:mask,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  effects.name='Powder and contact occlusion'
  const illumination={value:1}
  effects.customProgramCacheKey=()=> 'lumber-powder-1'
  effects.onBeforeCompile=shader=>{
    shader.uniforms.sunlight=illumination
    shader.vertexShader='attribute vec3 plume; varying vec3 powder;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\npowder=plume;')
    shader.fragmentShader='uniform float sunlight; varying vec3 powder;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 p=texture2D(map,vMapUv).rg;
        vec3 gypsum=mix(vec3(.79,.655,.5),vec3(.23,.174,.13),powder.z);
        diffuseColor.rgb=powder.x<.5?vec3(.013,.009,.007):gypsum*sunlight*(.58+.7*vMapUv.y);
        vec2 axis=abs(vMapUv-.5);
        float rect=1.-smoothstep(.19,.46,max(axis.x,axis.y));
        float contact=mix(sqrt(p.g),rect,powder.z);
        diffuseColor.a*=powder.y*(powder.x<.5?contact:p.r);
      `)
  }
  return {stock,effects,update(frame:Frame) {
    clock.value=frame.time
    illumination.value=(.063+.92*frame.daylight)*(1-.52*(frame.storm??0))
  },dispose(){
    for(const t of [stock,effects,map,normalMap,mask])t.dispose()
  }}
}
