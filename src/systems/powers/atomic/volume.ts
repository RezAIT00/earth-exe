import { airPathGLSL } from '../../../core/air'

// The small meshes only bound the integration. Reconstruct view depth from
// optical contributions so a foreground roof can occlude the gas behind it.
export const vertex = /* glsl */ `
uniform vec3 origin;
varying vec3 eye, sight;
#ifdef CLOUD_LAYER
  uniform vec4 uCell;
  uniform vec2 uStep;
#endif
void main() {
  eye = cameraPosition - origin;
  sight = (modelMatrix * vec4(position, 1.)).xyz - cameraPosition;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  #ifdef CLOUD_LAYER
    gl_Position.xy = gl_Position.xy*(uCell.zw*uStep)
      +gl_Position.w*((2.*uCell.xy+uCell.zw)*uStep-1.);
  #endif
}
`

export const medium = /* glsl */ `
uniform highp sampler3D flow;
uniform mat4 projectionMatrix;
uniform vec3 sun;
uniform float day, storm, seed, age, clockFlow, heatGain, quality;
varying vec3 eye, sight;
#include <fog_pars_fragment>
#ifdef CLOUD_LAYER
  uniform vec4 uCell;
  layout(location=1) out vec4 cloudDepth;
#endif
void clipCell(){
  #ifdef CLOUD_LAYER
    vec2 pixel=gl_FragCoord.xy-uCell.xy;
    if(any(lessThan(pixel,vec2(0.)))||any(greaterThanEqual(pixel,uCell.zw)))discard;
  #endif
}

float sq(float x) { return x*x; }
float clearEdge(float a, float b, float x) { return 1. - smoothstep(a,b,x); }
vec4 field(vec3 p) { return textureLod(flow,p,0.) - vec4(.5,.5,.5,.73); }
float dither() {
  return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
}

// Intersect the ray with a vertical cylinder, including cameras within it.
vec2 span(vec3 o, vec3 d, float r, float top) {
  float k = max(dot(d.xz,d.xz),1.e-9), b = dot(o.xz,d.xz);
  float disc = b*b - k*(dot(o.xz,o.xz) - r*r);
  if (disc < 0.) return vec2(1.,0.);
  vec2 ends = (-b + vec2(-1.,1.) * sqrt(disc)) / k;
  vec2 lid = (vec2(0.,top) - o.y) / (abs(d.y) < 1.e-7 ? 1.e-7 : d.y);
  return vec2(max(0.,max(ends.x,min(lid.x,lid.y))),min(ends.y,max(lid.x,lid.y)));
}

vec3 fillLight, keyLight;
void daylight(vec3 d) {
  float dusk = smoothstep(.095,.526,day)*clearEdge(.586,.94,day);
  float scatter = 1. + .72*pow(max(0.,dot(d,sun)),8.);
  fillLight = mix(vec3(.009,.016,.031),vec3(.112,.143,.182),day);
  keyLight = mix(vec3(.055,.088,.155),vec3(.84,.684,.474),smoothstep(.04,.84,day));
  keyLight = mix(keyLight,vec3(.76,.305,.135),.76*dusk);
  fillLight *= 1.-.35*storm;
  keyLight = mix(keyLight,vec3(.15,.183,.231)*(.17+.83*day),storm)*scatter;
}

vec3 radiance = vec3(0.);
float alpha = 0., weighted = 0., weight = 0.;
void absorb(vec3 rgb, float thickness, float distanceAlong) {
  float contribution = (1.-alpha)*(1.-exp(-thickness));
  float w = contribution*(1.-alpha);
  radiance += contribution*rgb;
  weighted += w*distanceAlong;
  weight += w;
  alpha += contribution;
}
void resolveVolume(vec3 d, float scale, float fade) {
  if (alpha*fade < .002) discard;
  float travel = scale*weighted/weight;
  float depth = max(.01,-(mat3(viewMatrix)*d).z*travel);
  #ifndef CLOUD_LAYER
    gl_FragDepth = .5*(1.-projectionMatrix[2].z+projectionMatrix[3].z/depth);
  #endif
  vec3 rgb = radiance/alpha;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float optical = ${airPathGLSL('depth')};
      float fog = 1.-exp(-sq(fogDensity*optical));
    #else
      float fog = smoothstep(fogNear,fogFar,depth);
    #endif
    rgb = mix(rgb,fogColor,fog);
  #endif
  gl_FragColor = vec4(rgb,alpha*fade*smoothstep(.5,12.,travel));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef CLOUD_LAYER
    gl_FragColor.rgb *= gl_FragColor.a;
    cloudDepth = vec4(depth*gl_FragColor.a,0.,0.,0.);
  #endif
}
`
