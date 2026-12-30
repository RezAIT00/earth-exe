import { SEA, swell } from './surface'
import { shoaling } from './shoal'

export const waves = /* glsl */`
  uniform float seconds;
  vec3 ocean(vec2 p) {
    vec3 sampleWave = vec3(${SEA},0.,0.);
    ${swell.map(([a,x,z,f],i)=>`
      float phase${i} = dot(p,vec2(${x},${z}))-${f}*seconds;
      sampleWave += ${a}*vec3(sin(phase${i}),cos(phase${i})*vec2(${x},${z}));
    `).join('')}
    return sampleWave;
  }
`

const events = /* glsl */`
  attribute vec4 origin; // local xz, direction xz
  attribute vec4 state;  // radius, strength (0 for a splash), age, duration
  attribute vec4 info;   // phase, flood level beneath splash
`

// Kept in step with surface.waveLevel. Both the whitewater and the body use
// these coordinates, including when the advancing front is oblique.
const front = /* glsl */`
  vec3 frontShape(float q, float s) {
    float across = q*state.x, t=state.z, p=info.x;
    float bend = -28.*q*q + 6.*sin(.026*across+.93*t+p)
      + 2.4*sin(.078*across-1.7*t+p);
    float gain = (.38+.62*state.y)*(1.-smoothstep(.68,1.,abs(q)))
      * smoothstep(0.,2.3,state.w-t)*smoothstep(0.,1.35,t+min(s,0.)/95.);
    float chop=1.+.087*sin(.021*across+.84*t+p)+.058*sin(.048*across+1.6*t+p)
      + .035*sin(.149*across-2.14*t+p)+.041*sin(.095*s+.12*across-3.1*t);
    return vec3(bend + s*(.78+.22*state.y),gain*chop,gain);
  }
  float collapseAt(float along) {
    float p=.031*along+.96*state.z+info.x;
    return smoothstep(-.79,.87,.82*sin(p)+.37*sin(.069*along-1.54*state.z+info.x));
  }
`

export const surfaceVaryings = /* glsl */`
  varying vec3 vPoint;
  varying vec3 vNormalWater;
  varying vec4 vFlow;
  #ifdef TSUNAMI
    varying vec2 vTravel;
    varying float vCurtain;
  #endif
`

const project = /* glsl */`
    vec4 mvPosition = viewMatrix * vec4(vPoint,1.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

export const seaVertex = waves + surfaceVaryings + /* glsl */`
  #include <fog_pars_vertex>
  #ifdef LAKE_FETCH
    uniform float storm;
    ${shoaling}
  #endif
  void main() {
    vec2 p = position.xz + cameraPosition.xz;
    vec3 sw = ocean(p);
    // Only subpixel displacement is suppressed. Normals remain in world space.
    float resolved = 1.-smoothstep(58.,146.,length(position.xz));
    #ifdef LAKE_FETCH
      // The far field still shades the moving fronts in the fragment shader.
      if(resolved>.0)sw.x+=shoal(p,seconds,storm).x;
    #endif
    float y = mix(${SEA},sw.x,resolved);
    vPoint = vec3(p.x,y,p.y);
    vNormalWater = vec3(-sw.y*resolved,1.,-sw.z*resolved);
    vFlow = vec4(p,y-(${SEA}),0.);
` + project

export const waveVertex = waves + events + front + surfaceVaryings + /* glsl */`
  attribute vec4 detail;
  #include <fog_pars_vertex>
  void main() {
    vec2 d=origin.zw, side=vec2(-d.y,d.x);
    float s=position.x, q=position.z, across=q*state.x;
    vec3 shape = frontShape(q,s);
    vec2 p = origin.xy + d*shape.x + side*across;
    float lift = position.y*shape.y;
    // Pull irregular curtains down from the *underside* of the plunging
    // lip. The upper collision surface is unaffected by the entrained water.
    float collapse=collapseAt(across);
    float curtain = smoothstep(861.2,878.,detail.y)*(1.-smoothstep(878.,895.,detail.y));
    float stream = 1.+25.*collapse+5.*sin(.102*across-3.*state.z)
      +3.*sin(.29*across+4.*state.z)+2.*cos(.19*across-5.1*state.z);
    lift -= curtain*stream*shape.y;
    p+=d*curtain*(4.+7.4*collapse)*shape.z;
    float y = ocean(p).x + lift - .55*(1.-smoothstep(0.,.72,lift));
    vPoint = vec3(p.x,y,p.y);
    vec2 along = normalize(detail.zw*vec2(.78+.22*state.y,max(.025,shape.y)));
    vec3 next = frontShape(q+1./state.x,s);
    float tilt = along.y*(next.x-shape.x)-along.x*position.y*(next.y-shape.y);
    vec2 horizontal = -along.y*d + tilt*side;
    vNormalWater = normalize(vec3(horizontal.x,along.x,horizontal.y));
    vFlow = vec4(detail.y-state.z*23.,across,detail.x*smoothstep(0.,.7,lift),lift/78.);
    vTravel=d;
    vCurtain=curtain;
` + project

export const impactVertex = waves + events + surfaceVaryings + /* glsl */`
  #include <fog_pars_vertex>
  void main() {
    float t=clamp(state.z/state.w,0.,1.), a=position.x, u=position.y;
    vec2 axis=vec2(cos(a),sin(a));
    float lift, radius, air, scale;
    vec2 gradient=vec2(0.);
    if (position.z>.5) {
      float life = min(t*2.1,1.);
      float jet = 4.*life*(1.-life);
      float spikes = .48+.17*sin(7.*a+info.x)+.12*sin(13.*a+u*5.)+.09*sin(19.*a-info.x);
      float rim = smoothstep(.31,.58,u)*(1.-smoothstep(.58,.94,u));
      float core = (1.-smoothstep(0.,.41,u))*(1.-smoothstep(.26,.83,life));
      float churn = smoothstep(0.,.13,t)*(1.-smoothstep(.43,.88,t))*(1.-smoothstep(.43,1.,u));
      lift = state.x*(jet*(.8*core+.55*rim*spikes+.085*(1.-u))+.031*churn);
      radius = state.x*u*(.06+.79*life+.065*jet+.18*spikes);
      air = (.48+.28*rim+.34*core)*jet+.5*churn;
      scale=1.;
    } else {
      float k = mix(-1.02,.24,u);
      radius = state.x*max(0.,k+.24+3.3*t);
      float packets = smoothstep(-1.02,-.71,k)*(1.-smoothstep(0.,.24,k))
        *(.5+.5*cos(15.*k))*exp(1.8*min(0.,k));
      lift = state.x*.088*smoothstep(0.,.06,t)*(1.-t)*(1.-t)*packets;
      air = (.13+.75*packets)*(1.-smoothstep(.13,.89,t));
      gradient=axis*(-.66*sin(15.*k))*(1.-t)*(1.-t);
      scale=0.;
    }
    vec2 p = origin.xy+radius*axis;
    float blend=smoothstep(.0,min(.72,.03*state.x),lift);
    vec3 sw=ocean(p);
    float resolved=1.-smoothstep(58.,146.,length(p-cameraPosition.xz));
    float y=mix(${SEA},sw.x,resolved)+lift+position.z*info.y*blend-.28*(1.-blend);
    vPoint = vec3(p.x,y,p.y);
    vec2 tilt=-(sw.yz*resolved+gradient*blend);
    vNormalWater = vec3(tilt.x,1.,tilt.y);
    vFlow = vec4(p,air*blend,scale+blend*.9);
` + project

export const sprayVertex = events + front + /* glsl */`
  attribute vec4 detail;
  uniform vec2 wind;
  uniform float motion;
  varying vec4 vMist;
  varying vec3 vSpray,vDroplet;
  varying vec2 vUV;
  #include <fog_pars_vertex>
  void main() {
    float t=state.z;
    float age, extent, alpha, aspect;
    vec2 p;
    float y;
    vec3 velocity;
    bool mist=position.z<2.5;
    bool spilling=position.z==2.;
    float shadow=0.;
    if(state.y>0.) {
      float q=detail.z*1.94-.97;
      float collapse=collapseAt(q*state.x);
      age=fract(t*(.57+.32*detail.y)+detail.x);
      bool toe=position.z==1. || position.z==3.;
      float u=toe ? 37. : (spilling ? 22. : 10.);
      vec3 shape=frontShape(q,u);
      float lift=shape.y*(toe ? 12. : (spilling ? 69. : 77.));
      vec2 d=origin.zw, side=vec2(-d.y,d.x);
      // Droplets entrained at the foot arc forward while streamers on the
      // plunging lip accelerate down and wind carries spindrift off the crest.
      float launch=toe ? 32.+26.*detail.w : 20.+28.*detail.w;
      float azimuth=toe ? 27.+detail.y*31. : detail.y*49.-39.;
      float spread=(detail.x-.5)*18.;
      float gravity=launch+18.;
      if(spilling) {
        launch=-22.-19.*detail.y;
        gravity=24.+22.*detail.w;
        azimuth=8.+8.*detail.x+9.*collapse;
        spread*=.81;
      }
      vec2 flow=(d*azimuth+side*spread)*shape.z;
      p=origin.xy+side*(q*state.x)+d*(shape.x+6.*(detail.x-.5))+flow*age;
      y=lift+(launch-gravity*age)*age*shape.z;
      velocity=vec3(flow.x,(launch-2.*gravity*age)*shape.z,flow.y);
      shadow=spilling ? age : (toe ? .59*(1.-age) : .0);
      extent=(mist ? (2.7+5.*detail.y+age*4.) : .058+.28*detail.w)*shape.z;
      alpha=smoothstep(0.,.13,age)*(1.-smoothstep(.62,1.,age))*min(1.,shape.z);
      if(spilling) {
        extent*=.85+.59*collapse;
        alpha*=.37+1.24*collapse;
      } else if (mist) extent*=1.19;
      aspect=spilling ? 1.2+1.5*(1.-age) : (mist ? 1.21+.72*detail.w : 3.2);
    } else {
      // Fast, nearly vertical core surrounded by a crown of angled jets.
      float life=(t/state.w-.073*detail.x)/(.32+.346*detail.z);
      age=clamp(life,0.,1.);
      float a=detail.y*6.2831853+info.x;
      vec2 axis=vec2(cos(a),sin(a));
      float radius=.74+1.39*detail.w;
      if(position.z==0.) radius*=.33;
      float vertical=(.45+1.45*detail.z)*(1.09-.46*detail.w);
      if(spilling) vertical=.21+.34*detail.z;
      float rise=4.*vertical;
      p=origin.xy+axis*state.x*(.106+radius*age);
      y=info.y+state.x*rise*age*(1.-age);
      velocity=state.x*vec3(axis.x*radius,rise*(1.-2.*age),axis.y*radius);
      extent=state.x*(mist ? .017+.032*detail.x+.027*age : .00095+.004*detail.w);
      alpha=smoothstep(0.,.082,age)*(1.-smoothstep(.71,1.,age));
      aspect=mist ? 1.89+1.64*(1.-age) : 3.38;
      shadow=.71*(1.-age);
    }
    vec2 drift=wind*min(1.,.013*state.x);
    p+=drift*age;
    velocity.xz+=drift;
    vec4 mvPosition=viewMatrix*vec4(p.x,y+(${SEA}),p.y,1.);
    alpha*=smoothstep(extent*.76,extent*4.+.01,-mvPosition.z);
    extent=alpha<.006 ? 0. : min(extent,max(0.,-mvPosition.z)*.046);
    // Velocity-aligned quads preserve direction in a low orbit and from above.
    vec3 projected=mat3(viewMatrix)*velocity;
    float speed=length(projected.xy);
    vec2 axis=speed>.0001 ? projected.xy/speed : vec2(0.,1.);
    aspect=mix(1.,aspect,smoothstep(0.,max(.1,length(velocity)),speed));
    vec2 offset=extent*(vec2(axis.y,-axis.x)*position.x+axis*position.y*aspect);
    mvPosition.xy+=offset;
    // Feather the foot of each plume as its projected corners fall back
    // into the rolling surface. This keeps hard billboard cuts out of the sea.
    float floorLevel=state.y>0. ? 3.6 : info.y;
    alpha*=smoothstep(-.07*extent,1.2*extent+.02,y+offset.y*viewMatrix[1][1]-floorLevel);
    vDroplet=vec3(p.x,y+(${SEA}),p.y);
    vMist=vec4(alpha*motion*(mist ? .59 : .96),detail.x,detail.z,age);
    vSpray=vec3(mist ? 1. : 0.,shadow,spilling ? 1. : 0.);
    vUV=position.xy;
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`
