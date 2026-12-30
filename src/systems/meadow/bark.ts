import {DoubleSide,MeshLambertMaterial,MeshStandardMaterial,type Texture} from 'three'

// Project metric strips of bark onto a trunk. The branch scans have repeating
// UVs and a wildly different scale from each other. World units keep fissures
// small on thick old trees and let the two detail meshes share a surface.
const locals=/* glsl */`
  varying vec3 stemPoint;
  flat varying vec3 barkSeed;
  flat varying mat3 barkFrame;
`
const strip=/* glsl */`
  uniform sampler2D cork;
  uniform sampler2D grooves;
  vec3 woodFetch(sampler2D page, vec2 p, vec2 tile) {
    return textureGrad(page,.5*(tile+mix(vec2(.002),vec2(.998),fract(p))),.5*dFdx(p),.5*dFdy(p)).rgb;
  }
  struct Strip {vec3 rgb; vec3 groove;};
  Strip trunkRead(vec2 p,vec2 tile,vec2 eye,float nearWeight) {
    vec3 detail=woodFetch(grooves,p,tile);
    // Let the narrow exposed ridges occlude recessed furrows at grazing angles.
    vec2 u=p+clamp(eye,-1.28,1.28)*(.009*(detail.b-.5))*nearWeight;
    if(nearWeight>.12)detail=woodFetch(grooves,u,tile);
    return Strip(woodFetch(cork,u,tile),detail);
  }
`
const shade=/* glsl */`
  float span=length(vViewPosition);
  // A lightweight twig can brush the lens while walking underneath it.
  // Keep the near plane from exposing an inverted bark surface.
  if(span<.405) {
    float mask=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    if(mask>=smoothstep(.238,.405,span))discard;
  }
  vec3 toLens=normalize(vViewPosition*mat3(viewMatrix)*barkFrame);
  float closeup=1.-smoothstep(3.,10.,span);
  float phase=barkSeed.x;
  vec2 tile=phase<.41?vec2(0.):phase<.76?vec2(1.,0.):vec2(0.,1.);
  vec3 p=stemPoint*mix(.547,.861,barkSeed.z)+barkSeed*3.1;
  vec3 facing=normalize(vNormal*mat3(viewMatrix)*barkFrame);
  vec3 side=pow(abs(facing),vec3(4.));
  float along=side.x/max(.0001,side.x+side.z);
  Strip a=trunkRead(vec2(p.z,-p.y),tile,vec2(toLens.z,-toLens.y)/max(.27,abs(facing.x)),closeup);
  Strip b=trunkRead(vec2(p.x,-p.y),tile,vec2(toLens.x,-toLens.y)/max(.27,abs(facing.z)),closeup);
  vec3 ridges=mix(b.groove,a.groove,along);
  vec3 base=mix(b.rgb,a.rgb,along);
  float cap=smoothstep(.49,.96,abs(facing.y));
  if(cap>.001){
    Strip c=trunkRead(vec2(p.x,p.z),tile,toLens.xz/max(.32,abs(facing.y)),closeup);
    ridges=mix(ridges,c.groove,cap);
    base=mix(base,c.rgb,cap);
  }
  base*=phase<.41?.874:phase<.76?1.26:.574;
  vec3 speckle=woodFetch(cork,p.xz*.281+vec2(p.y*.216,p.y*.575),vec2(1.));
  float moss=smoothstep(.213,.48,(speckle.r+speckle.g)*.56+.317*max(.0,facing.y)+.071*barkSeed.y);
  float low=1.-smoothstep(.132,2.07,stemPoint.y);
  moss*=.32+.65*low;
  vec3 lichen=speckle*vec3(.34,.56,.15);
  base=mix(base,lichen,moss);
  float shade=mix(.7,1.,smoothstep(.012,.712,stemPoint.y));
  base*=clamp(.893+(ridges.b-.48)*1.39,.226,1.27)*shade;
  diffuseColor.rgb*=base;
  vec3 furrow=vec3((b.groove.x-.5)*(1.-along),ridges.y-.5,(a.groove.x-.5)*along);
  furrow=mix(furrow,vec3(ridges.x-.5,0.,ridges.y-.5),cap);
  vec3 woodSlope=barkFrame*(furrow-dot(furrow,facing)*facing);
`

// On smaller forks the profile and light matter more than parallax. Keep
// bark axes locked to the tree, use a single dominant-plane photograph and
// let the actual branch normals carry the thinner shadows.
const limb=/* glsl */`
  vec3 facing=abs(vNormal*mat3(viewMatrix)*barkFrame);
  float phase=barkSeed.x;
  vec2 tile=phase<.41?vec2(0.):phase<.76?vec2(1.,0.):vec2(0.,1.);
  vec3 p=stemPoint*mix(.547,.861,barkSeed.z)+barkSeed*3.1;
  vec2 wrap=facing.y>max(facing.x,facing.z)?p.xz:vec2(facing.x>facing.z?p.z:p.x,-p.y);
  vec3 base=textureLod(cork,.5*(tile+mix(vec2(.002),vec2(.998),fract(wrap))),
    clamp(log2(max(2.,vViewPosition.z)*1.1),1.8,5.3)).rgb;
  float k=phase<.41?.857:phase<.76?1.16:.552;
  diffuseColor.rgb*=base*k*(.71+.29*smoothstep(.03,.74,stemPoint.y));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.057,.067,.086);
`
export function cork(color:Texture,relief:Texture,outer=false){
  const material=outer?new MeshLambertMaterial({side:DoubleSide}):new MeshStandardMaterial({side:DoubleSide,roughness:.901})
  material.name='Grove / living bark'
  material.customProgramCacheKey=()=> outer?'hardwood / limbs v3':'hardwood / bark v3'
  material.onBeforeCompile=s=>{
    s.uniforms.cork={value:color}
    s.uniforms.grooves={value:relief}
    s.vertexShader=locals+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float tall=length(instanceMatrix[1].xyz);
      float width=length(instanceMatrix[0].xyz);
      barkFrame=mat3(instanceMatrix[0].xyz/width,instanceMatrix[1].xyz/tall,instanceMatrix[2].xyz/width);
      vec2 root=instanceMatrix[3].xz-.5*instanceMatrix[1].xz;
      float buttress=1.-smoothstep(.0,.645,(position.y+.5)*tall);
      float grooves=sin(position.x*264.+position.z*303.+position.y*23.);
      transformed.xz*=1.+buttress*buttress*(.281+.095*grooves);
      stemPoint=transformed*vec3(width,tall,width)+vec3(0.,tall*.5,0.);
      barkSeed=fract(vec3(dot(root,vec2(.338,.598)),dot(root,vec2(.717,.427)),dot(root,vec2(.698,.145))));
    `)
    if(outer){
      s.fragmentShader=locals+'uniform sampler2D cork;\n'+s.fragmentShader.replace('#include <map_fragment>',limb)
      return
    }
    s.fragmentShader=locals+strip+s.fragmentShader
      .replace('#include <map_fragment>',shade)
      .replace('#include <normal_fragment_maps>',`
        normal=normalize(normal+mat3(viewMatrix)*woodSlope*(1.71+.753*closeup));
      `)
  }
  return material
}
