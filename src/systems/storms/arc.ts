import * as THREE from 'three'
import { rng } from '../../core/math'

// Evaluate the glow as a sum of short luminous segments. A conventional
// extruded strip folds over itself at sharp bends, leaving bright spikes.
const vertexShader = /* glsl */`
attribute vec3 startPoint, endPoint;
attribute vec4 channel;
uniform float uPixel, uStrength;
varying vec3 vLocal;
varying vec4 vChannel;
varying float vRange;
void main() {
  vec4 a = modelViewMatrix*vec4(startPoint,1.);
  vec4 b = modelViewMatrix*vec4(endPoint,1.);
  float t = .5 + .5*position.y;
  vec4 eye = mix(a,b,t);
  if(channel.w<0.) {
    // Only draw the compact incandescent contact here. The broad glow is
    // integrated to the first opaque surface by the city compositor.
    eye.xy += position.xy*4.2*uStrength;
    eye.z += min(1.2,max(0.,-eye.z-.2));
    vLocal = position;
  } else {
    // Orthogonal basis on a plane through the middle of the segment.
    float depth = max(.1,-.5*(a.z+b.z));
    vec2 dir = (b.xy/max(.1,-b.z)-a.xy/max(.1,-a.z))*depth;
    float len = max(.0001,length(dir));
    dir /= len;
    float pixel = depth*uPixel/projectionMatrix[1].y;
    float width = clamp(channel.x*uStrength,.52*pixel,4.5*pixel);
    vec2 ext = position.xy*9.;
    vLocal = vec3(ext.x,ext.y+t*len/width,len/width);
    eye.xy += width*(dir*ext.y + vec2(-dir.y,dir.x)*ext.x)*max(.1,-eye.z)/depth;
  }
  vChannel = channel;
  vRange = -eye.z;
  gl_Position = projectionMatrix*eye;
}
`

const fragmentShader = /* glsl */`
uniform float uReach, uPulse, uTail, uStroke;
varying vec3 vLocal;
varying vec4 vChannel;
varying float vRange;
#include <fog_pars_fragment>

// Approximate the line integral of a Gaussian emitter. The two neighbouring
// segments each contribute half the light at a joint regardless of angle.
float band(float width) {
  vec2 ends = vec2(vLocal.y, vLocal.z-vLocal.y)/width;
  float dist2 = vLocal.x*vLocal.x/(width*width);
  vec2 weight = ends * inversesqrt(vec2(.51)+ends*ends);
  return .5*(weight.x+weight.y)*exp(-dist2);
}
void main() {
  float fresh = uPulse, tail = uTail;
  float hot, blue;
  if(vChannel.w<0.) {
    float dst2 = dot(vLocal.xy,vLocal.xy);
    hot = exp(-19.*dst2);
    blue = .77*exp(-8.5*dst2);
    fresh *= smoothstep(.98,1.,uReach);
    tail *= .35;
  } else {
    // Return strokes follow the ionized primary channel. Cold branches
    // briefly re-ignite and then decay more rapidly than the hot core.
    float path = vChannel.w==0. ? 1. : .0;
    float conducting = abs(vChannel.w-uStroke)<.25 ? 1. : .064;
    float branch = mix(conducting*sqrt(uPulse),1.,path);
    fresh *= branch*vChannel.z*(1.-smoothstep(uReach-.015,uReach+.003,vChannel.y));
    tail *= vChannel.z*mix(.073*conducting,1.,path);
    hot = band(.68);
    blue = .49*band(2.13)+.15*band(4.85);
  }
  float haze = smoothstep(.75,5.,vRange);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      haze *= exp(-.44*fogDensity*fogDensity*vRange*vRange);
    #else
      haze *= 1.-smoothstep(fogNear,fogFar,vRange);
    #endif
  #endif
  vec3 energy = vec3(6.21,6.80,8.1)*hot*fresh + vec3(.76,1.35,2.77)*blue*fresh
    + vec3(.31,.42,1.12)*tail*(hot+.74*blue);
  gl_FragColor = vec4(energy*haze,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
// In-place midpoint displacement. Smaller steps retain enough sideways
// displacement to produce a forked leader even when viewed up close.
function leader(p: Float32Array, n: number, random: () => number,
                x: number, y: number, z: number, ex: number, ey: number, ez: number) {
  p[0]=x; p[1]=y; p[2]=z
  p[3*n]=ex; p[3*n+1]=ey; p[3*n+2]=ez
  let spread = .168*Math.hypot(ex-x,ey-y,ez-z)
  for (let step=n; step>1; step/=2) {
    for (let j=0; j<n; j+=step) {
      const a=3*j, b=3*(j+step), m=(a+b)/2
      p[m]=(p[a]+p[b])*.5 + spread*(2*random()-1)
      p[m+1]=(p[a+1]+p[b+1])*.5 + spread*(random()-.5)*.72
      p[m+2]=(p[a+2]+p[b+2])*.5 + spread*(2*random()-1)
    }
    spread *= .565
  }
}

export function arc(mobile: boolean) {
  const n = mobile ? 64 : 256
  const forks = mobile ? 8 : 12
  const length = mobile ? 16 : 32
  const twigs = mobile ? 1 : 2
  const sub = length/2
  const segments = n + forks*(length+twigs*sub)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.instanceCount=segments+1
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, -1,1,0, 1,1,0
  ],3))
  geometry.setIndex([0,1,2,2,1,3])
  function buffer(name: string, size: number) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(size*(segments+1)),size)
    a.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name,a)
    return a
  }
  const from=buffer('startPoint',3), to=buffer('endPoint',3), channels=buffer('channel',4)
  let count=0
  const main = new Float32Array(3*(n+1))
  const branch = new Float32Array(3*(length+1))
  const twig = new Float32Array(3*(sub+1))
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: true,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uReach: {value:0}, uPixel: {value:1/540}, uPulse: {value:0}, uTail: {value:0},
      uStroke: {value:1}, uStrength: {value:1}
    }
  })
  material.forceSinglePass = true
  const mesh = new THREE.Mesh(geometry,material)
  mesh.name = 'Return stroke'
  const bounds = geometry.boundingSphere = new THREE.Sphere()

  function ribbon(p: Float32Array, steps: number, start: number, end: number, width: number, stroke: number) {
    for (let i=0;i<steps;i++) {
      const f=(i+.5)/steps, j=3*i
      const taper = stroke===0 ? .91+.15*f : 1-.89*f
      const weight = stroke===0 ? Math.min(1,f*9) : taper*(.19+.83*width)
      from.setXYZ(count,p[j],Math.max(0,p[j+1]),p[j+2])
      to.setXYZ(count,p[j+3],Math.max(0,p[j+4]),p[j+5])
      channels.setXYZW(count++,width*taper, start+f*(end-start), weight, stroke)
    }
  }
  function rebuild(seed: number, x: number, height: number, z: number) {
    count=0
    leader(main,n,rng(seed),x,height,z,0,0,0)
    ribbon(main,n,0,1,1.25,0)
    const bearing = rng(seed^0x99bc2)()*Math.PI*2
    for (let j=0;j<forks;j++) {
      // Opposing discharges beneath the shelf and two competing leaders
      // flare on different strokes. Shorter side channels radiate outward.
      // Independent seeds keep large forks in place across detail tiers.
      const random = rng(seed^Math.imul(j+1,0x9e3779b1))
      const crawl = j===0 || j===4
      const deep = j===1 || j===3
      const root = Math.floor(n*(crawl ? .049+.112*random() : deep ? .19+.31*random() : .13+.75*random()))
      const side = crawl || deep ? (j===4 || j===3 ? Math.PI : 0) : j*2.40
      const b=3*root, angle=bearing + side + (random()-.5)*(crawl ? 1.5 : 2.43)
      const len = height*(crawl ? .44+.35*random() : deep ? .21+.25*random() : .054+.165*random())
      const drop = crawl ? len*(.03+.39*random()) : deep ? main[b+1]*(.60+.37*random()) : len*(.33+.88*random())
      const start=root/n, finish=Math.min(.997,start+Math.hypot(drop,len)/height)
      const stroke=1+j%3
      leader(branch,length,random,main[b],main[b+1],main[b+2],
        main[b]+Math.cos(angle)*len, Math.max(4,main[b+1]-drop),main[b+2]+Math.sin(angle)*len)
      ribbon(branch,length,start,finish,(deep ? .82 : crawl ? .69 : .29)+random()*.24,stroke)
      for (let s=0;s<twigs;s++) {
        const m=Math.floor(length*(.08+random()*.72)), a=3*m
        const course=angle+(s===0?1:-1)*(.38+random()), reach=len*(.128+random()*.35)
        leader(twig,sub,random,branch[a],branch[a+1],branch[a+2],
          branch[a]+Math.cos(course)*reach,Math.max(2,branch[a+1]-reach*(random()-.13)),branch[a+2]+Math.sin(course)*reach)
        ribbon(twig,sub,start+m/length*(finish-start),finish,.18+.17*random(),stroke)
      }
    }
    // Local ionisation of the air at the attachment point, in the same draw.
    channels.setXYZW(count,1,1,1,-1)
    bounds.center.set(x*.5,height*.5,z*.5)
    bounds.radius=height*1.42
    from.needsUpdate=to.needsUpdate=channels.needsUpdate=true
  }
  return {mesh,rebuild}
}

