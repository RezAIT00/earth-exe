import * as THREE from 'three'
import type {Context,Frame,SimEvent} from '../../core/types'
import {clamp,rng} from '../../core/math'
import {canInstall,circuits,FountainControl,hardware,rings} from './fountain-layout'
import {SEA} from './surface'

// Each point is emitted on a fixed clock. Reconstruct the mount angle and
// launch velocity at its own release time. A valve change only affects new
// water. The spray above the lake completes its free flight under gravity.
const vert=/* glsl */`
  #include <fog_pars_vertex>
  uniform float seconds, motion, storm;
  uniform vec2 wind;
  uniform vec4 valves[7];
  attribute vec4 nozzle;  // x, z, bearing, fraction of this line
  attribute vec4 packet;  // circuit, belt, time offset, particle seed
  varying vec2 vUv;
  varying vec4 vOptic;
  varying vec3 vNoise;

  vec3 pressure(float release,vec4 valve,float ring,float belt,float az,float phase){
    bool cannon=belt==2.,fan=belt==3.;
    float chamber=release>=valve.y?smoothstep(0.,.75,release-valve.y):1.;
    float t=release*motion;
    float train=sin(phase*12.56637+ring*1.33-t*1.34);
    float pulse=.5+.5*cos(t*.82-.889*ring);
    float up;
    vec2 tilt;
    if(cannon){
      // Longest pulse travels from the west ring into the central needle.
      float charge=smoothstep(-.11,.83,cos(t*.482-ring*.747+2.22));
      up=15.+charge*(ring==3.?37.:26.)+train*1.2;
      tilt=vec2(.68+.29*train,.25*cos(t*.74));
    }else if(fan){
      float skirt=.5+.5*sin(12.57*phase-t*1.52);
      up=8.+skirt*14.2+2.*pulse;
      tilt=vec2(1.19+2.5*cos(t*.79-3.2*phase),.87*sin(t*1.53));
    }else if(belt==1.){
      up=15.+14.5*pulse+train*3.45;
      tilt=vec2(.46+2.18*sin(t*.78+ring),1.38*cos(phase*6.283-t*.67));
    }else{
      up=10.+9.6*pulse+5.9*train;
      tilt=vec2(-1.93+2.71*cos(t*.83+ring),2.4*sin(t*.97-ring));
    }
    up*=chamber*(1.-storm*.18);
    vec2 axis=vec2(cos(az),sin(az));
    vec2 speed=mat2(axis,vec2(-axis.y,axis.x))*tilt*chamber;
    return vec3(speed.x,up,speed.y);
  }

  void main(){
    float ring=packet.x,belt=packet.y,seed=packet.w,az=nozzle.z,phase=nozzle.w;
    bool cannon=belt==2.,fan=belt==3.;
    float life=cannon?11.3:(belt==1.?7.65:5.85);
    float age=fract(seconds/life+packet.z)*life;
    float release=seconds-age;
    vec4 valve=valves[int(ring)];
    if(release>=valve.x&&release<valve.y){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    vec3 launch=pressure(release,valve,ring,belt,az,phase);
    float up=launch.y;
    vec2 speed=launch.xz;
    float apex=up/9.81;
    float rise=age*(up-4.905*age);
    if(rise<-.01 || up<1.){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    // Adjacent packets have a different launch velocity. The derivative of
    // position along that chain determines its tangent, even at the apex.
    float delta=.027;
    vec3 slopeJet=(pressure(release+delta,valve,ring,belt,az,phase)-launch)/delta;
    float path=age/max(.1,apex);
    float mist=smoothstep(.32,1.21,path);
    float head=smoothstep(.33,1.15,path);
    // Velocity variation grows from a very narrow stream to a broad spray.
    float fanOut=(.029+.37*mist)*age;
    vec2 plume=vec2(sin(seed*58.1),cos(seed*42.7))*fanOut;
    float drag=age-3.9*(1.-exp(-age*.25641));
    vec2 drift=wind*drag*(.175+.11*mist);
    vec2 spot=nozzle.xy+age*speed+plume+drift;
    vec3 centre=vec3(spot.x,${SEA}+rise,spot.y);
    vec3 velocity=vec3(speed.x,up-9.81*age,speed.y)-slopeJet*age;
    velocity.xz+=wind*age*.028;
    vec4 mvPosition=viewMatrix*vec4(centre,1.);
    vec3 vv=mat3(viewMatrix)*velocity;
    vec2 slope=vv.xy-vv.z*mvPosition.xy/min(-.07,mvPosition.z);
    float stretch=length(slope);
    vec2 tangent=stretch<.001?vec2(0.,1.):slope/stretch;
    float stream=cannon?.405:(belt==1.?.243:.193);
    float r=stream*(1.+age*.163)+mist*(.59+age*.337);
    r*=.86+.36*seed;
    // Sub-pixel streams keep coverage at skyline distance. Spread the
    // opacity over a wider footprint instead of making them solid bars.
    float radius=max(r,-mvPosition.z*.00083);
    float lengthM=radius*(1.0+.48*mist)+min(6.6,stretch*life/PACKETS)*(.77+.22*seed);
    mvPosition.xy+=vec2(tangent.y,-tangent.x)*position.x*radius+tangent*position.y*lengthM;
    gl_Position=projectionMatrix*mvPosition;
    vUv=position.xy;
    vNoise=vec3(seed*14.93,age,phase);
    float dilution=1./(1.+mist*(6.+age*1.6)+path*1.1);
    float lobes=(.53+.24*seed)*dilution*r/radius*(1.+mist*.15);
    vOptic=vec4(lobes,rise,head,1.-clamp(length(mvPosition.xyz)/2350.,0.,1.));
    #include <fog_vertex>
  }
`

const frag=/* glsl */`
  #include <fog_pars_fragment>
  uniform sampler2D waves;
  uniform float seconds,daylight,storm,dusk,flash;
  uniform vec3 sun;
  varying vec2 vUv;
  varying vec4 vOptic;
  varying vec3 vNoise;
  void main(){
    float rr=dot(vUv,vUv);
    if(rr>1.)discard;
    float test=texture2D(waves,vNoise.xx+vUv*vec2(.041,.144)+vec2(vNoise.z,.115*vNoise.y)).b;
    float mist=vOptic.z,alt=vOptic.y;
    float veil=(1.-smoothstep(.058,1.,rr));
    float crystal=texture2D(waves,vec2(.187*vUv.x,.293*vUv.y)+vNoise.xz+vNoise.y*.123).r;
    float core=exp(-5.7*abs(vUv.x+.18*(test-.5)))*(1.-mist);
    float alpha=vOptic.x*veil*(max(.03,-.18+1.64*test)+.46*core)*(.235+1.42*crystal)*smoothstep(0.,.32,vOptic.w);
    if(alpha<.007)discard;
    float day=smoothstep(.14,.98,daylight);
    float spot=exp(-.035*alt);
    vec3 lamp=mix(vec3(1.,.641,.319),vec3(1.,.888,.723),.23+.55*spot);
    vec3 rim=mix(vec3(.50,.63,.81),vec3(1.16,1.1,1.06),smoothstep(1.,29.,alt));
    vec3 colour=mix(lamp*(.38+1.46*spot+.73*spot*core),rim,day)+vec3(.67,.24,.045)*dusk;
    colour*=(.63+.51*test+.51*core+.14*crystal)*(1.-.54*storm);
    colour+=flash*.74;
    gl_FragColor=vec4(colour,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

function particles(low:boolean){
  const layout=hardware(low)
  const count=low?34:65
  const random=rng(833172)
  const src:number[]=[],data:number[]=[]
  for(const {x,z,angle,s,row,bank} of layout){
    const start=random()
    for(let i=0;i<count;i++){
      src.push(x,z,angle,s)
      data.push(bank,row,(i+start)/count,random())
    }
  }
  const geo=new THREE.InstancedBufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3))
  geo.setIndex([0,1,2,0,2,3])
  geo.setAttribute('nozzle',new THREE.InstancedBufferAttribute(new Float32Array(src),4))
  geo.setAttribute('packet',new THREE.InstancedBufferAttribute(new Float32Array(data),4))
  geo.instanceCount=src.length/4
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(90,54,156),211)
  return {geo,count}
}

export function fountain(ctx:Context,low:boolean,rise:(x:number,z:number)=>number){
  if(!canInstall(ctx.city))return
  const bank=new FountainControl()
  const valves=Array.from({length:circuits},()=>new THREE.Vector4(-1000,-1000,1,1))
  const pools=rings.map(([x,z,r,n])=>new THREE.Vector4(x,z,r,n))
  const uniforms={valves:{value:valves},pools:{value:pools}}
  const {geo,count}=particles(low)
  function mesh(shared:Record<string,THREE.IUniform>){
    const mat=new THREE.ShaderMaterial({
      name:'Burj Lake | pressurised jets',
      uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...shared},
      defines:{PACKETS:count+'.0'},
      vertexShader:vert,fragmentShader:frag,transparent:true,depthWrite:false,fog:true,
    })
    const water=new THREE.Mesh(geo,mat)
    water.name='Burj Lake | water jets'
    water.userData.harborReflection=!low
    water.userData.harborMotion=true
    water.renderOrder=2
    water.raycast=()=>{}
    return water
  }
  let flooded=false
  return {uniforms,mesh,bank,
    step(){
      const f=ctx.frame
      const approaching=f.disasters.some(d=>d.type==='wave')
      if(approaching||flooded)bank.step(f.time,rise)
      flooded=approaching
    },
    update(f:Frame){
      for(let i=0;i<circuits;i++){
        const start=bank.since[i],resume=bank.until[i]
        const amount=f.time>=resume?clamp((f.time-resume)/.82,0,1):clamp(1-(f.time-start)/.21,0,1)
        valves[i].set(start,resume,amount,clamp(amount+Math.max(0,1-(f.time-start)*.47),0,1))
      }
    },
    onEvent(e:SimEvent){
      if(e.kind==='ui'&&e.action==='reset'){flooded=false;bank.reset()}
      if(e.kind==='hit')bank.strike(e.hit,ctx.frame.time)
      // e.size measures the full splash, much wider than the rock that
      // actually touches a submerged manifold.
      if(e.kind==='plunge'&&e.force>.25)bank.strike({x:e.x,y:e.y,z:e.z,radius:e.size*.29,energy:e.force,type:'collapse',seed:e.seed},ctx.frame.time)
    }
  }
}
