import { MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, Vector4 } from 'three'
import type { facadeMaterials } from './material'
import { PER_ROW, TEXELS } from './sections'

const vertex = /* glsl */ `
uniform highp sampler2D fSections;
attribute vec4 iOrigin, iAxis;
attribute vec2 aGuide, iJoint;
attribute vec3 iFade;
uniform vec4 tObserver;
varying vec3 tRange;
flat out vec2 tEnvelope;
#ifdef TRIM_COLOR
  attribute vec4 aFinish;
  varying vec4 tFinish;
  varying vec3 tUV;
#endif
`
const transform = /* glsl */ `
  int tId=int(iOrigin.w);
  ivec2 address=ivec2((tId % ${PER_ROW}) * ${TEXELS},tId / ${PER_ROW});
  vec4 r0=texelFetch(fSections,address,0);
  vec4 r1=texelFetchOffset(fSections,address,0,ivec2(1,0));
  vec4 r2=texelFetchOffset(fSections,address,0,ivec2(2,0));
  vec4 state=texelFetchOffset(fSections,address,0,ivec2(3,0));
  vec4 building=texelFetchOffset(fSections,address,0,ivec2(4,0));
  vec3 along=vec3(iAxis.x,.0,iAxis.y);
  mat3 basis=mat3(along,vec3(.0,1.,.0),vec3(iAxis.y,.0,-iAxis.x));
  // The tower template uses the same program in all three passes. Its
  // instance guide is signed projection (negative for a pier), then the
  // setback of each arris from the inner edge of the splayed return.
  bool tower=iFade.z>1.5;
  bool upright=aGuide.x<.0;
  vec3 local=position+vec3(aGuide*iAxis.zw,.0);
  float join=aGuide.x<.0?iJoint.x:iJoint.y;
  if(tower){
    vec2 taper=upright?vec2(aGuide.y,.0):vec2(.0,aGuide.y);
    local.xy=position.xy*(iAxis.zw-2.*taper*position.z);
    local.y+=.5*iAxis.w;
    local.z=mix(-.04,abs(aGuide.x),position.z);
    join=position.x<.0?iJoint.x:iJoint.y;
  }
  // Use the unprojected wall for the distance field. Corresponding corners
  // on adjacent runs share one coverage, even across a very long cornice.
  // The shadow camera must use the same observer as the colour camera.
  vec3 delta=iOrigin.xyz-tObserver.xyz;
  float back=-dot(delta,basis[2]);
  float station=tower?position.x*iAxis.z:aGuide.x*iAxis.z;
  tRange=(delta+along*station+vec3(.0,local.y,.0))
    /max(.001,iFade.x*tObserver.w);
  tEnvelope=vec2(iFade.y,smoothstep(tower?-3.-.055*length(delta):-1.15,.25,back));
  local.x+=join*local.z;
  vec4 rest=vec4(iOrigin.xyz+basis*local,1.);
  // Drop the entire fitting on separation, never just the vertices at
  // the broken seam. The three passes use exactly the same condition.
  // Vertical runs (including a fire escape) share a failure threshold.
  float resilience=fract(dot(iOrigin.xz,vec2(.2317,.3813)));
  bool attached=building.w<.5 && state.x>.22+.29*resilience;
  vec3 tPosition=attached?vec3(dot(r0,rest),dot(r1,rest),dot(r2,rest)):vec3(0.);
  #ifdef TRIM_COLOR
    float aging=fract(building.z*84.72);
    float tint=.74+aging*.39;
    float ash=smoothstep(.08,.8,state.y+1.-state.x);
    tFinish=vec4(aFinish.rgb*tint*(1.-.84*ash),aFinish.w*(1.-ash));
    tUV.xy=vec2(dot(rest.xyz,along)+local.z*.59,rest.y+local.z*.82)*.5+aging*4.;
    // Carry the same block joints around each step in a continuous profile.
    tUV.z=iFade.z*(aGuide.x+.5)*max(1.,floor(iAxis.z/1.44+.5));
    if(tower){
      // A deeper return collects less skylight at its root. Keep joint
      // courses continuous across successive section-owned pier lengths.
      tFinish.rgb*=(.53+.47*position.z)*(1.+.27*min(.0,normal.y));
      tUV=vec3(dot(rest.xyz,along)+local.z*.73,rest.y+local.z*.43,-iFade.z);
    }
  #endif
`

// Blend radiance over the existing opaque facade. A shadow map only stores
// depth, so it uses a fixed coverage test shared by all overlapping profiles.
const fade = /* glsl */ `
  varying vec3 tRange;
  flat in vec2 tEnvelope;
  void main() {
    float tCoverage=(1.-smoothstep(tEnvelope.x,1.,length(tRange)))*tEnvelope.y;
    #ifdef TRIM_COLOR
      if(tCoverage<=.002)discard;
    #else
      if(tCoverage<1.){
        vec2 pixel=floor(gl_FragCoord.xy);
        float threshold=fract(52.982*fract(dot(pixel,vec2(.06711056,.00583715))));
        if(tCoverage<=threshold)discard;
      }
    #endif
`
export function trimMaterials(uniforms: ReturnType<typeof facadeMaterials>['uniforms']) {
  const observer={value:new Vector4(0,0,0,1)}
  const standard=new MeshStandardMaterial({roughness:.76,transparent:true,depthWrite:true})
  const depth=new MeshDepthMaterial(), distance=new MeshDistanceMaterial()
  standard.name='Architectural metalwork and carved stone'
  for(const m of [standard, depth, distance]){
    const colour=m===standard
    m.customProgramCacheKey=()=>'facade-relief-'+m.type
    m.onBeforeCompile=shader=>{
      shader.uniforms.fSections=uniforms.fSections
      shader.uniforms.tObserver=observer
      shader.vertexShader=shader.vertexShader
        .replace('void main() {',(colour?'#define TRIM_COLOR\n':'')+vertex+'\nvoid main() {\n'+transform)
        .replace('#include <begin_vertex>', 'vec3 transformed = tPosition;')
      shader.fragmentShader=shader.fragmentShader.replace('void main() {',(colour?'#define TRIM_COLOR\n':'')+fade)
      if(!colour)return
      shader.uniforms.fMasonry=uniforms.fMasonry
      shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>', `
        vec3 adjusted=normal-vec3(.0,.0,join*normal.x);
        if(tower)adjusted.z+=(upright?abs(normal.x):abs(normal.y))*aGuide.y/(abs(aGuide.x)+.04);
        vec3 objectNormal = normalize(transpose(mat3(cross(r1.xyz,r2.xyz),cross(r2.xyz,r0.xyz),
                                                    cross(r0.xyz,r1.xyz))) * basis * adjusted);
      `)
      shader.fragmentShader=shader.fragmentShader.replace('void main() {', `
        varying vec4 tFinish;
        varying vec3 tUV;
        uniform highp sampler2DArray fMasonry;
        void main() {
      `).replace('#include <normal_fragment_maps>',`
        vec3 grit=texture(fMasonry,vec3(tUV.xy,.0)).rgb;
        float dirt=clamp(1.33-grit.g,.0,1.);
        diffuseColor.rgb=tFinish.rgb*(.54+.75*grit)*(.98-.22*dirt);
        diffuseColor.a=tCoverage;
        metalnessFactor=max(.0,tFinish.a);
        roughnessFactor=mix(.79,.24,metalnessFactor)+.12*(dirt-.5);
        if(tUV.z < -1.5){
          // Unitised panels and louvred mechanical floors. Integrate the
          // narrow reveals away before their pitch falls below a pixel.
          bool screen=tUV.z < -2.5;
          vec2 course=tUV.xy/(screen?vec2(2.1,.185):vec2(1.74,1.12));
          vec2 width=max(fwidth(course),vec2(.0001));
          vec2 joint=abs(fract(course+.5)-.5);
          vec2 seam=clamp(.5+((screen?vec2(.026,.14):vec2(.007,.006))-joint)/width,.0,1.);
          vec2 resolved=1.-smoothstep(vec2(.09),vec2(.47),width);
          float relief=dot(seam*resolved,screen?vec2(.54,.63):vec2(.36,.28));
          if(screen){
            float blade=1.-smoothstep(.12,.54,abs(fract(course.y)-.71));
            relief-=(blade-.44)*.86*resolved.y;
          }
          diffuseColor.rgb*=max(.17,1.-relief);
          roughnessFactor=clamp(roughnessFactor+.22*relief,.17,.93);
        }
        float footprint=max(.0001,fwidth(tUV.z));
        if(tUV.z>0. && footprint<.033 && tFinish.a<.1){
          float joint=abs(fract(tUV.z+.5)-.5);
          float seam=clamp(.5+(.005-joint)/footprint,.0,1.)*min(1.,.01/footprint);
          float wash=1.-smoothstep(.006,.056,joint);
          float stone=fract(floor(tUV.z)*.618+.19)-.5;
          float resolved=1.-smoothstep(.012,.033,footprint);
          diffuseColor.rgb*=1.+resolved*(stone*.097-seam*.53-wash*.12);
        }
        if(tFinish.a<-.5) {
          float louver=fract(tUV.y*31.);
          float groove=smoothstep(.0,.18,louver)*(1.-smoothstep(.26,.93,louver));
          diffuseColor.rgb*=.65+.84*groove;
        }
      `).replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        reflectedLight.indirectDiffuse*=.70;
        reflectedLight.indirectSpecular*=.73;
      `)
    }
  }
  return {standard,depth,distance,observer:observer.value,dispose(){standard.dispose();depth.dispose();distance.dispose()}}
}
