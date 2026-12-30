import * as T from 'three'
import {ejecta} from '../scars/ejecta'
import {impactBed} from '../scars/impact'
import type { Context, Hit } from '../../core/types'

// A small original enamel sign atlas keeps lettering sharp under magnification.
function guardSigns(){
  if(typeof document==='undefined')return new T.Texture()
  const canvas=document.createElement('canvas')
  canvas.width=768;canvas.height=840
  const ink=canvas.getContext('2d')!
  for(let i=0;i<5;i++){
    const top=i*168
    ink.fillStyle='#b62d24';ink.fillRect(0,top,768,168)
    ink.strokeStyle='#fbf4e6';ink.lineWidth=4;ink.strokeRect(12,top+11,744,146)
    ink.fillStyle='#f9f4e5'
    ink.font='bold 104px Arial, sans-serif'
    ink.fillText('LIFEGUARD',44,top+119,534)
    ink.fillRect(602,top+24,4,120)
    ink.font='bold 132px Arial, sans-serif'
    ink.fillText(String(i+1),638,top+131)
  }
  const label=new T.CanvasTexture(canvas)
  label.colorSpace=T.SRGBColorSpace
  label.anisotropy=4
  return label
}

// Read-only local maps. The small initial texture also supports headless
// construction in the geometry suite and any first frames before image decode.
export function palette(ctx:Context,low:boolean){
  const loader=new T.TextureLoader()
  const grey=new T.DataTexture(new Uint8Array([115,107,92,255]),1,1)
  const flat=new T.DataTexture(new Uint8Array([128,128,255,255]),1,1)
  grey.needsUpdate=flat.needsUpdate=true
  const signs=guardSigns()
  const textures:T.Texture[]=[grey,flat,signs]
  let dead=false
  function tile(id:string,normal=false) {
    const slot={value:(normal?flat:grey) as T.Texture}
    if(typeof document==='undefined')return slot
    const name=id+(normal?'-normal':'')+'.webp'
    loader.load(import.meta.env.BASE_URL+'lakeshore/'+name,texture=>{
      if(dead){texture.dispose();return}
      texture.name='Lake Michigan / '+name
      texture.wrapS=texture.wrapT=T.RepeatWrapping
      texture.anisotropy=low?2:4
      texture.needsUpdate=true
      textures.push(texture)
      slot.value=texture
    })
    return slot
  }
  const uniforms={
    uGuard:{value:signs},
    uBeach:tile('beach'),uSandSlope:tile('beach',true),
    uShingle:tile('shingle'),uPebbleSlope:low?{value:flat}:tile('shingle',true),
    uStone:tile('stone'),uStoneSlope:low?{value:flat}:tile('stone',true),
    uWood:tile('drift'),uWoodSlope:low?{value:flat}:tile('drift',true),
    uCuts:{value:Array.from({length:8},()=>new T.Vector4())},uCutCount:{value:0},
    seconds:{value:0},uWind:{value:new T.Vector2()},uDay:{value:1},uStorm:{value:0},
    uSun:{value:new T.Vector3()}
  }
  let slot=0
  // Keep cuts in the same order and at exactly the radius used by scars.
  function strike(h:Hit) {
    const bed=impactBed(ctx.city,h)
    if(!bed)return
    uniforms.uCuts.value[slot].set(h.x,h.z,bed.hole,bed.inverse)
    slot=(slot+1)%8
    uniforms.uCutCount.value=Math.min(8,uniforms.uCutCount.value+1)
  }
  function standard(kind:'sand'|'stone'|'fittings'|'grass') {
    const m=new T.MeshStandardMaterial({
      side:T.DoubleSide,roughness:.85,vertexColors:kind!=='sand'
    })
    m.name='Lake Michigan / '+kind
    m.customProgramCacheKey=()=>'lakeshore-'+kind+(low?'-mobile':'')
    m.onBeforeCompile=program=>{
      Object.assign(program.uniforms,uniforms)
      const head='varying vec3 vLakePoint; varying vec2 vLakeUV; varying vec2 vCoating;\n'
      const detail=kind==='fittings'||kind==='grass'
      const extra=detail?'attribute vec2 surfaceCode; uniform float seconds; uniform vec2 uWind;\n':''
      program.vertexShader=head+extra+program.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vLakeUV=uv;
        vCoating=${detail?'surfaceCode*vec2(5.1,1.)':'vec2(0.)'};
        ${detail?`
          if(surfaceCode.y>0.){
            float flutter=dot(position.xz,vec2(.74,1.27))-seconds*3.73;
            #ifdef USE_INSTANCING
              flutter+=dot(instanceMatrix[3].xz,vec2(.51,1.03));
            #endif
            transformed.xz+=uWind*surfaceCode.y*(.13+.065*sin(flutter)+.037*sin(flutter*2.41));
          }`:''}
        #ifdef USE_INSTANCING
          vLakePoint=(instanceMatrix*vec4(transformed,1.)).xyz;
        #else
          vLakePoint=transformed;
        #endif
      `)
      const shading=kind==='sand'?sand:kind==='stone'?stone:kind==='fittings'?fittings:grass
      program.fragmentShader=head+(low?'#define LAKE_LOW\n':'')+header+program.fragmentShader
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          vec3 reliefLake=vec3(0.);
          ${shading}
        `)
        .replace('#include <metalnessmap_fragment>',`
          #include <metalnessmap_fragment>
          metalnessFactor+=.52*(1.-step(.42,abs(vCoating.x-2.)));
        `)
        .replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          normal=normalize(normal+mat3(viewMatrix)*reliefLake);
        `)
    }
    return m
  }
  return {standard,uniforms,strike,reset(){
    slot=uniforms.uCutCount.value=0
  },dispose(){
    dead=true
    for(const t of textures)t.dispose()
    textures.length=0
  }}
}
export type Palette=ReturnType<typeof palette>

const header=/* glsl */`
  uniform sampler2D uBeach,uSandSlope,uShingle,uPebbleSlope;
  uniform sampler2D uStone,uStoneSlope,uWood,uWoodSlope,uGuard;
  uniform float seconds,uDay,uStorm;
  ${ejecta}
  uniform vec4 uCuts[8];
  uniform int uCutCount;
  float mottled(vec2 p){
    return .46*sin(dot(p,vec2(1.51,.42)))+.32*cos(dot(p,vec2(.16,.75)))+.22*sin(dot(p,vec2(-.49,1.2)));
  }
  // Heel and forefoot impressions in alternating tracks, in metres.
  float traceFoot(vec2 p){
    float n=floor(p.y/.63);
    float side=mod(n,2.)*2.-1.;
    p.y=mod(p.y,.63)-.315+.025*sin(n*1.91);
    p.x=(p.x+.104*side+.037*sin(n*4.03))*side-.084*p.y;
    float heel=length((p+vec2(.006,.075))*vec2(22.,18.));
    float toe=length((p-vec2(.0,.041))*vec2(17.,11.8));
    float edge=min(heel,toe);
    return (1.-smoothstep(.67,1.1,edge))-.32*(1.-smoothstep(.0,.28,abs(edge-1.16)));
  }
`
const sand=/* glsl */`
  vec2 p=vLakePoint.xz;
  float swept=0.;
  for(int i=0;i<8;++i){
    if(i>=uCutCount)break;
    swept=max(swept,ashCover(p,uCuts[i]));
  }
  if(swept>1.)discard;
  float y=vLakePoint.y;
  float belt=mottled(p*.54);
  float sheets=mottled(p*.137);
  float wet=1.-smoothstep(-1.39,-.72,y+.123*belt+.064*sheets-.24*uStorm);
  float tide=1.-smoothstep(-1.85,-1.29,y+.076*sin(p.y*.9+seconds*1.67)+.04*belt);
  vec2 a=p*.463+vec2(belt,sheets)*.21;
  vec2 b=mat2(.951,.309,-.309,.951)*p*.097+vec2(sheets,belt)*.086;
  vec3 bed=texture2D(uBeach,a,-.57).rgb;
  vec3 aggregate=texture2D(uShingle,b,-.43).rgb;
  vec2 grains=texture2D(uSandSlope,a,-.61).rg-.5;
  #ifndef LAKE_LOW
    vec2 nearField=texture2D(uPebbleSlope,b,-.66).rg-.5;
    grains+=nearField*(.24+.29*wet);
  #endif
  float mineral=dot(aggregate,vec3(.23,.68,.09));
  float sandAlbedo=dot(bed,vec3(.24,.66,.1));
  float seam=sin(13.8*p.x+4.2*p.y+5.3*belt+3.2*sheets);
  float seamGain=.6+.4*mottled(p*.22);
  float stones=smoothstep(.05,.91,.86*belt+.37*sheets+.42*wet);
  vec3 dry=mix(vec3(.57,.467,.338),vec3(.45,.342,.227),.5+.49*sheets);
  dry*=clamp(1.+2.79*(sandAlbedo-.413)+(.82+1.64*stones)*(mineral-.485),.28,1.55);
  dry*=1.+seam*seamGain*.048;
  #ifndef LAKE_LOW
    float viewRange=length(vViewPosition);
    if(viewRange<36.&&abs(vLakeUV.x)<18.){
      float coast=vLakeUV.x+sin(p.y*.34)*.324+.87*sin(p.y*.11);
      float tracks=traceFoot(vec2(coast-5.52,p.y))+traceFoot(vec2(coast+9.27+2.2*sheets,-p.y*.93));
      dry*=1.-.245*tracks*(.77+.36*belt)*(1.-smoothstep(17.,36.,viewRange))*(1.-tide);
    }
  #endif
  diffuseColor.rgb=ashTint(dry,swept*(1.-tide),p)*mix(vec3(1.),vec3(.49,.475,.419),wet)*mix(1.,.76,tide)*(1.-.22*uStorm);
  roughnessFactor=mix(.91,.48,wet)-tide*.26-uStorm*.09;
  reliefLake=vec3(grains.r*.99+seam*seamGain*.043,0.,grains.g*.99)*(1.-.35*tide);
`

const stone=/* glsl */`
  vec3 p=vLakePoint;
  vec3 weight=abs(normalize(cross(dFdx(p),dFdy(p))));
  weight=weight*weight;
  weight/=max(.001,weight.x+weight.y+weight.z);
  p*=.576;
  vec3 chip=texture2D(uStone,p.zy).rgb*weight.x+texture2D(uStone,p.xz).rgb*weight.y
      +texture2D(uStone,p.xy).rgb*weight.z;
  float luma=dot(chip,vec3(.26,.6,.14));
  float wet=1.-smoothstep(-1.44,-.53,vLakePoint.y+.43*(luma-.46));
  vec3 algae=mix(vec3(1.),vec3(.49,.611,.413),wet);
  diffuseColor.rgb*=algae*(.29+2.91*luma*luma)*(1.-.32*uStorm);
  roughnessFactor=.83-.46*wet-.15*uStorm;
  #ifdef LAKE_LOW
    reliefLake=(chip-.47)*.35;
  #else
    vec2 x=texture2D(uStoneSlope,p.zy).rg-.5;
    vec2 y=texture2D(uStoneSlope,p.xz).rg-.5;
    vec2 z=texture2D(uStoneSlope,p.xy).rg-.5;
    reliefLake=.94*(weight.x*vec3(0.,x.yx)+weight.y*vec3(y.x,0.,y.y)+weight.z*vec3(z,0.));
  #endif
`

const fittings=/* glsl */`
  vec2 p=vLakeUV;
  float code=vCoating.x;
  if(code<1.5){
    vec3 scanned=texture2D(uWood,p).rgb;
    float grain=dot(scanned,vec3(.22,.66,.12));
    float raw=1.-step(.5,code);
    float damp=1.-smoothstep(-1.49,-.39,vLakePoint.y+.23*grain);
    diffuseColor.rgb*=mix(.67+1.07*grain,.23+2.93*grain,raw)
      *mix(vec3(1.),vec3(.41,.46,.318),damp);
    roughnessFactor=.69+.16*raw-.38*damp;
    #ifndef LAKE_LOW
      vec2 timber=texture2D(uWoodSlope,p).rg-.5;
      reliefLake=vec3(timber.x,timber.y,timber.x)*(.23+.48*raw);
    #endif
  }else if(code<2.5){
    roughnessFactor=.31;
  }else if(code<3.5){
    float weave=cos(p.x*553.)*cos(p.y*521.);
    diffuseColor.rgb*=1.+.053*weave*(1.-smoothstep(1.,6.,length(vViewPosition)));
    roughnessFactor=.77;
  }else if(code>4.5){
    diffuseColor.rgb=texture2D(uGuard,p).rgb;
    roughnessFactor=.32;
  }else {
    roughnessFactor=.39;
  }
  diffuseColor.rgb*=1.-.21*uStorm;
`
const grass=/* glsl */`
  diffuseColor.rgb*=.65+.43*vLakeUV.y;
  totalEmissiveRadiance+=diffuseColor.rgb*.19*uDay;
`
