import * as THREE from 'three'
import { hash, rng } from '../../core/math'
import type { City, Context, Frame, SimEvent, System } from '../../core/types'
import { SEA, seaLevel } from './surface'
import { waves } from './vertices'
import { launchGeometry, launchMaterial } from './launch'

interface Course {
  x:number; z:number; dx:number; dz:number; length:number; radius:number
  speed:number; offset:number; scale:number; sunk:number
}

// Constant-speed straightaways joined by two semicircles. Sampling historical
// positions along the course makes the wake bend behind a turning vessel.
export function along(c:Course,meters:number,out:THREE.Vector4) {
  const r=c.radius, half=c.length+Math.PI*r
  const d=((meters%(half*2))+half*2)%(half*2)
  const sign=d<half ? 1 : -1, u=d%half
  const theta=Math.max(0,u-c.length)/r, sn=Math.sin(theta), cs=Math.cos(theta)
  const a=sign*(Math.min(c.length,u)-c.length*.5+r*sn), b=-sign*r*cs
  return out.set(c.x+a*c.dx-b*c.dz,c.z+a*c.dz+b*c.dx,
    sign*(c.dx*cs-c.dz*sn),sign*(c.dz*cs+c.dx*sn))
}

export function courses(city:City, navigable:(x:number,z:number)=>boolean, limit:number) {
  const tracks:Course[]=[]
  if (!city.map.areas.some(a=>a.kind==='water')) return tracks
  const random=rng(hash(city.map.id+'/harbor')), p=new THREE.Vector4()
  const prior:THREE.Vector2[]=[]
  candidate: for (let i=0;i<1200 && tracks.length<limit;i++) {
    const x=(random()*2-1)*city.map.radius, z=(random()*2-1)*city.map.radius
    if (!navigable(x,z)) continue
    const angle=random()*Math.PI*2
    const c:Course={x,z,dx:Math.cos(angle),dz:Math.sin(angle),radius:56+random()*40,
      length:335+random()*730,speed:8+random()*4,offset:random()*2400,scale:.72+random()*.47,sunk:Infinity}
    const loop=2*(c.length+Math.PI*c.radius)
    for (let d=0;d<loop;d+=12) {
      along(c,d,p)
      if (!navigable(p.x,p.y) || !navigable(p.x-19*p.w,p.y+19*p.z)
        || !navigable(p.x+19*p.w,p.y-19*p.z)) continue candidate
    }
    for (let d=0;d<loop;d+=12) {
      along(c,d,p)
      if (!city.waterAt(p.x,p.y)) continue candidate
      for (const a of prior) if ((p.x-a.x)**2+(p.y-a.y)**2<55*55) continue candidate
    }
    tracks.push(c)
    for (let d=0;d<loop;d+=24) {
      along(c,d,p)
      prior.push(new THREE.Vector2(p.x,p.y))
    }
  }
  return tracks
}

const wakeVertex=waves+/* glsl */`
  #include <fog_pars_vertex>
  varying vec2 vMeter;
  varying float vFade;
  void main() {
    vec2 p=position.xz;
    float dist=length(cameraPosition.xz-p);
    float x=abs(uv.x), t=uv.y;
    float bow=x-.65-2.97*smoothstep(-2.,6.,t)-.119*max(t-6.,0.);
    float breakwater=.45*exp(-bow*bow*.58)*smoothstep(0.,4.,t)*(1.-smoothstep(9.,21.,t));
    float wash=x-2.-.31*t;
    float lift=.18*exp(-wash*wash*.21)*(1.-smoothstep(8.,85.,t));
    float y=mix(ocean(p).x,${SEA},smoothstep(58.,146.,dist))
      +.088+breakwater+lift+.14*smoothstep(10.,98.,t)+min(dist*.00042,.45);
    vec4 mvPosition=viewMatrix*vec4(p.x,y,p.y,1.);
    gl_Position=projectionMatrix*mvPosition;
    vMeter=uv;
    vFade=position.y*(1.-smoothstep(1150.,2190.,-mvPosition.z));
    #include <fog_vertex>
  }
`

const wakeFragment=/* glsl */`
  #include <fog_pars_fragment>
  uniform sampler2D ripples;
  uniform float seconds,daylight,storm;
  varying vec2 vMeter;
  varying float vFade;
  float gaussian(float u){return exp(-u*u);}
  void main() {
    // Metres from the bow, transported along the recent course. The twin
    // screws leave a dark furrow between aerated patches of prop wash.
    float t=vMeter.y;
    vec2 trail=vMeter-vec2(.16,8.3)*seconds;
    vec4 eddy=texture2D(ripples,trail*vec2(.011,.006),-.78);
    vec4 grain=texture2D(ripples,(trail+eddy.rg*1.7)*vec2(.076,.039),-.75);
    vec4 bubbles=texture2D(ripples,(trail+grain.rg*.43)*vec2(.31,.23),-.47);
    float x=abs(vMeter.x+(.39+.035*t)*(eddy.r-.5)+.47*(grain.g-.5));
    float aft=max(0.,t-21.);
    float prop=gaussian((x-1.76-.022*aft)/(.88+.048*aft))*smoothstep(19.,23.1,t);
    float current=gaussian(x/(2.68+.082*aft))*smoothstep(21.,28.,t);
    float hull=.65+2.97*smoothstep(-2.,6.,t)+.119*max(t-6.,0.);
    float bow=gaussian((x-hull)/(.45+.046*t))*(1.-smoothstep(8.,27.,t));
    float envelope=1.-smoothstep(18.,142.,t);
    // Cusps travel along the outer Kelvin arms. Each packet dissipates
    // sideways into a translucent, blue-green turbulent undertow.
    float delta=x-1.53-.337*t;
    float side=gaussian((delta+.35)/(.64+.033*t))*smoothstep(5.,14.,t);
    float stern=x-3.1-.226*aft;
    float inner=gaussian(stern/(1.+.024*aft))*smoothstep(17.,24.,t);
    float phase=t*.86+1.81*delta-.035*delta*delta+5.65*(eddy.b-.5)-2.4*seconds;
    float curl=.5+.5*sin(phase);
    float wake=(.31+.51*curl*curl)*side+(.36+.19*sin(.61*phase))*inner;
    float patchiness=.67*eddy.b+.67*grain.b+.51*bubbles.b-.91;
    float lace=(grain.a-.65)*.84+(bubbles.a-.65)*.61;
    float mass=.67*prop+.37*current+1.02*bow+wake;
    float foam=smoothstep(.22,1.04,mass*(.21+.8*envelope)+patchiness+lace)*min(1.,mass*2.8);
    float vortex=(.25+.47*eddy.b)*current+.52*side+.33*inner+.53*bow;
    float alpha=(foam*.65+vortex*.48)*smoothstep(.74,4.,t)*envelope;
    vec3 colour=mix(vec3(.072,.188,.197),vec3(.692,.832,.845),foam);
    colour*=.67+.48*grain.b+.27*bubbles.a;
    colour*=(.043+.942*daylight)*(1.-.56*storm);
    colour+=vec3(.238,.092,.023)*(1.-daylight)*bow*grain.b;
    gl_FragColor=vec4(colour,clamp(alpha,0.,.96)*vFade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function harbor(ctx:Context, low:boolean, noise:THREE.Texture, navigable:(x:number,z:number)=>boolean,
  height:(x:number,z:number)=>number, nearest:THREE.Vector4):System|undefined {
  const tracks=courses(ctx.city,navigable,low ? 2 : 4)
  if (!tracks.length) return
  const {material,lights}=launchMaterial()
  const boats=new THREE.InstancedMesh(launchGeometry(false,low),material,tracks.length)
  const details=new THREE.InstancedMesh(launchGeometry(true,low),material,tracks.length)
  details.name='Water | deck equipment'
  details.frustumCulled=false
  details.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  boats.name='Water | harbor launches'
  boats.frustumCulled=false
  boats.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const rows=low ? 30 : 51, cols=low ? 9 : 17, g=new THREE.BufferGeometry()
  const fromBow=(row:number)=>142*(row/(rows-1))**1.44
  const attr=new THREE.BufferAttribute(new Float32Array(tracks.length*rows*cols*3),3).setUsage(THREE.DynamicDrawUsage)
  const uv:number[]=[], indices:number[]=[]
  for (let i=0;i<tracks.length;i++) for (let j=0;j<rows;j++) {
    const d=fromBow(j)
    const w=7+.39*d
    for (let k=0;k<cols;k++) {
      const at=(i*rows+j)*cols+k
      uv.push(w*(2*k/(cols-1)-1),d)
      if (j && k) indices.push(at-cols-1,at-cols,at-1,at-1,at-cols,at)
    }
  }
  g.setAttribute('position',attr)
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  const uniforms={...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    ripples:{value:noise},seconds:{value:0},daylight:{value:1},storm:{value:0}}
  const wakes=new THREE.Mesh(g,new THREE.ShaderMaterial({
    uniforms,vertexShader:wakeVertex,fragmentShader:wakeFragment,fog:true,transparent:true,depthWrite:false,
    side:THREE.DoubleSide,forceSinglePass:true
  }))
  wakes.name='Water | prop wash'
  wakes.frustumCulled=false
  wakes.raycast=()=>{}
  wakes.renderOrder=1
  ctx.root.add(boats,wakes,details)
  const pose=new THREE.Object3D(), p=new THREE.Vector4()
  const transform=new THREE.Matrix4()
  const previous=new Uint8Array(tracks.length)
  let last=-1
  function detailRange(changed:boolean) {
    let count=0
    const cam=ctx.camera.position, d=low ? 126 : 285
    let best=d*d
    nearest.set(0,0,0,0)
    for(let i=0;i<tracks.length;i++){
      const v=boats.instanceMatrix.array, j=i*16
      const distance=(v[j+12]-cam.x)**2+(v[j+13]-cam.y)**2+(v[j+14]-cam.z)**2
      if (distance>d*d) continue
      if (distance<best && tracks[i].sunk>last) {
        best=distance
        nearest.set(v[j+12],v[j+14],v[j+8],v[j+10])
      }
      if(previous[count]!==i){previous[count]=i;changed=true}
      boats.getMatrixAt(i,transform)
      details.setMatrixAt(count++,transform)
    }
    if (changed || count!==details.count) details.instanceMatrix.needsUpdate=true
    details.count=count
  }
  function step() {
    const time=ctx.frame.time
    for (const c of tracks) {
      if (time>=c.sunk) continue
      along(c,c.offset+time*c.speed,p)
      if (height(p.x,p.y)>2) c.sunk=time
    }
  }
  function update(f:Frame) {
    boats.visible=wakes.visible=details.visible=f.mode!=='globe'
    uniforms.daylight.value=f.daylight
    uniforms.storm.value=f.storm??0
    lights.value=1-THREE.MathUtils.smoothstep(f.daylight-.22*(f.storm??0),.16,.8)
    if (!boats.visible) return
    if (last===f.time) { detailRange(false);return }
    last=uniforms.seconds.value=f.time
    for (let i=0;i<tracks.length;i++) {
      const c=tracks[i], run=c.offset+f.time*c.speed
      along(c,run,p)
      const {x,y:z,z:dx,w:dz}=p
      const y=height(x,z)
      const sinking=Math.min(3,Math.max(0,f.time-c.sunk))
      pose.position.set(x,y-7*sinking,z)
      const pitch=(seaLevel(x-7*dx,z-7*dz,f.time)-seaLevel(x+7*dx,z+7*dz,f.time))/14
      pose.rotation.set(pitch+sinking*.37,Math.atan2(dx,dz),.033*Math.sin(f.time*1.47+i)+sinking*.74,'YXZ')
      pose.scale.setScalar(c.scale)
      pose.updateMatrix()
      boats.setMatrixAt(i,pose.matrix)
      for (let j=0;j<rows;j++) {
        const meters=fromBow(j), width=c.scale*(7+.39*meters)
        along(c,run+(10.5-meters)*c.scale,p)
        const at=(i*rows+j)*cols, fade=Math.max(0,1-sinking)
        for (let k=0;k<cols;k++) {
          const distance=width*(2*k/(cols-1)-1)
          attr.setXYZ(at+k,p.x+p.w*distance,fade,p.y-p.z*distance)
        }
      }
    }
    attr.needsUpdate=boats.instanceMatrix.needsUpdate=true
    detailRange(true)
  }
  function onEvent(e:SimEvent) {
    if (e.kind==='ui' && e.action==='reset') {
      for (const c of tracks) c.sunk=Infinity
      last=-1
    } else if (e.kind==='hit' && (e.hit.type==='meteor'||e.hit.type==='atomic')) {
      for (const c of tracks) {
        along(c,c.offset+ctx.frame.time*c.speed,p)
        const distance=Math.hypot(p.x-e.hit.x,p.y-e.hit.z)
        if (distance>=(e.hit.innerRadius??0)&&distance<Math.min(e.hit.radius,.55*(e.hit.reach??e.hit.radius))) {
          c.sunk=Math.min(c.sunk,ctx.frame.time)
        }
      }
    }
  }
  return {update,onEvent,step,dispose(){
    boats.removeFromParent()
    details.removeFromParent()
    details.geometry.dispose()
    details.dispose()
    wakes.removeFromParent()
    boats.geometry.dispose()
    boats.material.dispose()
    boats.dispose()
    wakes.geometry.dispose()
    wakes.material.dispose()
  }}
}

