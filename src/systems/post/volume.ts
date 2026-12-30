import { depthGLSL } from './contact'

// Single scattering in the lowest few metres of the urban canopy. March in
// the directional light's texture space, through the actual holes in the
// branches. Integrate to the first opaque surface, even with an offscreen sun.
// Green carries the ray length so upsampling cannot light a foreground wall.
export const volumeFragment = /* glsl */`
  ${depthGLSL}
  uniform highp sampler2DShadow uSolarDepth;
  uniform mat4 uViewToSolar;
  uniform vec3 uViewSun;
  varying vec2 vUv;

  void main() {
    vec3 ray=vec3((vUv-.5)*vec2(textureSize(uDepth,0))*uPitch,-1.);
    float len=length(ray);
    float distanceToEnd=min(66.,distanceZ(textureLod(uDepth,vUv,0.).r)*len);
    vec3 direction=ray/len;
    vec3 a=uViewToSolar[3].xyz;
    vec3 slope=mat3(uViewToSolar)*direction;
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float total=0.;
    // Quadratic spacing favours the sharply defined rays near the lens.
    for(int i=0;i<SOLAR_STEPS;i++){
      float u=(float(i)+jitter)/float(SOLAR_STEPS);
      float t=distanceToEnd*u*(.38+.62*u);
      vec3 p=a+t*slope;
      vec2 margin=min(p.xy,1.-p.xy);
      float inMap=smoothstep(.003,.067,min(margin.x,margin.y));
      float sunlit=texture(uSolarDepth,vec3(p.xy,p.z-.000002));
      float visibility=mix(.54,sunlit,inMap);
      total+=visibility*(.38+1.24*u)*exp2(-t*.043);
    }
    float phase=max(0.,dot(direction,uViewSun));
    float lobe=1./(.075+1.-phase);
    float air=total*distanceToEnd/float(SOLAR_STEPS);
    gl_FragColor=vec4(air*(.00027+.00025*lobe+.000038*lobe*lobe),distanceToEnd,0.,1.);
  }
`

export const compositeVolume = /* glsl */`
  uniform sampler2D uBeams;
  uniform float uBeamWeight;
  float sunBeams(vec2 uv, float z){
    float eye=min(66.,z*length(vec3((uv-.5)*vec2(textureSize(uDepth,0))*uPitch,-1.)));
    vec2 delta=.59/vec2(textureSize(uBeams,0));
    vec2 a=textureLod(uBeams,uv,0.).rg;
    vec2 b=textureLod(uBeams,uv+delta,0.).rg;
    vec2 c=textureLod(uBeams,uv-delta,0.).rg;
    vec2 d=textureLod(uBeams,uv+vec2(delta.x,-delta.y),0.).rg;
    vec2 e=textureLod(uBeams,uv+vec2(-delta.x,delta.y),0.).rg;
    vec4 relative=vec4(b.g,c.g,d.g,e.g)/max(.32,eye);
    vec4 weight=1./(1.+5.*abs(relative-1.));
    float center=3./(1.+5.*abs(a.g/max(.32,eye)-1.));
    float response=(dot(weight,vec4(b.r,c.r,d.r,e.r))+a.r*center)/(dot(weight,vec4(1.))+center);
    return response*uBeamWeight*min(1.,eye/max(.25,a.g));
  }
`
