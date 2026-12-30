import * as T from 'three'
import type { Frame } from '../../core/types'
import type { Vent } from './flashoverAnchors'
import { createThermalVolume } from './thermalVolume'

// Intersect sightlines with a wind-sheared box in the opening's local
// frame. All lengths in this frame are multiples of the aperture width.
const shared = /* glsl */ `
varying vec3 back;
varying vec3 eye;
varying vec4 fire;
varying vec4 extent;
varying vec3 depthParams;
uniform float clock;
vec3 lower(){ return vec3(-.91,-.54,-.54+.43*fire.z); }
vec3 upper(){ return vec3(.91,extent.x,extent.y); }
`

const vertex = shared + /* glsl */ `
#include <fog_pars_vertex>
attribute vec4 mouth; // world origin, width
attribute vec4 outlet; // transformed normal, height
attribute vec4 state; // seed, energy, outward momentum, time since exposure
uniform vec2 wind;
void main(){
  float w=mouth.w;
  vec2 axis=outlet.xz;
  vec3 n=vec3(0.,0.,1.);
  if(dot(axis,axis)>.00001)n.xz=normalize(axis);
  vec3 side=vec3(n.z,0.,-n.x);
  vec3 lift=vec3(wind.x*.034,1.,wind.y*.034);
  vec3 relative=(cameraPosition-mouth.xyz)/w;
  vec3 toEye=relative-lift*relative.y;
  eye=vec3(dot(side,toEye),relative.y,dot(n,toEye));
  float jet=state.z*length(axis);
  float pulse=clock*(3.7+2.8*state.x)+state.x*129.4;
  fire=vec4(state.xy,jet,state.w);
  extent=vec4(outlet.w/w,.81+jet*1.21,pulse,clamp(log2(.035*length(eye)),0.,2.75));
  back=mix(lower(),upper(),position+.5);
  vec3 p=mouth.xyz+w*(side*back.x+lift*back.y+n*back.z);
  vec4 mvPosition=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mvPosition;
  depthParams=vec3(-projectionMatrix[2].z,projectionMatrix[3].z,-mvPosition.z);
  #include <fog_vertex>
}
`

const fragment = shared + /* glsl */ `
#include <fog_pars_fragment>
uniform highp sampler3D eddies;
uniform float daylight;
void main(){
  vec3 ray=eye-back;
  vec3 boundary=mix(lower(),upper(),step(vec3(0.),ray));
  vec3 distanceToFront=abs(boundary-back)/max(abs(ray),vec3(.00001));
  float segment=min(1.,min(distanceToFront.x,min(distanceToFront.y,distanceToFront.z)));
  float seed=fire.x, q=fire.y, jet=fire.z, age=fire.w;
  float time=clock*(.81+.39*fract(seed*37.6));
  vec3 offset=fract(seed*vec3(31.1,91.2,48.7));
  float stepLength=segment*length(ray)/float(SAMPLES);
  float opacity=0., front=0.;
  vec3 emission=vec3(0.);
  vec3 ash=mix(vec3(.008,.006,.006),vec3(.043,.035,.03),daylight);
  // Integrate from front to back. Gas initially hugs the lintel. Then
  // buoyancy dominates, pulling tongues off the crest of each short jet.
  for(int i=0;i<SAMPLES;i++){
    float along=segment*(1.-(float(i)+.5)/float(SAMPLES));
    vec3 p=back+ray*along;
    float y=max(0.,p.y/extent.x);
    float lag=sqrt(y+.02);
    float phase=extent.z-3.4*lag;
    float pulse=smoothstep(.59,1.44,sin(phase)+.48*sin(phase*2.31+seed*17.));
    pulse+=.49*(1.-smoothstep(.09,.55,age-.58*lag));
    float gust=jet*(.3+.24*q+.83*pulse);
    float bend=gust*smoothstep(-.51,.49,p.y)*(1.-.31*y);
    float dz=p.z-bend;
    float wall=smoothstep(-.54+.43*jet,-.21+.245*jet,p.z);
    float mask=wall*smoothstep(-.54,-.26,p.y)*(1.-smoothstep(.72,1.,y));
    mask*=1.-smoothstep(.63,.91,abs(p.x));
    mask*=1.-smoothstep(extent.y-.42,extent.y,p.z);
    if(mask<.004 || abs(dz)>1.08)continue;
    vec3 uv=vec3(p.x,.57*p.y+.22*p.z,.85*dz);
    vec3 stream=uv*.52+offset-vec3(.03,.58,.11*jet)*time;
    vec4 roll=textureLod(eddies,stream,0.)-.5;
    vec3 warped=stream+.28*roll.xyz;
    vec4 fold=textureLod(eddies,warped*2.54+offset.zxy-vec3(.03,.15,.04)*time,0.)-.5;
    float grain=.57*fold.w+.31*fold.z;
    #ifdef HOT_FILAMENTS
      if(extent.w<1.5){
        vec4 ripple=textureLod(eddies,(warped+.086*fold.rgb)*5.34-offset.zxy+.19*time,0.)-.5;
        grain+=(.41*ripple.w+.27*ripple.z)*(1.-smoothstep(.0,1.5,extent.w));
      }
    #endif
    // The low-pressure tongue curves up from a narrow opening. Vary
    // the underside with the flow so it never cuts a shelf across a bay.
    float base=p.y-.35*max(0.,p.z)+.46*roll.y+.27*fold.z+.23*grain;
    mask*=smoothstep(-.56,.3,base);
    vec2 delta=vec2(p.x,dz)+(.4+.62*y)*roll.xz+.23*fold.xy;
    float radius=length(delta*vec2(1.,1.19));
    float feed=.055*sin(phase*1.37)+.091*pulse;
    float density=.49+.13*q+feed-.44*y-radius+.67*roll.w+.39*fold.y+.47*grain;
    float fuel=smoothstep(-.11,.32,density);
    float interfaceMix=fold.x+.6*roll.y+.84*grain;
    float edge=1.-smoothstep(.006,.137,abs(interfaceMix));
    float temp=clamp(.385+.36*density+.24*edge+.36*grain+.27*fold.z+.106*q-.13*y,0.,1.12);
    float t2=temp*temp, t4=t2*t2;
    vec3 colour=vec3(1.33,.038,.001)*t2+vec3(6.7,.89,.019)*t4+vec3(2.1,2.26,.38)*t4*t4;
    float smoke=smoothstep(-.26,.19,density+.48*roll.x)*smoothstep(.13,.71,y);
    float flame=fuel*(.67+.36*edge+.33*grain);
    float tau=mask*(2.08*flame+1.14*smoke)*stepLength;
    float part=(1.-opacity)*(1.-exp2(-tau));
    emission+=part*mix(ash,colour,smoothstep(.02,.62,flame));
    front+=part*along;
    opacity+=part;
  }
  if(opacity<.006)discard;
  // Test contributing gas against the city. This keeps window bars,
  // railings and overhanging plates in front of the core.
  float depth=max(.01,depthParams.z*(1.-front/opacity));
  gl_FragDepth=.5+.5*(depthParams.x+depthParams.y/depth);
  gl_FragColor=vec4(emission/opacity,opacity*smoothstep(.015,.46,q));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

export function flameBatch(root: T.Group, low: boolean, capacity: number) {
  const cube = new T.BoxGeometry()
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position',cube.getAttribute('position'))
  geometry.setIndex(cube.index)
  geometry.instanceCount = 0
  const data = new T.InstancedInterleavedBuffer(new Float32Array(capacity*12),12).setUsage(T.DynamicDrawUsage)
  for (const [i,key] of ['mouth','outlet','state'].entries()) {
    geometry.setAttribute(key,new T.InterleavedBufferAttribute(data,4,4*i))
  }
  const field = createThermalVolume(), clock = {value:0}, wind = {value:new T.Vector2()}, daylight = {value:1}
  field.minFilter = T.LinearFilter
  field.generateMipmaps = false
  const material = new T.ShaderMaterial({
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),eddies:{value:field},clock,wind,daylight},
    defines:low ? {SAMPLES:3} : {SAMPLES:5,HOT_FILAMENTS:1},
    vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false,side:T.BackSide,fog:true,
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
  })
  const mesh = new T.Mesh(geometry,material)
  mesh.name = 'Fire · structural vents'
  mesh.renderOrder = 11.5
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  root.add(mesh)
  return {
    hide() {
      mesh.visible = false
      geometry.instanceCount = 0
    },
    upload(vents: Vent[], frame: Frame) {
      mesh.visible = true
      clock.value = frame.time
      daylight.value = frame.daylight
      wind.value.copy(frame.wind)
      if (wind.value.lengthSq()>256) wind.value.setLength(16)
      const a = data.array
      let i = 0
      for (const v of vents) {
        a[i++] = v.point.x; a[i++] = v.point.y; a[i++] = v.point.z; a[i++] = v.span
        a[i++] = v.direction.x; a[i++] = v.direction.y; a[i++] = v.direction.z; a[i++] = v.height
        a[i++] = v.seed; a[i++] = v.energy; a[i++] = v.jet; a[i++] = v.age
      }
      geometry.instanceCount = vents.length
      data.clearUpdateRanges()
      data.addUpdateRange(0,i)
      data.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      field.dispose()
    },
  }
}
