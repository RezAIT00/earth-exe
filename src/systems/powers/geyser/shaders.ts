const vertex = /* glsl */ `
#include <fog_pars_vertex>
uniform vec2 wind;
attribute vec4 origin;
attribute vec4 motion;
attribute vec4 state;
varying vec3 toEye;
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
  varying vec3 sunlight;
#endif
void projectPoint(vec3 world) {
  toEye=cameraPosition-world;
  #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
    sunlight=(directionalShadowMatrix[0]*vec4(world+vec3(0.,.032,0.),1.)).xyz;
  #endif
  vec4 mvPosition=viewMatrix*vec4(world,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}
`

const fragment = /* glsl */ `
#include <fog_pars_fragment>
uniform sampler2D foam;
uniform vec3 sun;
uniform vec2 weather;
varying vec3 toEye;
#if NUM_DIR_LIGHTS > 0
  struct DirectionalLight { vec3 direction; vec3 color; };
  uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
#endif
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform highp sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
  varying vec3 sunlight;
#endif
vec3 keyLight() {
  float vis=1.;
  #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
    if(all(lessThan(abs(sunlight-.5),vec3(.5))))
      vis=texture(directionalShadowMap[0],sunlight-vec3(0.,0.,.000006));
  #endif
  #if NUM_DIR_LIGHTS > 0
    return directionalLights[0].color*vis;
  #else
    return vec3(6.1,4.8,3.5)*weather.x*vis;
  #endif
}
vec3 skylight() {
  return mix(vec3(.023,.035,.061),mix(vec3(.32,.486,.64),vec3(.157,.207,.263),weather.y),weather.x);
}
void finishWater(vec3 rgb,float alpha) {
  if(alpha<.004) discard;
  gl_FragColor=vec4(rgb,min(1.,alpha));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

export const streamVertex = vertex + /* glsl */ `
varying vec3 outward;
varying vec4 packet;
void main(){
  float angle=motion.x, tilt=motion.y, t=position.y*motion.w;
  float q=3.*position.y;
  float up=q<1. ? mix(state.x,state.y,q) : q<2. ? mix(state.y,state.z,q-1.) : mix(state.z,state.w,q-2.);
  float launch=motion.z-t;
  float eddy=launch+angle;
  float lateral=step(.4,tilt);
  float age=t/mix(1.6,.84,lateral);
  float a=angle+.19*sin(eddy*4.1)+.073*sin(eddy*11.7);
  vec2 side=vec2(cos(a),sin(a));
  vec2 drift=side*tilt+.012*vec2(sin(4.57*eddy),cos(6.18*eddy));
  vec3 v=vec3(drift.x,1.,drift.y)*up;
  float drag=.173, k=(1.-exp(-drag*t))/drag;
  vec3 center=origin.xyz+v*k+vec3(wind.x,-9.81/drag,wind.y)*(t-k);
  // An orthogonal cross-section on each of the diverging watercourses.
  vec3 right=vec3(side.y,0.,-side.x);
  vec3 along=normalize(vec3(side.x,-tilt,side.y));
  float twist=age*.9+.14*sin(11.7*eddy);
  vec2 p=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*position.xz;
  outward=right*p.x+along*p.y;
  float shear=sin(eddy*17.+3.5*p.x)*cos(eddy*11.+4.2*p.y);
  float fluting=sin(eddy*7.+p.x*6.+p.y*3.8);
  float r=origin.w*(1.+age*1.63)*(.91+.23*fluting+(.18+.34*age)*shear);
  center+=origin.w*age*(right*sin(eddy*12.7)+along*cos(eddy*10.1));
  float live=smoothstep(.9,mix(12.,5.,lateral),up);
  float end=1.-smoothstep(.24,.97,age);
  float tip=smoothstep(0.,.103,launch+.035);
  packet=vec4(uv.x,eddy,age,live*end*tip);
  projectPoint(center+outward*r*live);
}
`

export const streamFragment = fragment + /* glsl */ `
varying vec3 outward;
varying vec4 packet;
void main(){
  if(packet.w<.007) discard;
  vec2 st=vec2(2.*packet.x,packet.y*3.72);
  vec4 swell=texture2D(foam,st);
  vec4 folds=texture2D(foam,st*vec2(4.,2.34)+swell.rg*.127);
  vec4 grain=texture2D(foam,st*vec2(13.,6.8)+.096*folds.rg);
  float lace=.53*swell.r+.29*folds.g+.18*grain.b+.19*grain.a;
  float f=packet.z;
  float mass=smoothstep(.17+.38*f,.41+.29*f,lace);
  float white=smoothstep(.39,.71,lace+.12*f+.16*folds.a);
  vec3 v=normalize(toEye);
  vec3 n=normalize(outward+vec3(folds.rg-.5,swell.r-.5)*1.74+(grain.rgb-.5)*.37);
  vec3 ray=reflect(-v,n);
  float mirror=smoothstep(-.23,.32,ray.y);
  float rim=pow(1.-clamp(abs(dot(n,v)),0.,1.),3.);
  float facing=smoothstep(-.79,1.,dot(n,sun));
  float shine=pow(max(0.,dot(ray,sun)),55.);
  vec3 fill=skylight()*(.11+.53*mirror+.41*white+.28*rim);
  vec3 key=keyLight()*(.007+.119*white*(.25+.75*facing)+1.31*shine+.076*grain.a);
  finishWater(fill+key,packet.w*mass*(.53+.35*white)*smoothstep(.3,1.3,length(toEye)));
}
`

export const sprayVertex = vertex + /* glsl */ `
varying vec2 patchUV;
varying vec4 spray;
void main() {
  float kind=state.x;
  float r=origin.w;
  vec2 p=position.xy;
  vec3 delta;
  spray=state;
  if(kind>4.5) {
    delta=vec3(p.x,0.,-p.y)*r;
  } else if(kind>3.5) {
    vec2 right=normalize(vec2(viewMatrix[0].x,viewMatrix[2].x));
    p.y=.5+.5*p.y;
    delta=vec3(right.x*p.x,p.y*motion.w,right.y*p.x)*r;
  } else {
    vec2 velocity=(mat3(viewMatrix)*motion.xyz).xy;
    float speed=length(velocity);
    vec2 along=speed>.0001 ? velocity/speed : vec2(0.,1.);
    float stretch=mix(1.,motion.w,speed/max(.01,length(motion.xyz)));
    vec2 q=vec2(along.y,-along.x)*p.x*r + along*p.y*(stretch*r+.008*speed);
    delta=vec3(dot(viewMatrix[0].xy,q),dot(viewMatrix[1].xy,q),dot(viewMatrix[2].xy,q));
    spray.z*=smoothstep(.24,.64+1.51*r,length(origin.xyz-cameraPosition));
  }
  patchUV=p;
  projectPoint(origin.xyz+delta);
}
`

export const sprayFragment = fragment + /* glsl */ `
varying vec2 patchUV;
varying vec4 spray;
void main(){
  vec2 p=patchUV;
  float q=dot(p,p), kind=spray.x, seed=spray.y, t=spray.w;
  if((kind<3.5 && q>=1.) || spray.z<.003) discard;
  vec3 v=normalize(toEye);
  vec3 sunbeam=keyLight(), fill=skylight();
  if(kind>4.5) {
    float r=length(p)+.047*(texture2D(foam,p*.54+seed).r-.5);
    float arc=1.-smoothstep(.009,.043+fwidth(r),abs(r-.74));
    float broken=smoothstep(.28,.69,texture2D(foam,p*.36+seed).r);
    finishWater(.63*fill+.072*sunbeam,.74*arc*spray.z*broken);
    return;
  }
  if(kind>3.5) {
    vec4 foamlet=texture2D(foam,vec2(.56*p.x,.27*p.y-t*.84)+seed);
    float edge=smoothstep(.0,.19,.08+.78*foamlet.r+.22*foamlet.a-p.y);
    float fan=1.-smoothstep(.19,.68+.32*p.y,abs(p.x+p.y*(seed-.5)));
    finishWater(fill+sunbeam*(.08+.18*foamlet.a),spray.z*edge*fan*(.12+.52*foamlet.g+.46*foamlet.a));
    return;
  }
  float back=max(0.,-dot(v,sun));
  vec2 st=vec2(seed,fract(19.*seed))+p*vec2(.51,.34);
  if(kind>1.1 && kind<1.5) {
    vec4 beads=texture2D(foam,st*.51+seed,-1.45);
    float mist=smoothstep(.32,.89,beads.a);
    float glint=smoothstep(.81,.98,beads.b);
    finishWater(fill+sunbeam*(.136+.29*glint),spray.z*mist*(1.-q)*.77);
    return;
  }
  vec4 mass=texture2D(foam,st+t*vec2(.021,-.114));
  vec4 grain=texture2D(foam,st*2.71+.124*mass.rg+t*vec2(-.062,.24));
  float edge=1.-smoothstep(.12,1.,q);
  float alpha=spray.z*edge;
  if(kind>1.5) {
    float cover=smoothstep(.16,.82,mass.r*.76+grain.g*.39);
    vec3 scatter=.93*fill+sunbeam*(.105+.21*back*back);
    if(kind>2.5) scatter=(fill+.11*sunbeam)*vec3(.51,.37,.27);
    finishWater(scatter,alpha*cover*(1.-q));
    return;
  }
  // A slightly sharper mip for the last entrained glints. At street range
  // these resolve into individual drops on the fringe of a torn sheet.
  vec4 beads=texture2D(foam,st*vec2(.58,.37)+seed-.021*t,-1.14);
  float spec=beads.a+.48*grain.a;
  float grainLight=smoothstep(.75,1.14,spec);
  float fleck=smoothstep(.8,.99,grain.b+.26*mass.a);
  float light=.083+.074*back*back;
  if(kind>.5) {
    // Individual drop highlights and a narrow blur in the flight direction.
    float bead=1.-smoothstep(.0007,.014,p.x*p.x+.32*p.y*p.y);
    alpha*=min(1.,1.77*spec+.57*bead);
    vec3 rgb=fill*(.46+.63*mass.r)+sunbeam*(light+.31*fleck+.53*grainLight);
    finishWater(rgb,alpha);
    return;
  }
  vec4 streak=texture2D(foam,vec2(1.22*p.x,.18*p.y)+vec2(.13*mass.r,seed-.19*t));
  float torn=.46*mass.r+.24*grain.g+.30*streak.r+.21*grain.a+.17*streak.a;
  float veil=smoothstep(.26,.66,torn)*(1.-smoothstep(.01,.84,q));
  float shreds=smoothstep(.51,.71,torn-.092*q);
  float opacity=.094*veil+.42*veil*veil+.57*shreds+.44*spec;
  if(kind>.25) {
    opacity=.042*veil+.26*shreds+1.19*spec+.76*streak.a;
  }
  // A lobed, internally shaded mass of aerated water. Sparkles on the
  // periphery survive mip filtering without a cutout edge.
  vec3 normalV=normalize(vec3(p,sqrt(max(.0,1.-q)))+vec3(mass.rg-.5,grain.g-.5)*1.35);
  float facing=smoothstep(-.62,.97,dot(normalV,mat3(viewMatrix)*sun));
  float sparkle=.146*fleck+.31*grainLight+.18*streak.a;
  vec3 rgb=fill*(.37+.74*mass.g)+sunbeam*(light*(.38+facing)+sparkle);
  finishWater(rgb,alpha*opacity);
}
`

export const filmVertex = vertex + /* glsl */ `
uniform float seconds;
varying vec2 patchUV;
varying vec4 film;
void main() {
  vec2 p=position.xy;
  film=motion;
  float a=motion.y;
  if (motion.z<.5) {
    p*=16.;
    patchUV=p;
    film.x=seconds-motion.x;
  } else {
    patchUV=p;
    p*=vec2(.87,.91*state.x/origin.w);
  }
  vec2 horizontal=mat2(cos(a),-sin(a),sin(a),cos(a))*vec2(p.x,-p.y)*origin.w;
  projectPoint(origin.xyz+vec3(horizontal.x,0.,horizontal.y));
}
`

export const filmFragment = fragment + /* glsl */ `
varying vec2 patchUV;
varying vec4 film;
void main() {
  vec2 p=patchUV;
  if(film.z>.5) {
    float occlusion=1.-smoothstep(.063,.78,dot(p,p));
    finishWater(vec3(.002,.002,.003),occlusion*film.w);
    return;
  }
  float r=length(p);
  float t=film.x;
  vec4 broad=texture2D(foam,p*.082+film.y);
  vec4 grit=texture2D(foam,p*.49+.083*broad.rg);
  float rough=(broad.r-.5)+.48*(grit.g-.5);
  vec2 dir=p/max(.01,r);
  vec4 radial=texture2D(foam,.67*dir+.022*p);
  float fracture=r+rough*.72+.49*(radial.r-.5);
  float throat=(1.-smoothstep(.78,1.61,fracture))*film.w;
  float edge=(1.-smoothstep(1.39,3.25,fracture))*film.w;
  float seam=abs(texture2D(foam,.17*dir+.014*p+film.y).r-.46+rough*.052);
  float cracks=(1.-smoothstep(.002,.021+fwidth(seam)*.36,seam))*
    (1.-smoothstep(2.,4.3+radial.r,fracture))*film.w;
  float runoff=length(p*vec2(1.,1.32))+rough*4.+2.35*(radial.g-.5);
  float wet=(1.-smoothstep(min(12.,t*4.),min(12.,t*4.)+.97,runoff))*smoothstep(0.,.18,t);
  wet*=1.-smoothstep(12.,34.,t);
  float opacity=max(max(.965*throat,.71*edge),max(.74*cracks,.72*wet));
  if(opacity<.006) discard;
  vec4 ripple=texture2D(foam,p*.28-t*.127*dir);
  vec2 slope=(ripple.rg-.5)*.22+(grit.rg-.5)*.11;
  vec3 n=normalize(vec3(slope.x,1.,slope.y));
  vec3 reflected=reflect(-normalize(toEye),n);
  float fresnel=.025+.85*pow(1.-clamp(reflected.y,0.,1.),4.);
  float glint=pow(max(0.,dot(reflected,sun)),122.);
  vec3 rgb=(skylight()*(.032+fresnel*.8)+keyLight()*glint*.58)*wet;
  rgb*=1.-.97*max(throat,cracks);
  finishWater(rgb,opacity);
}
`
