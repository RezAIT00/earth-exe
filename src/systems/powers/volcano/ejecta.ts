import * as T from 'three'
import { rng } from '../../../core/math'
import { bombs, upheavals } from './pulse'
import { course, face, lakeHeight } from './terrain'

// Each particle stores a launch point, horizontal displacement, the signed
// launch time, duration, peak above the chord and its size. All particles in
// a slot run from the simulation clock, without CPU-side integration.
function instances(base:T.BufferGeometry,paths:number[],traits:number[]) {
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',base.getAttribute('position'))
  if(base.index) g.setIndex(base.index)
  g.setAttribute('path',new T.InstancedBufferAttribute(new Float32Array(paths),4))
  g.setAttribute('flight',new T.InstancedBufferAttribute(new Float32Array(traits),4))
  g.instanceCount=paths.length/4
  g.boundingSphere=new T.Sphere(new T.Vector3(0,.49,0),1.43)
  return g
}

export function spatter(low:boolean) {
  const random=rng(31173)
  const paths:number[]=[], traits:number[]=[]
  for(const b of bombs) {
    const n=low ? 16 : 24
    // Break the fiery tail up into successively thinner, cooling clasts.
    for(let i=0;i<n;i++) {
      const f=i/n, drift=i ? f*.023 : 0
      paths.push(b.x+drift*(random()-.5),b.z+drift*(random()-.5),
        lakeHeight(b.start/60),f)
      traits.push(b.start/60,(b.tick-b.start)/60,b.rise,b.radius*(i ? .066 : .159)*(1-.9*f))
    }
    // A fan of fragments rebounds from the impact point.
    for(let i=0;i<(low ? 9 : 24);i++) {
      const a=random()*Math.PI*2
      paths.push(b.x,b.z,a,-1)
      traits.push(b.tick/60,.43+random()*.58,.023+random()*.074,.0017+random()*.005)
    }
  }
  // Jets eject coherent clusters with a finer incandescent spray between.
  for(let i=0;i<(low ? 362 : 1220);i++) {
    const a=i%7*2.4+(random()-.5)*.66
    const f=random(), life=.71+random()*1.66
    const spread=.025+.36*f*f
    paths.push(spread*Math.cos(a),spread*Math.sin(a),random(),-2)
    traits.push(life*random(),life,.072+random()**2*.44,.00087+.0047*random()**3)
  }
  return instances(low ? new T.OctahedronGeometry(1) : new T.IcosahedronGeometry(1),paths,traits)
}

export const spatterVertex=/*glsl*/`
attribute vec4 flight, path;
varying vec3 skin;
varying float ember, seed;
void main(){
  float t=(age-flight.x)/flight.y;
  float rise=flight.z;
  float size=flight.w;
  vec2 travel=path.xy;
  vec3 from=vec3(0.,path.z,0.);
  float k=path.w;
  float tail=max(0.,k);
  float jitter=fract(flight.z*861.35+phase);
  float fade=1.;
  seed=jitter;
  if(k< -1.5) {
    // Recirculating fountain. Only the eruption's main jet is periodic.
    t=fract(t);
    float birth=age-t*flight.y;
    float force=smoothstep(.23,.94,birth)*(1.-smoothstep(14.1,16.98,birth));
    float az=phase+1.4*sin(birth*1.2)+jitter*.37;
    vec2 axis=vec2(cos(az),sin(az));
    travel=mat2(axis.x,axis.y,-axis.y,axis.x)*path.xy;
    from=vec3(axis.x*.019,lake-.008,axis.y*.019);
    rise*=force*(.82+motion*.26*sin(4.9*birth));
    fade=force*(1.-smoothstep(.84,1.,t));
  } else if(k<0.) {
    travel=vec2(cos(path.z),sin(path.z))*(.042+.095*jitter);
    from=vec3(path.x,.005,path.y);
    fade=1.-smoothstep(.51,1.,t);
  } else {
    t-=tail*.176;
    fade=(1.-smoothstep(1.,1.053,(age-flight.x)/flight.y));
  }
  if(t<0. || t>1. || fade<.01) {
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  vec3 v=vec3(travel.x,-from.y+4.*rise*(1.-2.*t),travel.y);
  vec3 p=from+vec3(travel.x,-from.y,travel.y)*t;
  p.y+=4.*rise*t*(1.-t);
  // Orient a broken basalt core and stretch small molten fragments along
  // their actual three-dimensional velocity, including the falling arc.
  skin=position*(1.+.15*sin(position.zxy*6.8+phase+41.*jitter));
  float spin=t*10.+jitter*37.;
  vec3 chip=skin;
  chip.xy=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*skin.xy;
  vec3 tangent=normalize(v+vec3(.00001));
  float streak=k==0. ? .33 : (k>0. ? 2.73 : 1.93);
  chip+=tangent*dot(chip,tangent)*streak*length(v);
  p+=chip*size*fade;
  ember=k==0. ? 0. : (k>0. ? 1.-.81*k : .34+jitter*.61);
  vec4 mvPosition=modelViewMatrix*vec4(p,1.);
`

export const spatterFragment=/*glsl*/`
varying vec3 skin;
varying float ember, seed;
void main(){
  float heat=ember;
  if(ember<.01){
    vec4 vein=eddy(skin*.53+seed);
    heat=.07+.87*(1.-smoothstep(.036,.21,abs(vein.r+.36*vein.a)));
    heat+=.2*smoothstep(.06,.34,vein.b);
  }
  gl_FragColor=vec4(vec3(.027,.022,.02)+vec3(5.8,.31,.012)*heat+
      vec3(3.21,2.87,.41)*heat*heat*heat,1.);
`

export function clouds(low:boolean) {
  const random=rng(67772), points:number[]=[], traits:number[]=[]
  function puff(x:number,y:number,z:number,time:number,size:number,life:number,kind:number) {
    points.push(x,y,z,time)
    traits.push(size,life,random(),kind)
  }
  for(const b of bombs) {
    const n=low ? 26 : 47
    for(let j=1;j<=n;j++) {
      const f=j/n
      const offset=(random()-.5)*.006
      puff(f*b.x+offset,(1-f)*(lakeHeight(b.start/60)+4*b.rise*f),f*b.z-offset,
        (b.start+f*(b.tick-b.start))/60,.021+.018*random(),1.46,0)
    }
    for(let j=0;j<(low ? 5 : 12);j++) {
      const a=6.283*random()
      puff(b.x+.031*Math.cos(a),.009,b.z+.031*Math.sin(a),b.tick/60,
        .052+.036*random(),1.17+random()*.44,1)
    }
  }
  for(const hit of upheavals) {
    const n=low ? 25 : 56
    for(let i=0;i<n;i++){
      const a=6.283*(i+random())/n
      const r=hit.radius*(.78+.24*random())
      puff(Math.cos(a)*r,.015,Math.sin(a)*r,hit.tick/60-.059+.17*random(),
        .072+.083*random(),1.52+.66*random(),2)
    }
  }
  for(let i=0;i<5;i++) {
    const n=low ? 9 : 21
    for(let j=0;j<n;j++){
      const p=course(i,.31+.66*j/n)
      const y=Math.max(.01,face(p.x,p.z,p.first+.08))
      puff(p.x,y,p.z,p.first-.11,.028+.032*random(),1.97,3)
      puff(p.x,y,p.z,p.second-.09,.043+.022*random(),1.54,3)
    }
  }
  const cap=new T.BufferGeometry()
  const vertices=[0,0,.41], triangles:number[]=[]
  for(let i=0;i<10;i++){
    const a=i*Math.PI*.2
    vertices.push(1.06*Math.cos(a),1.06*Math.sin(a),0)
    triangles.push(0,i+1,(i+1)%10+1)
  }
  cap.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  cap.setIndex(triangles)
  return instances(cap,points,traits)
}

export const cloudVertex=/*glsl*/`
attribute vec4 flight, path;
varying vec3 coord, state;
varying vec2 circle;
varying float altitude;
void main(){
  float t=(age-path.w)/flight.y;
  if(t<0. || t>=1.) {
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float seed=flight.z, kind=flight.w;
  vec3 pivot=path.xyz;
  float spread=flight.x*(.49+1.24*sqrt(t));
  if(kind==2.) pivot.xz+=normalize(pivot.xz)*(.13+.19*seed)*t*(2.-t);
  float lift=kind==0. ? .044 : .13;
  pivot.y+=lift*t*(1.27-.63*seed);
  pivot.xz+=wind*t*t*flight.y*.93;
  vec4 mvPosition=modelViewMatrix*vec4(pivot,1.);
  vec3 offset=position*spread*radius;
  offset.y*=kind==2. ? .66 : 1.;
  float fade=smoothstep(0.,.081,t)*(1.-smoothstep(.33,1.,t));
  fade*=smoothstep(.32,1.63,-mvPosition.z/(spread*radius));
  mvPosition.xyz+=offset;
  vec3 volumePoint=(offset*mat3(viewMatrix))/(spread*radius);
  altitude=pivot.y/spread+volumePoint.y;
  coord=volumePoint*.63+seed*4.7-vec3(.09,t*.43,.04)*motion;
  state=vec3(t,fade,kind);
  circle=position.xy;
`
export const cloudFragment=/*glsl*/`
varying vec3 coord, state;
varying vec2 circle;
varying float altitude;
uniform vec3 sunView;
void main(){
  float r2=dot(circle,circle);
  if(r2>=1. || altitude<0.) discard;
  vec4 curl=eddy(coord);
  vec4 ash=eddy(coord*2.67+.24*curl.rgb);
  float body=1.-r2+.91*curl.r+.52*ash.b;
  float mask=smoothstep(.02,.85,body)*(1.-smoothstep(.51,1.,r2))*smoothstep(.0,.37,altitude);
  float lighting=sat(.37+.43*dot(sunView.xy,circle)+.22*sunView.z+.74*ash.r+.34*curl.b);
  vec3 dust=mix(vec3(.055,.047,.044),vec3(.34,.302,.261),lighting);
  dust*=mix(.072,1.,day)*(1.-.48*storm);
  if(state.z<.5) dust*=.41;
  bool ground=state.z>1.5 && state.z<2.5;
  float intensity=ground ? .036 : (state.z>2.5 ? .63 : 1.61);
  dust+=vec3(2.67,.39,.044)*intensity*exp(-5.8*state.x)*max(.0,.68+curl.a+ash.g);
  gl_FragColor=vec4(dust,mask*state.y*(ground ? .69 : .61));
`
