import * as T from 'three'
import type { Wire } from './layout'

// For y=a cosh((x-b)/a)+c with horizontal separation D, solve the two
// support heights for the offset from the midpoint. Evaluating cosh(u)-
// cosh(v) as a product keeps small sags and short drops precise on phones.
export function catenary(d:number,dy:number,a:number) {
  if(!a || d<.001)return 0
  return Math.asinh(dy/(2*a*Math.sinh(d/(2*a))))
}

export function conductors(low:boolean) {
  const steps=low?14:24,cap=low?520:1060
  const geo=new T.InstancedBufferGeometry()
  const points:number[]=[],triangles:number[]=[]
  for(let i=0;i<=steps;i++) {
    const j=2*i
    points.push(i/steps,-1,0,i/steps,1,0)
    if(i)triangles.push(j-2,j-1,j,j-1,j+1,j)
  }
  geo.setIndex(triangles)
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  function attr(name:string) {
    const a=new T.InstancedBufferAttribute(new Float32Array(cap*4),4).setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name,a)
    return a
  }
  const from=attr('post'),to=attr('terminal'),shape=attr('curve')
  const uniforms={...T.UniformsUtils.clone(T.UniformsLib.fog),pitch:{value:.002},sky:{value:1},limit:{value:low?222:335}}
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,fog:true,uniforms,
    vertexShader:/* glsl */`
    attribute vec4 post,terminal,curve;
    uniform float pitch,limit;
    varying vec4 vStrip;
    varying vec2 vKind;
    #include <fog_pars_vertex>
    void main() {
      float t=position.x;
      vec3 delta=terminal.xyz-post.xyz;
      vec3 p=post.xyz+t*delta, tangent=delta;
      float a=curve.x, k=curve.y, beta=curve.z;
      if(a>0.) {
        p.y=post.y+2.*a*sinh(t*k)*sinh((t-1.)*k+beta);
        tangent.y=2.*a*k*sinh((2.*t-1.)*k+beta);
      }
      vec2 sideways=vec2(delta.z,-delta.x)/max(.01,length(delta.xz));
      p.xz+=sideways*(curve.w*4.*t*(1.-t));
      tangent.xz+=sideways*curve.w*(4.-8.*t);
      if(p.y<.184){ p.y=.184; tangent.y=0.; }
      vec4 mvPosition=modelViewMatrix*vec4(p,1.);
      vec3 n=cross(mvPosition.xyz,mat3(modelViewMatrix)*tangent);
      float perp=max(.001,length(n));
      float pixel=max(.0001,-mvPosition.z*pitch/projectionMatrix[1].y);
      float radius=post.w;
      if(terminal.w>0. && t>.679)radius=.044;
      float coverage=radius/pixel;
      float width=max(.89,coverage+.69);
      mvPosition.xyz+=n/perp*(width*pixel)*position.y;
      gl_Position=projectionMatrix*mvPosition;
      vStrip=vec4(position.y*width,coverage,1.-smoothstep(limit*.39,limit,length(mvPosition.xyz)),t);
      vKind=vec2(terminal.w,post.w);
      #include <fog_vertex>
    }
    `,
    fragmentShader:/* glsl */`
    uniform float sky;
    varying vec4 vStrip;
    varying vec2 vKind;
    #include <fog_pars_fragment>
    void main() {
      float x=abs(vStrip.x);
      float r=vStrip.y;
      float alpha=(1.-smoothstep(max(.0,r-.57),max(.9,r+.57),x))*min(1.,2.55*r)*vStrip.z;
      if(alpha<.012)discard;
      vec3 pigment=vKind.y>.016?vec3(.009,.011,.014):vec3(.024,.022,.02);
      if(vKind.x>.5 && vStrip.w>.703)pigment=vec3(.9,.43,.033);
      vec3 edge=vec3(.052,.054,.055)*smoothstep(.22,1.,vStrip.x/max(.05,r));
      gl_FragColor=vec4((pigment+edge)*sky,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
    `
  })
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geo,mat)
  mesh.name='Catenaries'
  mesh.frustumCulled=false
  mesh.visible=false
  let count=0
  function write(line:Wire,start:T.Vector3,end:T.Vector3,slack:number,swing:number) {
    if(count>=cap)return
    const a=line.tension/(1+slack)
    const d=Math.hypot(end.x-start.x,end.z-start.z)
    if(d<.001)return
    from.setXYZW(count,start.x,start.y,start.z,line.radius)
    to.setXYZW(count,end.x,end.y,end.z,a?0:1)
    shape.setXYZW(count,a,a?d/(2*a):0,catenary(d,end.y-start.y,a),swing)
    count++
  }
  function flush() {
    geo.instanceCount=count
    mesh.visible=count>0
    if(count) for(const buffer of [from,to,shape]) {
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,count*4)
      buffer.needsUpdate=true
    }
    count=0
  }
  return {mesh,write,flush,uniforms,dispose(){geo.dispose();mat.dispose()}}
}

// A handful of hot arc droplets, on ballistic paths from the instant a line
// comes down. No new lights or listeners, and no animation on the wall clock.
export function sparks(low:boolean) {
  const n=low?8:16,cap=low?4:8
  const geo=new T.BufferGeometry()
  const start=new T.BufferAttribute(new Float32Array(n*cap*3),3).setUsage(T.DynamicDrawUsage)
  const fire=new T.BufferAttribute(new Float32Array(n*cap),1).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',start)
  geo.setAttribute('ignition',fire)
  const mat=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{now:{value:0},resolution:{value:540}},
    vertexShader:/* glsl */`
    uniform float now,resolution;
    attribute float ignition;
    varying float heat;
    void main(){
      float id=float(gl_VertexID)+1.;
      float t=clamp(now-ignition,.0,.5);
      float a=fract(.618*id)*6.283185;
      float v=fract(id*.431)*5.+1.;
      vec3 p=position+vec3(v*cos(a),4.*sin(id*1.43)-4.905*t,v*sin(a))*t;
      vec4 view=modelViewMatrix*vec4(p,1.);
      heat=1.-smoothstep(.06,.28+fract(.745*id)*.21,t);
      gl_Position=projectionMatrix*view;
      gl_PointSize=clamp(resolution*.129/max(.01,-view.z),1.45,14.);
    }
    `,
    fragmentShader:/* glsl */`
    varying float heat;
    void main(){
      vec2 p=gl_PointCoord-.5;
      float r=dot(p,p);
      vec3 color=mix(vec3(1.,.23,.025),vec3(.37,.68,1.),smoothstep(.7,1.,heat));
      gl_FragColor=vec4(color*(.43*exp(-21.*r)+8.*exp(-91.*r)),heat);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
    `
  })
  const mesh=new T.Points(geo,mat)
  mesh.name='Insulator sparks'
  mesh.frustumCulled=false
  mesh.visible=false
  let next=0,latest=-Infinity
  function arc(x:number,y:number,z:number,time:number) {
    for(let k=next*n;k<(next+1)*n;k++) {
      start.setXYZ(k,x,y,z)
      fire.setX(k,time)
    }
    next=(next+1)%cap
    latest=time
    start.needsUpdate=fire.needsUpdate=true
  }
  function reset() {
    fire.array.fill(-100)
    fire.needsUpdate=true
    latest=-Infinity
    next=0
    mesh.visible=false
  }
  reset()
  return {mesh,arc,reset,update(time:number,height:number,reduced:boolean) {
    mesh.visible=!reduced && time-latest<.5
    mat.uniforms.now.value=time
    mat.uniforms.resolution.value=height
  },dispose(){mat.dispose();geo.dispose()}}
}
