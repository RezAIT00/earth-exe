import { airPathGLSL } from '../../../core/air'

// The column occupies a sheared volume in vent coordinates. Integrate the
// visible chord from the camera, including views from inside or above it.
export const columnVertex=/*glsl*/`
varying vec3 eyeLocal, rayLocal;
varying float depthAtBack;
void main(){
  vec3 rel=cameraPosition-modelMatrix[3].xyz;
  eyeLocal=(rel*mat3(modelMatrix))/vec3(dot(modelMatrix[0].xyz,modelMatrix[0].xyz),radius*radius,radius*radius);
  vec3 p=position+vec3(0.,1.08,0.);
  p.xz+=lean*p.y;
  p.y+=lake;
  rayLocal=p-eyeLocal;
  vec4 mvPosition=modelViewMatrix*vec4(p,1.);
  depthAtBack=-mvPosition.z;
`

export const columnFragment=/*glsl*/`
varying vec3 eyeLocal, rayLocal;
varying float depthAtBack;
uniform mat4 projectionMatrix;
uniform int samples;

vec4 turbulence(vec3 p) {
  return textureLod(field,p,0.)-.5;
}
void main(){
  float rayLength=length(rayLocal);
  vec3 rd=rayLocal/rayLength;
  vec3 origin=eyeLocal-vec3(0.,lake,0.);
  // Looking straight down the entire hot column would completely occlude
  // the play area. Thin the ash gradually as the camera moves overhead.
  float overhead=smoothstep(.71,.984,origin.y/max(.001,length(origin)));
  origin.xz-=origin.y*lean;
  vec3 ray=rd;
  ray.xz-=rd.y*lean;
  float top=min(2.14,.08+max(0.,age-.39)*.339);
  float bottom=.44*smoothstep(16.9,19.,age);
  vec2 ends=(vec2(bottom,top)-origin.y)/(abs(ray.y)<.00001 ? .00001 : ray.y);
  float nearT=max(0.,min(ends.x,ends.y)), farT=min(rayLength,max(ends.x,ends.y));
  if(nearT>=farT) discard;

  // Clip again against the broadest possible section of the column along
  // this ray. Most rays near the throat miss the ash entirely.
  float cap=min(.99,.30+.385*min(top,origin.y+max(nearT*ray.y,farT*ray.y)));
  float a=max(.000001,dot(ray.xz,ray.xz));
  float b=dot(origin.xz,ray.xz);
  float c=dot(origin.xz,origin.xz)-cap*cap;
  float discriminant=b*b-a*c;
  if(discriminant<=0.) discard;
  float chord=sqrt(discriminant);
  nearT=max(nearT,(-b-chord)/a);
  farT=min(farT,(-b+chord)/a);
  if(nearT>=farT) discard;

  // Fixed sub-pixel offset avoids terracing and doesn't fizzle on pause.
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float ds=(farT-nearT)/float(samples);
  float t=nearT+ds*(.423+.154*jitter);
  float transmission=1., weighted=0.;
  vec3 color=vec3(0.);
  float clock=age*(.81+.19*motion);
  float life=smoothstep(.28,1.,age)*(1.-smoothstep(13.8,19.,age));
  float sunPower=day*(1.-.79*storm);
  vec3 ambient=mix(vec3(.002,.003,.008),vec3(.036,.031,.028),day);
  vec3 key=mix(vec3(.016,.019,.032),vec3(.48,.423,.367),sunPower);
  for(int i=0;i<32;i++){
    if(i>=samples || transmission<.012) break;
    vec3 q=origin+t*ray;
    float h=q.y;
    float crown=smoothstep(.61,1.68,h)*smoothstep(top-.81,top-.29,h);
    float width=.128+.129*h+.031*h*h+.093*crown;
    float lag=clock-3.96*h;
    vec2 axis=vec2(sin(1.45*lag+phase),cos(1.07*lag-.9*phase));
    q.xz-=width*.214*axis;
    float radial=length(q.xz)/width;
    if(radial<1.78) {
      // The faster core overturns into cooler lobes at the outside. The
      // pressure field and entrained fine ash have different rise speeds.
      float roll=h*1.34-clock*.392+.081*radial*radial;
      vec3 p=vec3(q.xz*(.49/width),roll)+phase;
      vec4 lobe=turbulence(p*.73);
      vec4 soot=turbulence(p*1.51+.31*lobe.rgb+vec3(0.,0.,-.057*clock));
      float curl=1.45*lobe.r+.81*soot.g+.38*lobe.a;
      #ifndef VENT_LOW
        vec4 fine=turbulence(p.zxy*3.31+.26*soot.rgb);
        curl+=.49*fine.a;
      #endif
      float skin=.91-radial+curl;
      float foot=smoothstep(bottom-.026,bottom+.18,h+.049*curl);
      // A turbulent, incandescent jet at the vent broadens into colder
      // billows. The dense core dissipates before the plume separates.
      float core=1.-smoothstep(.20,.66,radial);
      float throat=core*smoothstep(.0,.038,h)*(1.-smoothstep(.15,.55,h));
      float fade=1.-smoothstep(top-.55,top-.17,h-.37*curl);
      float density=max(smoothstep(-.017,.29,skin)*foot,.36*throat)*fade;
      density*=mix(.043,1.,smoothstep(.002,.18,life));
      density*=1.-smoothstep(1.32,1.77,radial);
      density*=1.-smoothstep(.87,.99,length(origin.xz+t*ray.xz));
      density*=1.-smoothstep(top-.15,top,h);
      float opacity=1.-exp(-density*life*ds*(11.8+9.1/(.07+width))*(1.-.89*overhead));

      // Short march toward the key light, plus extinction through the
      // broad core. Near the vent, hot down-facing smoke glows from below.
      vec4 neighbor=turbulence(p*.73+.124*sun.xzy);
      float light=sat(.29+.39*dot(sun.xz,q.xz)/width+1.35*(lobe.r-neighbor.r)
                 +.58*soot.r+.26*sun.y-.32*skin);
      float edge=(1.-density)*(.19-.12*dot(rd,sun));
      vec3 ash=ambient*(.72+1.07*lobe.g)+key*(light*light+.21*edge);
      float furnace=exp(-5.85*h)*(.64+1.24*soot.b+1.39*lobe.a+.64*throat)*life;
      ash+=vec3(2.74,.22,.012)*max(0.,furnace)*(.86+.20*motion*sin(lag*4.3));
      float weight=opacity*transmission;
      weighted+=t*weight;
      color+=ash*weight;
      transmission*=1.-opacity;
    }
    t+=ds;
  }
  float alpha=1.-transmission;
  if(alpha<.003) discard;
  float dist=depthAtBack*weighted/(rayLength*alpha);
  gl_FragDepth=.5*(1.-projectionMatrix[2].z+projectionMatrix[3].z/max(.001,dist));
  vec3 ashColor=color/alpha;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float optical=fogDensity*${airPathGLSL('dist')};
      float aerial=1.-exp(-optical*optical);
    #else
      float aerial=smoothstep(fogNear,fogFar,dist);
    #endif
    ashColor=mix(ashColor,fogColor,aerial);
  #endif
  gl_FragColor=vec4(ashColor,alpha*(1.-.67*overhead));
`
