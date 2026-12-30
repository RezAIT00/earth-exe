import { MeshDepthMaterial, RGBADepthPacking } from 'three'

// The frond surface carries distance along its rachis (x) and signed
// distance from that rib (y). All three passes use the same silhouette.
export const palmMask=/* glsl */`
  // Both sides of the folding sun shades share an open diamond weave.
  // Switch to its average coverage when a diamond fits inside one pixel.
  float lattice(vec2 uv){
    vec2 d=vec2(uv.x+uv.y,uv.x-uv.y);
    vec2 edge=abs(fract(d)-.5);
    float strand=min(edge.x,edge.y);
    float unresolved=smoothstep(.31,.87,length(fwidth(d)));
    if(strand>.092+unresolved*.409)discard;
    return mix((1.-smoothstep(.013,.089,strand))*.79+.21,.39,unresolved);
  }
  vec3 splitLeaf(vec2 uv) {
    float v=abs(uv.y), u=uv.x;
    float pitch=u*49.5-v*(4.9+2.57*u)+v*v*.71;
    pitch+=.33*sin(pitch*2.06+.23)+.126*cos(pitch*1.31);
    float id=floor(pitch)+step(0.,uv.y)*77.;
    float q=fract((id+.713)*.1031);
    q=fract(q*(q+33.33)*(q+q+.31));
    float aa=min(1.,fwidth(pitch));
    float farFade=smoothstep(.47,1.,aa);
    float tip=.49+.51*q;
    float finger=abs(fract(pitch)-.5);
    float edge=.454-.31*v*v+.102*(q-.5);
    float slit=1.-smoothstep(.86,1.,u);
    float opaque=smoothstep(.021,.049,v);
    float width=mix(1.,edge,opaque*slit);
    float clipping=max(finger-width,v-mix(tip,.843,farFade));
    float cut=mix(clipping,v-.743,farFade);
    if(cut>0.)discard;
    return vec3(mix(q,.48,farFade),mix(finger,.22,farFade),1.-opaque);
  }
`

export function landmarkDepth(shadow:boolean,palms:boolean){
  const m=new MeshDepthMaterial({colorWrite:shadow,depthPacking:RGBADepthPacking})
  if(!palms)return m
  m.customProgramCacheKey=()=> 'pinnate-3'
  m.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 panels; varying vec3 frond;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nfrond=panels.xyz;')
    shader.fragmentShader='varying vec3 frond;\n'+palmMask+shader.fragmentShader.replace('void main() {',
      'void main() {\n if(abs(frond.z-41.)<.5)splitLeaf(frond.xy);else if(abs(frond.z-43.)<.5)lattice(frond.xy);')
  }
  return m
}
