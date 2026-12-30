// The city already has one shadowed directional light. Reuse its linear
// radiance and a hardware-filtered visibility sample, including under trees.
const vertex = /* glsl */ `
#include <fog_pars_vertex>
uniform vec2 wind;
uniform float seconds;
uniform vec4 fittings[3];
varying vec3 eye;
varying vec3 streetGlow;
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
  varying vec3 sunCoord;
#endif
void projectWater(vec3 pos) {
  eye = cameraPosition-pos;
  streetGlow=vec3(0.);
  if(fittings[0].z>0.) {
    for (int i=0;i<3;i++){
      vec4 lamp=fittings[i];
      vec3 delta=vec3(lamp.x,7.51,lamp.y)-pos;
      float d2=dot(delta,delta);
      float cone=smoothstep(-.08,.7,delta.y*inversesqrt(d2+.14));
      vec3 hue=mix(vec3(.84,.935,1.),vec3(1.,.459,.139),lamp.w);
      streetGlow+=hue*lamp.z*(.16+.84*cone)*(1.-smoothstep(105.,313.,d2))*6.8/(8.+d2);
    }
  }
  #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
    sunCoord = (directionalShadowMatrix[0]*vec4(pos+vec3(0.,.048,0.),1.)).xyz;
  #endif
  vec4 mvPosition = viewMatrix*vec4(pos,1.);
  gl_Position = projectionMatrix*mvPosition;
  #include <fog_vertex>
}
`

const fragment = /* glsl */ `
#include <fog_pars_fragment>
uniform float seconds;
uniform sampler2D foam;
uniform vec3 sun;
uniform vec2 weather;
varying vec3 eye;
varying vec3 streetGlow;
#if NUM_DIR_LIGHTS > 0
  struct DirectionalLight { vec3 direction; vec3 color; };
  uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
#endif
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
  varying vec3 sunCoord;
#endif
vec3 directLight(){
  float vis=1.;
  #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
    if(all(lessThan(abs(sunCoord-.5),vec3(.5))))
      vis=texture(directionalShadowMap[0],sunCoord-vec3(0.,0.,.000005));
  #endif
  #if NUM_DIR_LIGHTS > 0
    return directionalLights[0].color*vis;
  #else
    return vec3(5.9,4.8,3.8)*vis*weather.x;
  #endif
}
vec3 sky(){
  return streetGlow+mix(vec3(.018,.031,.058),mix(vec3(.31,.453,.607),vec3(.153,.208,.263),weather.y),weather.x);
}
void writeWater(vec3 rgb,float opacity) {
  if(opacity<.003) discard;
  gl_FragColor=vec4(rgb,min(1.,opacity));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

// Rings of the coherent core travel along a climbing jet. With downstream
// distance, Kelvin-Helmholtz breakup tears the outside into curving ligaments.
export const jetVertex = vertex + /* glsl */ `
attribute vec4 socket;
attribute vec4 velocity;
attribute vec4 column;
varying vec4 tube;
varying vec3 nWorld;
void main() {
  float seed = socket.w, width = column.x;
  float t = position.y*min(column.y,velocity.w);
  float f = t/max(.01,velocity.w);
  vec3 dir = velocity.xyz;
  float k=(1.-exp(-.13*t))/.13;
  vec3 c = socket.xyz+dir*k+(vec3(wind.x,-9.81/.13,wind.y))*(t-k);
  vec3 tangent = normalize(dir*exp(-.13*t)+vec3(wind.x*.13,-9.81,wind.y*.13)*k);
  vec3 u = normalize(cross(tangent,vec3(.0,.0,1.)));
  vec3 v = cross(u,tangent);
  float flow = t-seconds+seed*91.;
  float a = f*2.3+sin(seed*34.)+.23*sin(21.*flow);
  vec2 d = mat2(cos(a),sin(a),-sin(a),cos(a))*position.xz;
  vec3 outward = u*d.x+v*d.y;
  float lump = sin(43.*flow+4.2*d.x)*cos(25.*flow+6.*d.y);
  float r=width*(1.+f*(3.8+1.74*sin(23.*flow)+2.13*lump)+.16*lump);
  c += width*f*1.38*(u*sin(34.*flow)+v*cos(25.*flow));
  tube=vec4(uv.x,flow,f,column.z);
  nWorld=outward;
  projectWater(c+r*outward);
}
`

export const jetFragment = fragment + /* glsl */ `
varying vec4 tube;
varying vec3 nWorld;
void main(){
  float f=tube.z;
  vec2 uv=vec2(tube.x*2.,tube.y*3.1);
  vec4 folds=texture2D(foam,uv);
  vec4 detail=texture2D(foam,uv*4.+.13*folds.rg);
  vec4 grains=texture2D(foam,uv*13.+detail.rg*.21);
  float erosion=.63*folds.r+.24*detail.g+.13*grains.b;
  float dense=smoothstep(.18+.38*f,.43+.37*f,erosion);
  float lacing=smoothstep(.39,.74,detail.g+.46*grains.a);
  float opacity=tube.w*(.22+.78*dense)*(1.-smoothstep(.26,1.,f))*(.56+.42*lacing);
  vec3 V=normalize(eye);
  vec3 N=normalize(nWorld+vec3(folds.rg-.5,detail.g-.5)*2.73);
  float fresnel=pow(1.-abs(dot(N,V)),3.);
  float sparkle=pow(max(0.,dot(reflect(-V,N),sun)),51.);
  float diffuse=.11+.89*smoothstep(-.7,1.,dot(N,sun));
  float air=smoothstep(.32,.69,.36*folds.r+.38*detail.g+.23*grains.g+.21*f);
  vec3 key=directLight();
  float mirror=smoothstep(-.08,.25,reflect(-V,N).y);
  vec3 rgb=sky()*(.06+.54*air+.51*mirror+.32*fresnel)+key*(.11*air*diffuse+.082*lacing+1.73*sparkle);
  writeWater(rgb,opacity*smoothstep(.14,.56,length(eye)));
}
`

export const sprayVertex = vertex + /* glsl */ `
attribute vec4 parcel;
attribute vec4 motion;
attribute vec4 state;
varying vec2 p;
varying vec4 info;
void main(){
  vec3 center=parcel.xyz;
  vec2 speed=(mat3(viewMatrix)*motion.xyz).xy;
  float l=length(speed);
  vec2 up=l>.0001 ? speed/l : vec2(0.,1.);
  float r=parcel.w;
  float kind=state.x;
  float d=length(center-cameraPosition);
  p=position.xy;
  vec2 q=p*r;
  info=state;
  info.z*=smoothstep(.19,.67+2.15*r,d);
  vec3 delta;
  if(kind>3.5){
    // Upright sheets in the first few centimetres above a splash point.
    p.y=.5+.5*p.y;
    vec2 side=normalize(vec2(viewMatrix[0].x,viewMatrix[2].x));
    delta=vec3(q.x*side.x,p.y*motion.w*r,q.x*side.y);
  }else if(kind>2.5){
    delta=vec3(q.x,0.,-q.y);
  }else{
    float stretch=motion.w+min(2.,l*(kind<1.5?.006:.013)/r);
    float aspect=length(motion.xyz);
    q.y*=mix(1.,stretch,l/max(.04,aspect));
    vec2 plane=vec2(up.y,-up.x)*q.x+up*q.y;
    delta=vec3(dot(viewMatrix[0].xy,plane),dot(viewMatrix[1].xy,plane),dot(viewMatrix[2].xy,plane));
  }
  projectWater(center+delta);
}
`

export const sprayFragment = fragment + /* glsl */ `
varying vec2 p;
varying vec4 info;
void main(){
  float q=dot(p,p), kind=info.x, seed=info.y, age=info.w;
  if((kind<3.5 && q>1.) || info.z<.002) discard;
  vec3 V=normalize(eye);
  vec3 key=directLight();
  vec3 fill=sky();
  if(kind>3.5){
    float arc=(p.x+p.y*(seed-.5)*.87)/(.53+p.y*.62);
    vec4 fleck=texture2D(foam,vec2(.84*arc,.37*p.y-age*.38)+seed);
    float tip=.13+.46*fleck.r+.21*fleck.b+.25*fleck.a;
    float fan=(1.-smoothstep(.29,.98,abs(arc)))*(1.-smoothstep(.0,.27,p.y-tip+.13));
    float a=.058+.84*fleck.a+smoothstep(.39,.84,fleck.g)*.51;
    writeWater(fill*.76+key*(.085+.36*fleck.a),fan*info.z*a);
    return;
  }
  if(kind>2.5){
    vec3 rough=texture2D(foam,p*.29+seed).rgb-.5;
    float ring=length(p*vec2(.89+.21*seed,1.08))+.096*rough.r;
    float wave=1.-smoothstep(.013,.062+min(.17,fwidth(ring)),abs(ring-.74));
    float edge=smoothstep(.05,.42,rough.g+.28*rough.b+.16*dot(p,V.xz));
    vec3 rgb=fill*(.61+.41*rough.g)+key*(.074+.11*rough.r);
    writeWater(rgb,info.z*wave*(.16+.84*edge));
    return;
  }
  vec2 uv=vec2(seed,fract(seed*31.))+vec2(.42,.32)*p;
  vec4 field=texture2D(foam,uv+age*vec2(.13,-.19));
  vec4 grain=texture2D(foam,uv*1.57+.087*field.rg-age*vec2(.13,.54));
  float alpha=info.z*(1.-smoothstep(.25,1.,q));
  float back=max(0.,-dot(sun,V));
  float scatter=.075+.13*back*back;
  vec3 rgb;
  if(kind>1.5) {
    // Suspended fine droplets scatter strongly toward the light.
    alpha*=smoothstep(.14,.83,field.r*.76+grain.g*.47)*(1.-q);
    rgb=fill*.88+key*scatter;
  }else{
    float beads=field.a+.54*grain.a;
    float shine=smoothstep(.79,1.14,beads);
    float glints=smoothstep(.71,.96,grain.b+field.a*.32);
    if(kind>.5) {
      float bead=1.-smoothstep(.0004,.0043,q);
      alpha*=min(1.,beads*1.48+bead*.48);
      shine+=bead*max(0.,seed-.77);
    }else{
      vec4 streak=texture2D(foam,vec2(1.15,.14)*p+vec2(field.r*.04,seed-age*.31));
      float lace=.39*field.r+.21*grain.b+.19*field.g+.31*streak.g+.37*streak.a;
      alpha*=smoothstep(.37,.76,lace)*(.32+.63*field.r);
      shine+=.63*streak.a;
    }
    rgb=fill*(.43+.64*grain.r)+key*(scatter*(.41+.79*field.g)+.29*glints+.76*shine);
  }
  writeWater(rgb,alpha);
}
`

export const poolVertex = vertex + /* glsl */ `
attribute vec4 runoff;
attribute vec4 contact;
varying vec4 film;
varying vec4 fall;
void main(){
  film=runoff;
  fall=contact;
  projectWater(position);
}
`

export const poolFragment = fragment + /* glsl */ `
varying vec4 film;
varying vec4 fall;
void main(){
  vec2 p=film.xy;
  float age=fall.w;
  float width=film.z, wet=film.w;
  vec2 uv=p*.146;
  vec4 textureA=texture2D(foam,uv+fall.z);
  vec4 textureB=texture2D(foam,uv*3.56+.1*textureA.rg);
  float rough=(textureA.r-.5)*.86+(textureB.g-.5)*.48;
  // Foot of the jet, gutter flow along the curb, and a wider dark wetting
  // front under the rain of droplets. Let the wet edge advance independently.
  float base=length(vec2(p.x*.87,p.y*.66))-.81;
  float gutter=abs(width-.38+rough*.23)+.031*abs(p.x)-.51;
  gutter=max(gutter,.42*(abs(p.x+1.12)-min(5.23,age*1.38)));
  vec2 splash=p-fall.xy;
  float touchdown=length(splash*vec2(.72,.79))-min(2.11,max(0.,age-1.12)*1.44);
  float runoff=length(vec2(p.x-fall.x*.5,p.y-fall.y*.5)*vec2(.93,.49))-min(1.63,age*.93);
  float boundary=min(min(base,gutter),min(touchdown,runoff))+.83*rough+(1.-wet)*.82;
  float cover=wet*(1.-smoothstep(-.055,.11,boundary));
  if(cover<.004) discard;
  float pool=1.-smoothstep(-.73,-.13,boundary);
  vec4 wave=texture2D(foam,p*vec2(.31,.62)+seconds*vec2(.073,-.11));
  vec4 grain=texture2D(foam,p*1.67+wave.rg*.08+seconds*.11);
  vec2 slope=(wave.rg-.5)*.165+(grain.rg-.5)*.081;
  float pulse=sin(37.*length(splash)-seconds*21.+wave.g*4.);
  slope+=pulse*.082*exp(-.42*dot(splash,splash))*normalize(splash+vec2(.0001));
  vec3 N=normalize(vec3(slope.x,1.,slope.y));
  vec3 V=normalize(eye);
  vec3 reflected=reflect(-V,N);
  float fresnel=.024+.87*pow(1.-clamp(dot(V,N),0.,1.),4.);
  float spec=pow(max(0.,dot(reflected,sun)),206.);
  float ripple=pow(max(0.,dot(reflected,sun)),39.);
  vec3 key=directLight();
  vec3 rgb=sky()*(.042+pool*fresnel*(.41+.52*textureA.g));
  rgb+=key*pool*(1.35*spec+.136*ripple+.012*grain.a);
  writeWater(rgb,cover*(.36+pool*.37));
}
`
