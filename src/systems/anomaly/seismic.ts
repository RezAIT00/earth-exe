/**
 * Scars creates the fault during the same synchronous start event. Read its
 * two shoulders and their times of arrival once, without copying or mutating
 * that surface. Only loose aggregate and suspended dust live here.
 */
import * as T from 'three'
import { rng } from '../../core/math'
import type { Context, Disaster } from '../../core/types'
import type { Slot } from './index'

/**
 * The initial impulse is transverse to the crack. Along nearby streets, kerbs
 * channel the shallower pressure wave. Integrating drag analytically keeps
 * both motions identical on a paused or stepped clock. Project the physical
 * axes onto the detector and take the square root of their covariance so a
 * long veil can turn end-on without snapping a rectangle into view.
 */
const dustVertex = /* glsl */ `
  attribute vec4 source;  // x, z, release, seed
  attribute vec4 axes;    // along x,z, half-length, transverse speed (negative at kerbs)
  uniform vec2 breeze;
  varying vec3 local, gas;
  varying vec4 air;
  varying vec2 light;
  void main(){
    float t=max(0.,age-source.z), k=source.w;
    float curb=step(axes.w,0.);
    float fine=fract(k*137.63);
    float drag=.95+fine*1.68;
    float impulse=(1.-exp(-drag*t))/drag;
    float speed=abs(axes.w);
    vec2 tangent=axes.xy, across=vec2(-tangent.y,tangent.x);
    float loft=1.-exp(-2.8*t);
    float decay=(1.-smoothstep(.6+k*.77,2.42+1.5*fine,t))*(1.-smoothstep(5.31,6.,age));
    float alpha=smoothstep(0.,.09+.15*fine,t)*decay;
    float lengthwise=axes.z*(.67+.53*loft)+t*(1.5+fine);
    float width=(.47+.31*speed)+(.92+k)*speed*impulse+t*(1.25+k);
    float height=(.41+speed*(.25+.51*fine)*loft+t*.85)*(1.-curb*.26);
    vec2 drift=across*sign(k-.5)*(speed*impulse)+breeze*(t-impulse);
    drift+=tangent*(fine-.5)*speed*impulse;
    vec2 centre=source.xy+drift;
    // The coarse fraction settles first. Fine particles remain in suspension.
    float y=.09+height*(.29+.27*fine)*loft+.17*speed*impulse-.29*t*(1.-fine);
    vec4 mvPosition=modelViewMatrix*vec4(centre.x,y,centre.y,1.);
    vec2 a=(mat3(viewMatrix)*vec3(tangent.x,0.,tangent.y)).xy*lengthwise;
    vec2 b=(mat3(viewMatrix)*vec3(across.x,0.,across.y)).xy*width;
    vec2 c=viewMatrix[1].xy*height;
    vec3 cx=vec3(a.x,b.x,c.x), cy=vec3(a.y,b.y,c.y);
    float xx=dot(cx,cx), xy=dot(cx,cy), yy=dot(cy,cy);
    float det=sqrt(max(0.,xx*yy-xy*xy));
    mat2 root=mat2(xx+det,xy,xy,yy+det)*inversesqrt(xx+yy+2.*det+.001);
    vec3 screen=vec3(root*position.xy,position.z*min(width,height)*.32);
    alpha*=smoothstep(.26,1.17,-mvPosition.z/max(height,width*.61));
    mvPosition.xyz+=screen;
    vec3 delta=screen*mat3(viewMatrix);
    vec3 p=vec3(centre.x,y,centre.y)+delta;
    vec3 move=vec3(drift.x,.63*height,drift.y);
    // Shared metre-scale flow keeps adjacent emission sites in one dust veil.
    gas=(p-.68*move)*vec3(.19,.34,.19)+vec3(seed,.37*t,-seed);
    local=vec3(position.xy,p.y);
    air=vec4(alpha*(.51+.41*fine)*(1.-.49*curb), t, k, height);
    vec3 key=mat3(viewMatrix)*sun;
    light=vec2(dot(key.xy,position.xy),key.z);
    if(alpha<.002) mvPosition=vec4(0.,0.,1.,1.);
`
const dustFragment = /* glsl */ `
  varying vec3 local, gas;
  varying vec4 air;
  varying vec2 light;
  void main(){
    vec2 p=local.xy;
    float t=air.y;
    float r=dot(p,p);
    float bed=local.z/max(.08,air.w);
    float foot=smoothstep(-.015,.115,bed);
    if(r>1. || foot<=.001) discard;
    float wave=cell(gas*.71+vec3(-t*.11,.22*t,.04*t));
    float swirl=cell(gas.zxy*1.23+vec3(1.,wave,t*.34));
    vec3 fold=gas+vec3(wave-.5,swirl-.5,wave-swirl)*.93;
    float mass=billow(fold*1.86);
    float fray=billow(fold.zxy*4.3+vec3(.0,t*.78,mass));
    vec2 rim=p+vec2(swirl-.5,wave-.5)*.46;
    float depth=1.-dot(rim,rim)+1.33*(mass-.49)+.8*(fray-.55);
    float mask=smoothstep(.0,.5,depth)*(1.-smoothstep(.45,.998,r));
    float column=max(.0,depth)*(.46+.78*mass)*air.x;
    float alpha=foot*mask*(1.-exp(-column*1.28));
    float key=sat(.21+.39*light.x+.32*bed+.77*(fray-.5)+.65*(wave-.5));
    float scatter=sq(sat(.53-.47*light.y))*(1.-mask*.48);
    vec3 shade=mix(vec3(.081,.068,.054),vec3(.145,.124,.101),mass);
    vec3 sand=mix(vec3(.36,.288,.196),vec3(.54,.472,.367),fray);
    vec3 dust=mix(shade,sand,sat(key+.42*scatter))*(.065+.91*day);
    dust=mix(dust,dust.bgr*.77,storm*.64);
    gl_FragColor=vec4(dust,alpha);
`

function parcels(capacity: number) {
  const geometry = new T.InstancedBufferGeometry()
  // A shallow curved front narrows the visible intersection with walls.
  const pos=[0,0,1], ix: number[]=[]
  for (let i=0; i<10; i++) {
    const a=i*Math.PI*.2
    pos.push(1.05*Math.cos(a),1.05*Math.sin(a),0)
    ix.push(0,i+1,(i+1)%10+1)
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geometry.setIndex(ix)
  geometry.setAttribute('source',new T.InstancedBufferAttribute(new Float32Array(capacity*4),4))
  geometry.setAttribute('axes',new T.InstancedBufferAttribute(new Float32Array(capacity*4),4))
  geometry.instanceCount=0
  return geometry
}


// A plate has a buried base, a fresh shear face, a chipped arris and a
// weathered top. Vary the corners for every piece in the vertex shader.
function flakes(capacity: number, low: boolean) {
  const g=new T.InstancedBufferGeometry()
  const pos:number[]=[], ix:number[]=[]
  const n=low ? 5 : 7
  for (let j=0; j<3; j++) {
    for (let i=0; i<n; i++) {
      const a=i*Math.PI*2/n
      const r=j===0 ? .83 : j===1 ? 1 : .81
      pos.push(Math.cos(a)*r,[0,.74,1][j],Math.sin(a)*r)
      const k=j*n+i, h=j*n+(i+1)%n
      if (j<2) ix.push(k,k+n,h,h,k+n,h+n)
      else ix.push(k,3*n,h)
    }
  }
  pos.push(-.1,1.035,.12)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('ejection',new T.InstancedBufferAttribute(new Float32Array(capacity*4),4))
  g.setAttribute('piece',new T.InstancedBufferAttribute(new Float32Array(capacity*4),4))
  g.setIndex(ix)
  g.computeVertexNormals()
  g.instanceCount=0
  return g
}

const detach = /* glsl */ `
  float t=max(0.,clock-ejection.w);
  vec2 dir=piece.xy;
  float width=abs(piece.z), k=piece.w;
  float lip=step(piece.z,.0);
  float a=fract(k*61.2), b=fract(k*39.7), c=fract(k*42.4);
  float roll=1.-exp(-8.*t);
  float impulse=motion*(.48+.52*b);
  float duration=.24+.38*c;
  float h=t/duration;
  float kick=max(0.,h*(1.-h))+.57*max(0.,(h-1.)*(1.41-h));
  float echo=sin(22.*t)*exp(-36.*(t-1.35)*(t-1.35));
  float bed=ejection.y;
  // The sampled terrain point is the end of the travel. Do not leave blocks
  // suspended above the steep side of the cut once the impulse dies away.
  vec2 loc=ejection.xz+dir*(roll-1.)*width*(.16+.45*c);
  float viewDistance=length(cameraPosition-(modelMatrix*vec4(loc.x,bed,loc.y,1.)).xyz);
  float lod=1.-smoothstep(width*390.+40.,width*715.+65.,viewDistance);
  float rise=smoothstep(0.,.079,t)*lod*smoothstep(.21,1.23,viewDistance);
  float jag=fract(sin(dot(normalize(position.xz),vec2(49.,16.))+k)*331.3);
  vec2 edge=position.xz*(.45+jag*.59);
  float tilt=(edge.x*(a-.44)+edge.y*(b-.36))*.34-.17*lip*edge.x;
  float top=position.y*(.23+.32*b+.22*jag);
  float lifted=impulse*(kick*.94+echo*.042);
  vec2 offset=mat2(dir.x,dir.y,-dir.y,dir.x)*vec2(edge.x,edge.y*(.39+1.12*a));
  vec3 transformed=vec3(loc.x,bed-.035,loc.y);
  transformed+=rise*width*vec3(offset.x,top+tilt+lifted,offset.y);
  transformed.y-=1.2*(1.-rise);
  flake=vec4(position.xz+position.y*vec2(.31,.23),position.y,k);
  flake.xy=flake.xy*width*.38+vec2(a,b);
`

function piecesMaterial(slot: Slot) {
  const material=new T.MeshStandardMaterial({roughness:.93,flatShading:true})
  material.name='Weathered asphalt / split aggregate'
  const surf={value:slot.grain}, detail={value:slot.grain}, ready={value:0}
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{clock:slot.clock,motion:slot.motion,stone:surf,relief:detail,scanned:ready})
    shader.vertexShader=`
      uniform float clock,motion;
      attribute vec4 ejection, piece;
      varying vec4 flake;
    `+shader.vertexShader.replace('#include <begin_vertex>',detach)
    shader.fragmentShader=`
      varying vec4 flake;
      uniform sampler2D stone, relief;
      uniform float scanned;
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 raw=texture2D(stone,flake.xy).rgb;
      float cap=smoothstep(.8,.96,flake.z);
      vec3 grit=mix(vec3(.135),raw,scanned);
      vec3 ash=mix(vec3(.98,.904,.81),vec3(.387,.412,.463),cap);
      diffuseColor.rgb=ash*(grit+.048)*(.59+.55*flake.w)*(.41+.59*flake.z);
    `).replace('#include <normal_fragment_maps>',`
      vec2 bump=texture2D(relief,flake.xy).rg*2.-1.;
      normal=normalize(normal+mat3(viewMatrix)*vec3(bump.x,.0,bump.y)*.48*scanned);
    `)
  }
  return {material, borrow(m: T.MeshStandardMaterial) {
    // Shared scans stay owned by Scars. No second texture load or disposal.
    surf.value=m.map ?? slot.grain
    detail.value=m.normalMap ?? slot.grain
    ready.value=m.map && m.normalMap ? 1 : 0
  }}
}


// The surface owner mounts its latest mesh before the anomaly listener runs.
// Require the shoulder signature so an older crater is never read as a fault.
function activeRidge(ctx:Context) {
  const layers=ctx.root.getObjectByName('Ruptured pavement')?.children
  const last=layers?.[layers.length-1]
  if (!(last instanceof T.Mesh) || !(last.material instanceof T.MeshStandardMaterial)) return
  const surface=last.geometry as T.BufferGeometry
  const p=surface.getAttribute('position'), r=surface.getAttribute('rupture')
  if (!r || r.count<8 || r.count%8 || !p || p.count!==r.count) return
  if (Math.abs(r.getX(0)-1.12)>.002 || Math.abs(r.getX(3)-.28)>.002) return
  return {p,r,material:last.material}
}

export function quake(slot:Slot, ctx:Context, low:boolean) {
  const dust=parcels(low ? 260 : 565)
  const air=slot.mesh(dust,'Ground rolling dust',dustVertex,dustFragment,{transparent:true},1)
  air.frustumCulled=false
  const breeze=new T.Vector2()
  air.material.uniforms.breeze={value:breeze}
  const sources=dust.getAttribute('source'), axes=dust.getAttribute('axes')
  const aggregate=flakes(low ? 500 : 1340,low)
  const shader=piecesMaterial(slot)
  const rubble=new T.Mesh(aggregate,shader.material)
  rubble.name='Seismic spall'
  rubble.receiveShadow=true
  // Three cannot infer the offsets from the custom instanced attributes.
  const bounds=aggregate.boundingSphere=new T.Sphere(new T.Vector3(),0)
  slot.root.add(rubble)
  const ejection=aggregate.getAttribute('ejection') as T.InstancedBufferAttribute
  const piece=aggregate.getAttribute('piece') as T.InstancedBufferAttribute
  // Scars handles a new impact first. Retire pieces whose supporting surface
  // has been excavated, including those left by an already completed quake.
  slot.refreshGround=()=>{
    if(!ctx.groundDamage) return
    const origin=slot.root.position
    let n=aggregate.instanceCount
    for(let i=n-1;i>=0;--i) {
      if (ctx.groundDamage(origin.x+ejection.getX(i),origin.z+ejection.getZ(i))===undefined) continue
      ejection.copyAt(i,ejection,--n)
      piece.copyAt(i,piece,n)
    }
    if(n===aggregate.instanceCount) return
    aggregate.instanceCount=n
    ejection.needsUpdate=piece.needsUpdate=true
    slot.marked=rubble.visible=n>0
    if(!slot.current && !n) slot.root.visible=false
  }
  slot.prepare=(d:Disaster)=>{
    breeze.copy(ctx.frame.wind)
    const rand=rng(d.seed)
    const gravel=rng(d.seed^0x712b38a1)
    const ridge=activeRidge(ctx)
    const strength=Math.sqrt(d.strength)
    const birth=ctx.frame.time-d.age
    let count=0, chips=0, extent=0
    function dry(x:number,z:number) {
      return Math.max(Math.abs(x),Math.abs(z))<ctx.city.map.radius && !ctx.city.waterAt(x,z)
    }
    const ventLimit=sources.count-(low ? 85 : 208)
    function vent(x:number,z:number,tx:number,tz:number,t:number,length:number,speed:number) {
      if (count>=ventLimit || !dry(x,z)) return
      sources.setXYZW(count,x-d.x,z-d.z,t,rand())
      axes.setXYZW(count++,tx,tz,length,speed*strength)
    }
    if (ridge) {
      const {p,r}=ridge
      shader.borrow(ridge.material)
      for (let i=0; i<p.count; i+=8) {
        const dx=p.getX(i+7)-p.getX(i), dz=p.getZ(i+7)-p.getZ(i)
        const span=Math.hypot(dx,dz)
        if (span<.4) continue
        const nx=dx/span, nz=dz/span
        const x=p.getX(i)+dx/2.15, z=p.getZ(i)+dz/2.15
        const time=r.getZ(i)-birth+.077
        if (time<0 || time>4.6) continue
        if (span>5 || rand()<(low ? .28 : .71)) {
          const s=(rand()-.5)*span*.83
          vent(x+nx*s,z+nz*s,-nz,nx,time,4+rand()*9+span*.26,3+rand()*4+span*.37)
          if (rand()<(low ? .11 : .42)) {
            vent(x-nx*s,z-nz*s,-nz,nx,time+.73+.84*rand(),6+8*rand(),2.5+rand()*5)
          }
        }
        // Spall is concentrated near the high-stress part of the break, not
        // on the attenuated tips. Limit long strips to their own segment.
        const highStress=span>8 || Math.hypot(x-d.x,z-d.z)<85
        const n=low ? (highStress ? 4 : 1) : (highStress ? 11 : 3)
        const linked=i>=8 && Math.abs(r.getZ(i)-r.getZ(i-8))<.073 &&
          Math.hypot(p.getX(i-8)-p.getX(i),p.getZ(i-8)-p.getZ(i))<19
        for (let j=0; j<n && chips<piece.count; j++) {
          const sign=gravel()>.5 ? 1 : -1
          const lip=j%3!==0
          const edge=i+(sign>0 ? (lip ? 5 : 7) : (lip ? 2 : 0))
          const u=linked ? gravel() : 0, prev=linked ? edge-8 : edge
          // Take barycentric samples on the existing shoulder triangles. The
          // central cleft and its rising lips remain wholly owned by Scars.
          const k=sign>0 ? prev : edge, adjacent=lip ? k+sign : k
          const side=lip ? (sign>0 ? u : 1-u)*gravel()*.64 : 0
          const across=lip ? 0 : sign*(.04+gravel()*.92)
          const a=p.getX(edge)*(1-u)+p.getX(prev)*u+nx*across+(p.getX(adjacent)-p.getX(k))*side
          const b=p.getZ(edge)*(1-u)+p.getZ(prev)*u+nz*across+(p.getZ(adjacent)-p.getZ(k))*side
          const w=.11+Math.min(lip ? .68 : .48,span*.13)*gravel()**1.8
          if (!dry(a,b) || !dry(a+nx*sign*w*1.8,b+nz*sign*w*1.8)) continue
          const y=lip ? (1-u)*p.getY(edge)+u*p.getY(prev)+(p.getY(adjacent)-p.getY(k))*side-.12*w : .048
          if (ctx.groundDamage?.(a,b)!==undefined) continue
          extent=Math.max(extent,(a-d.x)**2+(b-d.z)**2+y*y)
          ejection.setXYZW(chips,a-d.x,Math.max(.05,y),b-d.z,time+.15*gravel())
          piece.setXYZW(chips++,nx*sign,nz*sign,lip ? -w : w,gravel())
        }
      }
    }

    // Reservoir sampling across street segments avoids favouring map tile order.
    // The release migrates along the street independently of the main fracture.
    const budget=sources.count-count, close=low ? 15 : 32
    const first=count, near:number[]=[]
    let candidates=0
    for (const road of ctx.city.map.roads ?? []) {
      if (road.bridge || road.width<4) continue
      for (let j=1; j<road.path.length; j++) {
        const [ax,az]=road.path[j-1], [bx,bz]=road.path[j]
        if (Math.min(ax,bx)>d.x+d.radius || Math.max(ax,bx)<d.x-d.radius ||
            Math.min(az,bz)>d.z+d.radius || Math.max(az,bz)<d.z-d.radius) continue
        const len=Math.hypot(bx-ax,bz-az)
        if (len<5) continue
        const u=(bx-ax)/len, v=(bz-az)/len, n=Math.ceil(len/39)
        for (let k=0;k<n;k++){
          const h=len*(k+.2+.6*rand())/n,side=(rand()-.5)*road.width
          const x=ax+h*u-v*side,z=az+h*v+u*side
          const distance=Math.hypot(x-d.x,z-d.z)
          if (distance>d.radius) continue
          if (distance<80 && near.length<close*6 && dry(x,z)) {
            near.push(x-d.x,z-d.z,.15+distance*2.91/d.radius+rand()*.11,u,v,Math.min(22,len/n*.66+4))
            continue
          }
          const index=++candidates<=budget-close ? candidates-1 : Math.floor(rand()*candidates)
          if (index>=budget-close || !dry(x,z)) continue
          const i=Math.min(first+index,count)
          sources.setXYZW(i,x-d.x,z-d.z,.15+distance*2.91/d.radius+rand()*.31,rand())
          axes.setXYZW(i,u,v,Math.min(31,len/n*.75+4),-(4.5+rand()*6.25)*strength)
          if (i===count) ++count
        }
      }
    }
    for (let i=0;i<near.length;i+=6) {
      sources.setXYZW(count,near[i],near[i+1],near[i+2],rand())
      axes.setXYZW(count++,near[i+3],near[i+4],near[i+5],-(3+rand()*4.75)*strength)
    }
    dust.instanceCount=count
    sources.needsUpdate=axes.needsUpdate=true
    bounds.radius=Math.sqrt(extent)+4
    aggregate.instanceCount=chips
    ejection.needsUpdate=piece.needsUpdate=true
    slot.marked=rubble.visible=chips>0
  }
  slot.animate=(_,age)=>{
    air.visible=dust.instanceCount>0 && age<6
  }
}

