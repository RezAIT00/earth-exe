import {
  CustomBlending, MeshDepthMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor,
  RGBADepthPacking, SrcAlphaFactor, Vector2,
} from 'three'
import { Part, Show, Finish as F, axle, bb, wheel, rear, front, crank } from './builder'

// Both levels use the same shader. Options are 0 plain city, 1 drop bar,
// 2 moving commuter, 3 basket, 4 pannier and 5 both accessories.
const vertex = `
attribute vec3 fitting;
attribute vec4 drive;
attribute vec3 lacquer;
attribute vec3 mount;
varying vec4 vBike;
varying vec4 vTrim;
`
const move = `
  float part=fitting.x, option=fitting.y, kind=drive.z;
  bool road=kind==1., moving=kind==2.;
  bool cradle=option==${Show.Cradle}.;
  mat2 unroll=mat2(instanceMatrix[1].y,-instanceMatrix[0].y,instanceMatrix[0].y,instanceMatrix[1].y);
  bool includePart = option==0.
    || (option==${Show.City}. && !road)
    || (option==${Show.Road}. && road)
    || (option==${Show.Park}. && !moving)
    || (option==${Show.Ride}. && moving)
    || (option==${Show.Basket}. && (kind==3. || kind==5.))
    || (option==${Show.Pannier}. && kind>=4.)
    || (cradle && mount.z>.5);
  bool rolling = part==${Part.Back}. || part==${Part.Front}.;
  float angle = rolling ? drive.x : drive.y;
  vec2 center = rolling ? vec2(${wheel},part==1.?${rear}:${front}) : vec2(${axle},${bb});
  mat2 turn=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
  vBike=vec4(position,fitting.z);
  vTrim=vec4(lacquer,drive.w);
`
const rigid = `
  if(part>0. && part<=${Part.Crank}.) transformed.yz=center+turn*(transformed.yz-center);
  if(part>=${Part.LeftPedal}.) {
    float arm=part==${Part.LeftPedal}.?${crank}:-${crank};
    transformed.yz+=turn*vec2(arm,0.)-vec2(arm,0.);
  }
  if(cradle) {
    transformed.xz+=mount.xy;
    transformed.xy=unroll*transformed.xy;
  }
  if(!includePart)transformed=vec3(0.);
`
const patch = `
  if(fitting.z==${F.Shade}.) {
    if(instanceMatrix[1].y<.89 || drive.w>=.29) transformed=vec3(0.);
    else transformed.y=(.006-transformed.x*instanceMatrix[0].y)/instanceMatrix[1].y;
  }
`
const contact = `
  if(surface==${F.Shade}.) {
    vec2 d=localPoint.xz;
    float dz=min(abs(d.y-${front}),abs(d.y-(${rear})));
    float tyre=max(0.,1.-d.x*d.x*102.-dz*dz*35.);
    float frame=max(0.,1.-d.x*d.x*9.6-d.y*d.y*1.3);
    float alpha=tyre*tyre*.72+frame*frame*.31;
    if(alpha<.015)discard;
    gl_FragColor.a=alpha;
  }
`
// Object-space tooling and wear stay attached to a wheel as it rotates.
const fragment = `
  float surface=vBike.w;
  vec3 localPoint=vBike.xyz;
  float wet=conditions.x, dusk=conditions.y;
  float gloss=.42;
  float metal=.54;
  float highlight=0.;
  float size=length(fwidth(localPoint));
  float detail=1.-smoothstep(.0017,.011,size);
  vec3 grain=fract(floor(localPoint*620.)*vec3(.1031,.103,.0973));
  grain+=dot(grain,grain.yzx+33.33);
  float pore=fract((grain.x+grain.y)*grain.z);
  if(surface==${F.Chrome}.){ gloss=.26; metal=.84; }
  if(surface==${F.Enamel}.) {
    float chip=smoothstep(.984,.999,pore)*detail;
    diffuseColor.rgb*=mix(vTrim.rgb,vec3(.225,.182,.129),chip);
    metal=.36+.32*chip;
    gloss=.23+.34*chip;
  }
  if(surface==${F.Tyre}.) {
    float a=atan(localPoint.z-(localPoint.z>0.?${front}:${rear}),localPoint.y-${wheel});
    float groove=abs(fract(a*20.372+abs(localPoint.x)*54.)-.5);
    diffuseColor.rgb*=1.+detail*(.22*pore-.55*smoothstep(.38,.48,groove));
    metal=.02;gloss=.86;
  }
  if(surface>=${F.Hide}.) { metal=.06;gloss=surface==${F.Hide}.?.49:.73; }
  if(surface==${F.Sidewall}.) {
    diffuseColor.rgb*=mix(vec3(.59),vec3(2.18,1.76,1.23),smoothstep(.14,.45,vTrim.r));
  }
  if(surface==${F.Weave}.) {
    float yarn=sin(localPoint.y*1310.)*sin(localPoint.z*969.);
    diffuseColor.rgb*=1.+.18*yarn*detail;
  }
  if(surface==${F.White}.||surface==${F.Red}.||surface==${F.Amber}.) {
    highlight=(surface==${F.White}.?2.4:surface==${F.Red}.?1.5:.18)*dusk+.06;
    gloss=.22;
  }
  float grime=1.-smoothstep(.09,.6,localPoint.y);
  diffuseColor.rgb*=1.+(pore-.5)*detail*.19;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.083,.068,.054),grime*(.06+.08*pore*detail));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.024,.019,.016),vTrim.w);
  gloss=mix(gloss,.196,wet*.61)+.14*grime+.28*vTrim.w;
`

export function surfaces() {
  const conditions=new Vector2()
  // Geometry stays in the opaque pass. Only the two ground contact triangles
  // fade out, reusing the bicycle draw and preserving the destination alpha.
  const paint=new MeshStandardMaterial({vertexColors:true,metalness:1,roughness:1,
    blending:CustomBlending,blendSrc:SrcAlphaFactor,blendDst:OneMinusSrcAlphaFactor,
    blendSrcAlpha:OneFactor,blendDstAlpha:OneMinusSrcAlphaFactor})
  const depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking})
  for(const material of [paint,depth]) {
    material.customProgramCacheKey=()=> 'cycling/frame-v1'
    material.onBeforeCompile=shader=>{
      shader.vertexShader=vertex+shader.vertexShader
        .replace('void main() {','void main() {'+move)
        .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
          if(part>0. && part<=${Part.Crank}.)objectNormal.yz=turn*objectNormal.yz;
          if(cradle)objectNormal.xy=unroll*objectNormal.xy;`)
        .replace('#include <begin_vertex>','#include <begin_vertex>\n'+rigid+
          (material===paint?patch:`if(fitting.z==${F.Shade}.)transformed=vec3(0.);`))
      if(material===paint) {
        shader.uniforms.conditions={value:conditions}
        shader.fragmentShader='varying vec4 vBike; varying vec4 vTrim; uniform vec2 conditions;\n'+shader.fragmentShader
          .replace('#include <color_fragment>','#include <color_fragment>\n'+fragment)
          .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(gloss,.16,.95);')
          .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=metal;')
          .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*highlight*(1.-vTrim.w);')
          .replace('#include <opaque_fragment>','#include <opaque_fragment>\n'+contact)
      }
    }
  }
  return {paint,depth,conditions}
}
