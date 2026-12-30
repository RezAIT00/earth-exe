import { DoubleSide, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial } from 'three'
import type { facadeMaterials } from './material'
import { PER_ROW, TEXELS } from './sections'
import { Finish } from './wreckGeometry'

const transform = /* glsl */ `
  uniform highp sampler2D fSections;
  attribute float rTag;
  #ifdef WRECK_COLOR
    uniform vec3 fSun;
    varying vec2 rUV;
    flat out vec4 rFinish;
  #endif
  void main() {
    int rId=int(rTag)>>8;
    ivec2 rAddress=ivec2((rId % ${PER_ROW}) * ${TEXELS},rId / ${PER_ROW});
    vec4 rX=texelFetch(fSections,rAddress,0);
    vec4 rY=texelFetchOffset(fSections,rAddress,0,ivec2(1,0));
    vec4 rZ=texelFetchOffset(fSections,rAddress,0,ivec2(2,0));
    vec4 rP=vec4(position,1.);
    vec3 rWorld=vec3(dot(rX,rP),dot(rY,rP),dot(rZ,rP));
    #ifdef WRECK_COLOR
      vec4 rBlock=texelFetchOffset(fSections,rAddress,0,ivec2(4,0));
      float rHeat=texelFetchOffset(fSections,rAddress,0,ivec2(3,0)).y;
      vec3 rAxis=abs(normal);
      vec3 rRest=position+vec3(.0,.0,fract(rBlock.z)*97.);
      rUV=rAxis.y>max(rAxis.x,rAxis.z)?rRest.xz:rAxis.x>rAxis.z?rRest.zy:rRest.xy;
      rFinish=vec4(float((int(rTag)>>4)&15),float(int(rTag)&15)/15.,rBlock.z,rHeat);
    #endif
`

const fragment = /* glsl */ `
  varying vec2 rUV;
  flat in vec4 rFinish;
  uniform highp sampler2D fWeather, fGravel;
  uniform highp sampler2DArray fStoneLayers;
  uniform float fClock;
  void main() {
`

const coating = /* glsl */ `
  // Project in the rest pose so aggregate stays attached as the slab rolls.
  vec4 rNoise=texture(fWeather,rUV*.047);
  vec4 rFine=texture(fWeather,rUV*.223);
  vec2 rTile=rUV*.146+vec2(.017,-.013)*rNoise.r;
  vec3 rStone=texture(fStoneLayers,vec3(rTile,1.)).rgb;
  vec2 rSlope=texture(fGravel,rTile).rg-.5;
  float rTone=rFinish.y;
  float rHeat=clamp(rFinish.w,.0,1.);
  int rKind=int(rFinish.x);
  float rSoot=smoothstep(.29,.78,rNoise.r+.52*(rFine.r-.5)+.25*rHeat);
  float rFissure=rNoise.r+.37*rFine.r+.06*rFine.a-.668;
  float rAA=max(.005,fwidth(rFissure));
  float rSplit=clamp(.5+(.012-abs(rFissure))/rAA,0.,1.)*min(1.,.024/rAA);
  vec3 rCoat=vec3(.11,.099,.084)+rStone*.61;
  float rBump=.52;
  float rMetal=.0;
  float rRough=.89;
  vec2 rBay=rUV/vec2(1.59,3.44);
  vec2 rSeam=abs(fract(rBay+.5)-.5);
  vec2 rPixel=max(vec2(.001),fwidth(rBay));
  vec2 rLines=clamp(.5+(vec2(.033,.029)-rSeam)/rPixel,.0,1.)*min(vec2(1.),.065/rPixel);
  float rFrame=max(rLines.x,rLines.y);
  float rPane=fract(dot(floor(rBay),vec2(.719,.263)));
  if(rKind==${Finish.edge}){
    rCoat=vec3(.134,.124,.108)+rStone*.84;
    rBump=.86;
  }else if(rKind==${Finish.cavity}){
    // Rows of missing plaster expose the dark studs of the inner partition.
    float lining=smoothstep(.52,.76,rPane+.24*(rNoise.r-.5));
    rCoat=mix(vec3(.009,.01,.012),vec3(.091,.081,.069),lining)+rStone*.044;
    rCoat+=vec3(.064,.061,.058)*rFrame;
    rBump=.19;
  }else if(rKind==${Finish.steel}||rKind==${Finish.rust}){
    rCoat=mix(vec3(.116,.129,.138),vec3(.224,.102,.046),rKind==${Finish.rust}?.72:.14);
    rMetal=.67;
    rRough=.46;
    rBump=.13;
  }else if(rKind==${Finish.skin}){
    int style=int(rFinish.z);
    rCoat=style==2?vec3(.25,.112,.069):style==0||style==4?vec3(.115,.142,.156):vec3(.316,.273,.219);
    rCoat*=.82+.31*rPane-.53*rFrame;
    rBump=.18;
  }else if(rKind==${Finish.glass}){
    rCoat=mix(vec3(.031,.065,.072),vec3(.153,.232,.263),.46*rTone+.54*rPane);
    rCoat=mix(rCoat,vec3(.046,.045,.042),rFrame);
    rRough=.19+.26*rSoot+.31*rFrame;
    rMetal=.4-.27*rFrame;
    rBump=.041;
    rCoat+=rSplit*.134;
  }else if(rKind==${Finish.plaster}){
    rCoat=vec3(.459,.421,.351);
    rBump=.29;
  }
  float rDust=.62+.77*rTone+.48*(rFine.r-.5);
  rCoat*=rDust*(1.-.65*rSoot)*(1.-rSplit*.86);
  diffuseColor.rgb=max(vec3(.002),rCoat);
  metalnessFactor=rMetal*(1.-.5*rSoot);
  roughnessFactor=rRough;
  normal=normalize(normal+vec3(rSlope*rBump,.0));
  float rEmber=smoothstep(.71,.97,rNoise.r+.33*(rFine.g-.5)+rSplit*.39);
  float rPulse=.83+.17*sin(fClock*8.4+rNoise.r*18.);
  float rFuel=rKind==${Finish.cavity}?1.:.19;
  totalEmissiveRadiance+=vec3(1.35,.16,.012)*rHeat*rEmber*rPulse*rFuel;
`

export function wreckMaterials(uniforms:ReturnType<typeof facadeMaterials>['uniforms']){
  const standard=new MeshStandardMaterial({side:DoubleSide,flatShading:true})
  const depth=new MeshDepthMaterial({side:DoubleSide})
  const distance=new MeshDistanceMaterial({side:DoubleSide})
  standard.name='Fractured floor plates'
  for(const m of [standard,depth,distance]){
    const color=m===standard
    m.customProgramCacheKey=()=>'wreck-'+m.type
    m.onBeforeCompile=shader=>{
      shader.uniforms.fSections=uniforms.fSections
      shader.vertexShader=shader.vertexShader
        .replace('void main() {',(color?'#define WRECK_COLOR\n':'')+transform)
        .replace('#include <begin_vertex>', 'vec3 transformed = rWorld;')
      if(!color)return
      const {fWeather,fGravel,fStoneLayers,fClock,fSun}=uniforms
      Object.assign(shader.uniforms,{fWeather,fGravel,fStoneLayers,fClock,fSun})
      shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`
        vec3 objectNormal = normalize(transpose(mat3(cross(rY.xyz,rZ.xyz),cross(rZ.xyz,rX.xyz),
          cross(rX.xyz,rY.xyz))) * normal);
        // Bias the receiver toward the sun on either side of torn sheets.
        if(dot(objectNormal,fSun)<.0)objectNormal=-objectNormal;
      `)
      shader.fragmentShader=shader.fragmentShader.replace('void main() {',fragment)
        .replace('#include <normal_fragment_maps>',coating)
    }
  }
  return {standard,depth,distance,dispose(){
    standard.dispose()
    depth.dispose()
    distance.dispose()
  }}
}
