import {depthGLSL} from './contact'

// Store lens focus in diopters. A median of five central samples keeps a
// stray leaf from pulling focus off a portrait. Smooth the measurement on
// the GPU to avoid a synchronous readback on every camera tick.
export const focusMeter=/* glsl */`
  ${depthGLSL}
  uniform sampler2D uLastFocus;
  uniform float uAdapt;
  float meter(vec2 cell){
    float z=distanceZ(textureLod(uDepth,vec2(.5)+cell,0.).r);
    return 1./clamp(z,.83,200.);
  }
  void main(){
    float a=meter(vec2(0.)), b=meter(vec2(-.022,.007));
    float c=meter(vec2(.021,-.008)), d=meter(vec2(.004,.028));
    float e=meter(vec2(-.005,-.029));
    float lo=min(min(a,b),min(c,d));
    float hi=max(max(a,b),max(c,d));
    float l=min(max(a,b),max(c,d));
    float m=max(min(a,b),min(c,d));
    float result=clamp(e,min(l,m),max(l,m));
    float current=texture2D(uLastFocus,vec2(.5)).r;
    if(uAdapt>=1.)current=result;
    gl_FragColor=vec4(mix(current,result,uAdapt),lo,hi,1.);
  }
`
export const aperture=/* glsl */`
  uniform sampler2D uFocus;
  uniform vec2 uIris; // near-ground canopy immersion, lens aperture radius
  vec3 resolveLens(vec2 uv,vec3 c,float z) {
    float focus=textureLod(uFocus,vec2(.5),0.).r;
    float pivot=1./max(.42,z);
    float radius=min(.014,abs(pivot-focus)*uIris.y);
    float amount=smoothstep(.43,1.31,radius/uTexel.y);
    if(amount<.001)return c;
    vec2 stepSize=vec2(uTexel.x/uTexel.y,1.)*radius;
    vec3 sum=c;
    float weight=1.;
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 axis=vec2(cos(jitter),sin(jitter));
    #ifdef CITY_HIGH
      const int taps=22;
    #else
      const int taps=11;
    #endif
    for(int j=0;j<taps;j++){
      float r=sqrt((float(j)+.65)/float(taps));
      axis=mat2(-.737369,.67549,-.67549,-.737369)*axis;
      vec2 tap=uv+axis*r*stepSize;
      float other=1./max(.42,distanceZ(textureLod(uDepth,tap,0.).r));
      float disc=abs(other-focus)*uIris.y;
      float nearer=smoothstep(.004,.05,other-pivot);
      float cover=smoothstep(r*.61,r*1.21+.01,disc/radius);
      float w=mix(1.,cover,nearer);
      vec3 rgb=textureLod(uCity,tap,0.).rgb;
      w*=1.+.54*smoothstep(.49,2.31,luminance(rgb));
      sum+=rgb*w;
      weight+=w;
    }
    return mix(c,sum/weight,amount);
  }
`
