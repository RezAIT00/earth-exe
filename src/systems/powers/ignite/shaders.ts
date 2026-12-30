// All three passes use the same surface frame. X is tangent to the wall,
// Z is its outward normal. A horizontal contact uses X and Z in the bed.
const vertex = /* glsl */ `
#include <fog_pars_vertex>
attribute vec4 hearth; // world anchor, half width
attribute vec4 axis;   // local Z in XZ, wall, seed
attribute vec4 state;  // local age, heat, height, visibility
uniform vec2 wind;
uniform float motion;
`
const field = /* glsl */ `
#include <fog_pars_fragment>
uniform highp sampler3D eddies;
uniform float daylight;
`
const finish = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`
const gas = /* glsl */ `
varying vec3 boundary;
varying vec3 eye;
varying vec4 burn;
varying vec4 depthInfo;
varying float wall;
const vec3 lo=vec3(-1.,-.08,-1.);
const vec3 hi=vec3(1.);
`
export const flameVertex = vertex + gas + /* glsl */ `
void main(){
  vec3 across=vec3(axis.y,0.,-axis.x);
  vec3 normalZ=vec3(axis.x,0.,axis.y);
  float w=hearth.w;
  float d=w*mix(.76,.52,axis.z);
  vec2 lean=wind*.028;
  // The normal component cannot blow the flame back through the facade.
  lean+=axis.xy*axis.z*(.059-min(.0,dot(lean,axis.xy)));
  vec3 up=vec3(lean.x,1.,lean.y);
  vec3 relative=cameraPosition-hearth.xyz;
  vec3 horizontal=relative-up*relative.y;
  eye=vec3(dot(horizontal,across)/w,relative.y/state.z,dot(horizontal,normalZ)/d);
  boundary=mix(lo,hi,position+.5);
  vec3 world=hearth.xyz+w*boundary.x*across+state.z*boundary.y*up+d*boundary.z*normalZ;
  vec4 mvPosition=viewMatrix*vec4(world,1.);
  gl_Position=projectionMatrix*mvPosition;
  burn=vec4(state.x*motion,state.y,axis.w,state.w);
  wall=axis.z;
  depthInfo=vec4(-projectionMatrix[2].z,projectionMatrix[3].z,-mvPosition.z,length(eye));
  #include <fog_vertex>
}
`
export const flameFragment = field + gas + /* glsl */ `
void main(){
  // Integrate only the part of the line of sight inside the sheared cell.
  // The near point can be the eye itself when walking through a flame.
  vec3 ray=eye-boundary;
  vec3 farEdge=mix(lo,hi,step(vec3(0.),ray));
  vec3 ratios=abs(farEdge-boundary)/max(abs(ray),vec3(.000001));
  float segment=min(1.,min(ratios.x,min(ratios.y,ratios.z)));
  float stepSize=length(ray*vec3(1.,1.81,.84))*segment/float(STEPS);
  float seed=burn.z;
  float age=burn.x*(.84+.3*fract(seed*27.6));
  vec3 shift=fract(vec3(18.35,43.24,79.13)*seed);
  vec3 light=vec3(0.);
  float opacity=0., meanDepth=0.;
  float fine=1.-smoothstep(22.,91.,depthInfo.w);
  for(int i=0;i<STEPS;i++){
    float t=segment*(1.-(float(i)+.5)/float(STEPS));
    vec3 p=boundary+t*ray;
    float y=max(p.y,0.);
    float fade=smoothstep(-.08,.045,p.y)*(1.-smoothstep(.71,1.,y));
    fade*=1.-smoothstep(.72,.998,max(abs(p.x),abs(p.z)));
    if(fade<.001) continue;
    // Advect folds up the flame, stretching them as the gas accelerates.
    // A slower, broader motion rolls the edges back into the rising sheet.
    float rise=sqrt(y+.048);
    vec3 stream=shift+vec3(p.x*.251,.86*rise-.585*age,p.z*.212);
    vec4 curl=textureLod(eddies,stream,0.)-.5;
    vec3 fold=stream+.243*curl.xyz;
    vec4 streak=textureLod(eddies,fold*vec3(2.71,1.81,2.44)+shift.zxy-vec3(.034,.17,.03)*age,0.)-.5;
    // The underside is exposed on a vertical surface. Pull its leading
    // edge up from the wall in scallops instead of cutting a flat shelf.
    float lip=p.y-.139*max(0.,p.z)+.197*curl.y+.133*streak.x;
    fade*=mix(1.,smoothstep(-.092,.083,lip),wall);
    float grain=streak.w*.65+streak.z*.35;
    #if STEPS > 5
      if(fine>.01) {
        vec4 filament=textureLod(eddies,(fold+.074*streak.xyz)*vec3(5.61,3.6,4.59)+shift.yzx+.11*age,0.)-.5;
        grain+=fine*(.38*filament.w+.25*filament.x);
      }
    #endif
    float phase=12.3*age+seed*61.-6.2*rise;
    vec2 drift=(.31+.94*y)*curl.xz+.2*streak.xy;
    drift.x+=y*.215*sin(phase*.52+1.4*curl.y);
    vec2 q=p.xz+drift;
    // Two scalloped reaction sheets share a broad, attached root. A
    // pocket can detach from either crest as the fuel mixture thins.
    float fork=.15+.25*rise+.145*sin(phase*.63+2.2*q.y);
    float sheet=abs(q.y+.14*sin(5.2*q.x+phase*.57)+.23*curl.w);
    float flank=abs(abs(q.x)-fork);
    float central=length(q*vec2(.88,1.03));
    float ridges=length(vec2(flank,sheet*.93))+.18+.095*y;
    float mixDistance=min(central,ridges);
    float supply=.55+.138*burn.y+.075*sin(phase)+.079*sin(phase*.53);
    float blend=.59*curl.w+.39*streak.y+.37*grain;
    float fuel=supply-mixDistance-.665*y+blend*(.49+.77*rise);
    float flame=smoothstep(-.105,.21,fuel);
    float rim=1.-smoothstep(.004,.117,abs(.45*sheet+grain+.58*curl.y-.125));
    float hot=clamp(.49+.55*fuel+.245*rim+.3*grain+.19*streak.x-.15*y,0.,1.);
    float h2=hot*hot,h4=h2*h2;
    vec3 radiance=vec3(1.92,.052,.001)*h2+vec3(5.8,1.02,.034)*h4+vec3(2.7,3.1,.67)*h4*h4;
    float root=(1.-smoothstep(.015,.14,y))*(1.-smoothstep(.0,.17,abs(fuel)));
    radiance=mix(radiance,vec3(.37,.62,2.21),root*.39);
    float soot=smoothstep(-.19,.18,fuel+.41*curl.x+.09)*smoothstep(.2,.81,y);
    float tau=fade*stepSize*(2.33*flame+.59*soot);
    float contribution=(1.-opacity)*(1.-exp2(-tau));
    vec3 smoke=vec3(.013,.011,.01)*(.38+2.65*daylight);
    light+=contribution*mix(smoke,radiance,smoothstep(.025,.67,flame));
    opacity+=contribution;
    meanDepth+=t*contribution;
    if(opacity>.986) break;
  }
  if(opacity<.004) discard;
  // Test the contributing gas, not the rear of a box buried in the wall.
  float depth=max(.01,depthInfo.z*(1.-meanDepth/opacity));
  gl_FragDepth=.5+.5*(depthInfo.x+depthInfo.y/depth);
  gl_FragColor=vec4(light/opacity,opacity*burn.w);
` + finish

const bed = /* glsl */ `
varying vec2 localUV;
varying vec4 charState;
varying vec2 seam;
`
export const bedVertex = vertex + bed + /* glsl */ `
attribute vec4 limits;
void main(){
  vec3 across=vec3(axis.y,0.,-axis.x);
  vec3 outZ=vec3(axis.x,0.,axis.y);
  vec3 up=mix(-outZ,vec3(0.,1.,0.),axis.z);
  vec2 size=hearth.w*vec2(1.,mix(.81,1.27,axis.z));
  vec2 offset=position.xy*2.*size;
  offset.y+=axis.z*size.y*.32;
  offset=clamp(offset,-limits.xz,limits.yw);
  localUV=offset/size-vec2(0.,.32*axis.z);
  seam=vec2(min(limits.x+offset.x,limits.y-offset.x),min(limits.z+offset.y,limits.w-offset.y));
  charState=vec4(axis.w,state.x*motion,state.y,state.w);
  vec4 mvPosition=viewMatrix*vec4(hearth.xyz+across*offset.x+up*offset.y,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}
`
export const bedFragment = field + bed + /* glsl */ `
void main(){
  // Static coal structure stays registered to the contact during cooling.
  vec3 pos=vec3(localUV*.39,charState.x*31.);
  vec4 broad=texture(eddies,pos)-.5;
  vec4 flecks=texture(eddies,3.73*pos+.236*broad.xyz)-.5;
  float grit=flecks.w;
  #if STEPS > 5
    grit+=.52*(texture(eddies,pos*12.41+flecks.xyz*.12).y-.5);
  #endif
  float dist=length(localUV);
  float edge=dist+.32*broad.x+.19*broad.w+.14*grit;
  float coal=1.-smoothstep(.31,.74,edge);
  float mask=(1.-smoothstep(.72,1.,dist))*(1.-smoothstep(.55,.98,edge));
  mask*=smoothstep(0.,.085,min(seam.x,seam.y))*charState.w;
  if(mask<.005) discard;
  float split=abs(flecks.z+.43*grit+.31*broad.w);
  float aa=clamp(fwidth(split),.006,.12);
  float cracks=1.-smoothstep(.014,.026+aa,split);
  float temp=charState.z*(.7+.26*sin(8.32*charState.y+12.*broad.w+6.*grit)+.18*flecks.x);
  float glow=coal*temp*(.11+cracks*smoothstep(.0,.32,grit+.73*flecks.x+.1)*2.55);
  vec3 ash=vec3(.045,.033,.023)*(.25+.75*daylight)*(.72+grit+flecks.x*.43);
  vec3 reflectance=ash*(1.-.73*coal)+glow*vec3(1.92,.17,.009)+glow*glow*vec3(.38,.36,.024);
  gl_FragColor=vec4(reflectance,mask*(.46+.37*coal));
` + finish

const speck = /* glsl */ `
varying vec2 sparkUV;
varying vec4 tint;
`
export const sparkVertex = vertex + speck + /* glsl */ `
vec3 random3(float n) {
  vec3 p=fract(vec3(n)*vec3(.1031,.11369,.13787));
  p+=dot(p,p.yzx+19.19);
  return fract((p.xxy+p.yzz)*p.zyx);
}
void main(){
  float id=float(gl_InstanceID%SPARKS);
  vec3 r=random3(id+axis.w*89.32);
  vec3 v=random3(id+axis.w*57.8+67.7);
  bool initial=id<float(SPARKS)*.61;
  float age=state.x;
  float period=1.19+v.z*.92;
  float time=initial ? age+.079-r.z*.12 : mod(age-r.z*period,period);
  float life=initial ? .19+.26*v.x : .47+.94*v.x;
  float u=clamp(time/life,0.,1.);
  if(time<0. || time>=life || (!initial && age<r.z*period) || (motion<.9 && v.y>.37)){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float angle=6.2831853*r.x;
  vec2 dir=vec2(cos(angle),sin(angle));
  dir+=axis.xy*axis.z*max(0.,.39-dot(dir,axis.xy));
  vec2 velocity=dir*(initial ? .68+1.96*r.y : .23+1.31*r.y);
  float damping=exp(-time*2.31);
  vec2 gust=wind*(initial ? .042 : .21);
  vec2 drift=gust*time+(velocity-gust)*((1.-damping)/2.31);
  float vy=initial ? 1.17+1.66*v.y : .63+1.64*v.y;
  float lift=initial ? -4.9 : .19;
  float rise=max(.0,time*(vy+time*lift));
  if(!initial){
    float swirl=time*6.7+angle;
    drift+=hearth.w*.42*dir+.106*time*vec2(sin(swirl),cos(swirl*.84));
  }
  vec2 speed=gust+(velocity-gust)*damping;
  vec3 center=hearth.xyz+motion*vec3(drift.x,rise,drift.y);
  vec4 mvPosition=viewMatrix*vec4(center,1.);
  vec2 projected=(viewMatrix*vec4(speed.x,vy+2.*time*lift,speed.y,0.)).xy;
  float radius=(.006+.009*v.x)+min(.044,max(.0,-mvPosition.z)*.00089);
  vec2 turn=projected/max(.001,length(projected));
  vec2 side=vec2(turn.y,-turn.x);
  sparkUV=position.xy*2.;
  mvPosition.xy+=side*sparkUV.x*radius+turn*sparkUV.y*(radius+length(projected)*.012*motion);
  gl_Position=projectionMatrix*mvPosition;
  float power=(initial ? 1. : state.y)*state.w*(1.-smoothstep(.17,1.,u));
  tint=vec4(mix(vec3(11.,4.27,.74),vec3(3.23,.19,.013),u),power);
  #include <fog_vertex>
}
`
export const sparkFragment = speck + /* glsl */ `
#include <fog_pars_fragment>
void main(){
  float r=dot(sparkUV,sparkUV);
  float intensity=exp2(-6.6*r)+.14*exp2(-2.6*r);
  gl_FragColor=vec4(tint.rgb,tint.a*intensity);
` + finish
