import {
  AdditiveBlending, CustomBlending, DataTexture, DoubleSide, DstColorFactor,
  DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute,
  InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh,
  OneFactor, RepeatWrapping, ShaderMaterial, Vector4,
} from 'three'
import type { Group } from 'three'
import { rng } from '../../core/math'

/** Small repeatable height field, independent octaves for the binder, puddle
 * edges and the coarse aggregate. Mipmaps keep glints stable on narrow streets. */
export function surface() {
  const n = 256, data = new Uint8Array(n * n * 4)
  const random = rng(200935)
  const lattice = Float32Array.from({length: n * n}, random)
  function noise(x: number, y: number, pitch: number) {
    const i = Math.floor(x / pitch), j = Math.floor(y / pitch), mask = n / pitch - 1
    const u = x / pitch - i, v = y / pitch - j
    const a = i & mask, b = (i + 1) & mask, c = (j & mask) * n, d = ((j + 1) & mask) * n
    const s = u*u*(3-2*u), t = v*v*(3-2*v)
    return (lattice[a+c]*(1-s) + lattice[b+c]*s)*(1-t) + (lattice[a+d]*(1-s) + lattice[b+d]*s)*t
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x
    data[i*4] = lattice[i] * 255
    data[i*4+1] = noise(x,y,2)*162 + noise(x,y,4)*93
    data[i*4+2] = noise(x,y,32)*135 + noise(x,y,8)*74 + noise(x,y,4)*46
    data[i*4+3] = random()*255
  }
  const map = new DataTexture(data, n, n)
  map.name = 'Streetlight / aggregate'
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export function uniforms() {
  return {
    lighting: { value: new Vector4() }, // luminaires, wet film, daylight, storm
    cityTime: { value: 0 },
    grit: { value: surface() },
    backbuffer: { value: false },
  }
}

const common = /* glsl */ `
uniform vec4 lighting;
uniform float cityTime;
varying vec3 tint;
varying vec2 uvLight;
varying vec2 streetXZ;
varying vec4 shaping;
`
const vertex = /* glsl */ `
attribute vec4 source;
attribute vec4 lamp;
vec3 chroma(float warm) {
  return mix(vec3(.84,.935,1.),vec3(1.,.459,.139),warm);
}
float haze(float d) {
  float air = d * (.000405 + lighting.w*.00032);
  return exp(-air*air);
}
`
const fragment = /* glsl */ `
uniform sampler2D grit;
uniform bool backbuffer;
float square(float a) {return a*a;}
`
const out = /* glsl */ `
  gl_FragColor=vec4(max(light,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

// Multiply the already shaded receiver in linear HDR. Road paint, manholes,
// cracks, granite joints and contact shadows retain their own contrast.
export const pool = {
  vert: /* glsl */ `
  void main() {
    float d=distance(cameraPosition,vec3(source.x,4.,source.y));
    vec2 dir=source.zw;
    bool walk=position.z>.5;
    bool shop=lamp.z>1.5;
    bool junction=lamp.z>.5 && !shop;
    float range=shop?max(1.25,lamp.w*.5):1.;
    float height=walk?.166:.030;
    float row=walk?-4.96+2.91*position.y:position.y*8.92+.62;
    uvLight=vec2(position.x*(walk?12.:17.8),row);
    if (junction) uvLight=vec2(position.x*10.3,position.y*6.);
    if (shop) uvLight=vec2(position.x*(range+2.15),(position.y+1.)*2.85);
    streetXZ=source.xy+dir*uvLight.y+vec2(dir.y,-dir.x)*uvLight.x;
    vec3 warm=mix(vec3(9.85,7.24,5.83),vec3(16.6,4.78,.77),lamp.y);
    float night=lighting.x;
    float gain=lamp.x*night*haze(d);
    if (junction) {
      // The mast arm is at the edge of the intersection. Light the landing
      // and crossing on its approach without painting duplicate white bars.
      warm=vec3(4.82,3.35,2.36);
      gain*=1.-smoothstep(115.,260.,d);
    }
    if (shop) {
      gain*=1.-smoothstep(37.,69.,d);
      warm=mix(vec3(5.,2.1,.56),vec3(3.23,1.86,1.23),lamp.y);
    }
    if (walk && !shop) gain*=.49*(1.-smoothstep(95.,198.,d));
    if (walk && junction) gain=0.;
    if (shop && !walk) gain=0.;
    float dimmer=1.-.7*smoothstep(.01,.55,lighting.z);
    float air=1.-.54*smoothstep(300.,1450.,d);
    // Bound the gain where two opposite arms cover the same lane.
    tint=(pow(1.+warm*1.56,vec3(.535))-1.)*gain*dimmer*air;
    shaping=vec4(walk?1.:0.,lamp.z,range,lighting.y);
    vec3 point=vec3(streetXZ.x,height,streetXZ.y);
    gl_Position=gain<.001?vec4(2.,0.,0.,1.):projectionMatrix*viewMatrix*vec4(point,1.);
  }`,
  frag: /* glsl */ `
  void main() {
    float x=abs(uvLight.x), y=uvLight.y;
    float fall;
    if (shaping.y>1.5) {
      // Soft-edged rectangular spill from the whole window, with darker
      // divisions at the mullions and a warm sill.
      float w=shaping.z;
      float pane=1.-smoothstep(w*.88,w+.3+y*.31,x);
      float center=1.-smoothstep(.0,5.7,y);
      fall=pane*center*center*(.81+.19*smoothstep(.04,.23,abs(fract(x/1.41)-.5)+y*.074));
    } else if (shaping.y>.5) {
      float zone=square((uvLight.x-1.21)/8.96)+square(y/5.86);
      fall=square(max(0.,1.-zone));
    } else {
      // Broad asymmetric road optic, with the two main lobes down the curb
      // line and a much faster cutoff on the house side.
      float r=square(x/17.7)+square((y-.62)/8.82);
      float shoulder=smoothstep(.0,5.,x)*(1.-smoothstep(6.,14.,x));
      fall=square(max(0.,1.-r))*(.71+.31*shoulder);
      fall*=1.-smoothstep(4.55,8.35,-y);
      if (shaping.x>.5) fall*=(1.-smoothstep(9.,12.,x))*smoothstep(2.06,2.52,-y);
    }
    vec3 gain=tint*fall;
    if (backbuffer) {
      // An 8-bit backbuffer clamps incoming factors to 1 before blending,
      // so compensate with a textured sRGB lift.
      vec4 surface=texture2D(grit,streetXZ*.141);
      gain*=vec3(.052,.055,.048)*(.73+.24*surface.r+.3*surface.g);
    }
    gl_FragColor=vec4(gain,0.);
  }`,
}

// Add just the scattered light around the real lens. At high altitude a small
// analytic core replaces the subpixel luminous face after fixture culling.
export const lens = {
  vert: /* glsl */ `
  void main() {
    bool signal=lamp.z>.5;
    float t=mod(cityTime+lamp.w,24.);
    float ph=t>10.25?1.:(t>8.65?0.:-1.);
    vec2 dir=vec2(source.w,-source.z);
    vec3 p=vec3(source.x,7.504,source.y);
    if (signal) p+=vec3(dir.x*.226,-1.854+ph*.311,dir.y*.226);
    vec3 toEye=cameraPosition-p;
    float dist=length(toEye);
    float horizon=1.-smoothstep(1.6,15.,toEye.y);
    float bulb=lighting.x;
    float strength=lamp.x*haze(dist);
    vec3 rgb=chroma(lamp.y);
    if (signal) {
      rgb=ph>0.?vec3(1.,.028,.01):(ph<0.?vec3(.015,1.,.49):vec3(1.,.38,.02));
      strength*=smoothstep(.14,.63,dot(dir,toEye.xz)/max(.01,dist))*(1.-smoothstep(170.,337.,dist));
      bulb=(.54+.46*bulb)*smoothstep(0.,.19,bulb);
    }
    tint=rgb*strength*bulb;
    vec4 eye=viewMatrix*vec4(p,1.);
    float size=signal?.775:1.61;
    float angular=signal?.0077:.0082;
    size=length(vec2(size,angular*dist));
    uvLight=position.xy;
    shaping=vec4(smoothstep(24.,224.,dist),horizon,signal?1.:0.,lighting.w);
    eye.xy+=uvLight*size;
    gl_Position=strength<.001?vec4(2.,0.,0.,1.):projectionMatrix*eye;
  }`,
  frag: /* glsl */ `
  void main() {
    vec2 v=abs(uvLight);
    float r2=dot(v,v);
    float veil=exp(-r2*6.6)*.022+exp(-r2*37.)*.089;
    float core=exp(-r2*133.)*(.14+1.9*shaping.x);
    float spoke=exp(-v.y*85.-v.x*5.9)*.145;
    float uplight=mix(1.,.54,shaping.z);
    float iris=mix(.64,1.,shaping.y);
    vec3 light=tint*uplight*iris*(veil*(1.+1.7*shaping.w)+core+spoke);
  `+out,
}

// A soft cross-section normal to the line of sight. No contribution above
// the housing, and no camera-facing cone when viewed vertically from orbit.
export const mist = {
  vert: /* glsl */ `
  void main() {
    float h=(1.-position.y)*.5;
    float y=7.505-7.32*h;
    vec2 sight=cameraPosition.xz-source.xy;
    float d=max(.01,length(sight));
    vec2 tangent=vec2(sight.y,-sight.x)/d;
    vec2 p=source.xy+tangent*position.x*(.24+6.78*h)+source.zw*(.46*h);
    float slope=(cameraPosition.y-7.5)/d;
    tint=chroma(lamp.y)*lamp.x*lighting.x*(1.-smoothstep(.07,.65,slope));
    tint*=smoothstep(.03,.93,d);
    // Interpolate absolute metres. Interpolating [-1,1] on the tapered quad
    // would put a diagonal crease through the middle of each beam.
    uvLight=vec2(position.x*(.24+6.78*h),h);
    shaping.x=lighting.w;
    gl_Position=projectionMatrix*viewMatrix*vec4(p.x,y,p.y,1.);
  }`,
  frag: /* glsl */ `
  void main() {
    float core=exp(-square(uvLight.x/(.24+6.78*uvLight.y))*6.53);
    float fall=(1.-smoothstep(.54,1.,uvLight.y))/(1.+uvLight.y*8.);
    float haze=.039+shaping.x*.083;
    vec3 light=tint*core*fall*haze;
  `+out,
}

// Reflect each source in a horizontal wet film. The centre is the ray to the
// mirrored luminaire intersecting the street. Spread along the ray to model
// the distribution of surface slopes, with all irregularity in world space.
export const sheen = {
  vert: /* glsl */ `
  void main() {
    vec2 line=source.xy-cameraPosition.xz;
    float d=max(.01,length(line));
    vec2 dir=line/d;
    float ground=source.z<0.?.169:.035;
    float eye=max(.02,cameraPosition.y-ground);
    float height=abs(source.z);
    float fraction=eye/(eye+height);
    float lo=max(.035,fraction*(.12+.18*lighting.y));
    float hi=min(.994,fraction+.49+.093*lighting.y);
    float along=mix(lo,hi,position.y*.5+.5);
    float radius=source.w+.012*d;
    vec2 p=cameraPosition.xz+dir*d*along+vec2(dir.y,-dir.x)*position.x*radius*3.6;
    streetXZ=p;
    uvLight=vec2(position.x*3.6,along-fraction);
    shaping=vec4(along,lo,hi,radius);
    tint=lamp.rgb*lamp.w;
    gl_Position=projectionMatrix*viewMatrix*vec4(p.x,ground,p.y,1.);
  }`,
  frag: /* glsl */ `
  void main() {
    vec4 rock=texture2D(grit,streetXZ*.112);
    vec4 gravel=texture2D(grit,streetXZ*.359);
    float film=texture2D(grit,streetXZ*.039).b;
    float wet=lighting.y;
    float moisture=smoothstep(.27,.81,film+.29*(rock.b-.46)+wet*.17);
    float water=wet*(.28+.89*moisture);
    float warp=(rock.g-.5)*.8+(gravel.r-.5)*.48+(rock.b-.5)*.65;
    float st=uvLight.x+warp;
    float gritMask=clamp((rock.r-.38)*2.5+(gravel.g-.43)*1.88+.17,.0,1.6);
    float d=uvLight.y+warp*.17;
    float k=2.83+water*4.;
    float strip=exp(-square(st)*k-square(d)*22.);
    float spot=exp(-square(st)*17.-square(d)*57.);
    float haze=exp(-square(st)*1.57-square(d)*11.);
    float edge=smoothstep(shaping.y,shaping.y+.057,shaping.x)*(1.-smoothstep(shaping.z-.11,shaping.z,shaping.x));
    float energy=(haze*.27+strip*.54+spot*1.23)*(.1+gritMask*1.31)*water*edge;
    vec3 light=tint*energy;
    if (backbuffer) light*=.69;
  `+out,
}

type Program = { vert:string; frag:string }
export class Batch {
  readonly geo = new InstancedBufferGeometry()
  readonly mesh: Mesh<InstancedBufferGeometry,ShaderMaterial>
  readonly source: InstancedBufferAttribute
  readonly lamp: InstancedBufferAttribute
  count = 0

  constructor(group: Group, title: string, readonly capacity: number, program: Program,
              shared: ReturnType<typeof uniforms>, order: number) {
    const diffuse = program === pool
    const quad = (walk: number) => [-1,-1,walk,1,-1,walk,1,1,walk,-1,1,walk]
    const data = diffuse ? [...quad(0),...quad(1)] : quad(0)
    this.geo.setAttribute('position',new Float32BufferAttribute(data,3))
    this.geo.setIndex(diffuse ? [0,1,2,0,2,3,4,5,6,4,6,7] : [0,1,2,0,2,3])
    this.geo.instanceCount=0
    const buffer=()=>new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
    this.geo.setAttribute('source',this.source=buffer())
    this.geo.setAttribute('lamp',this.lamp=buffer())
    const material = new ShaderMaterial({
      name:'Streetlight / '+title, uniforms: shared, vertexShader: common + vertex + program.vert,
      fragmentShader: common + fragment + program.frag,
      transparent:true, depthWrite:false, side:DoubleSide,
      blending:diffuse ? CustomBlending : AdditiveBlending,
      blendSrc:DstColorFactor,blendDst:OneFactor,
      forceSinglePass:true,
    })
    const mesh=this.mesh=new Mesh(this.geo,material)
    mesh.name=material.name
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    mesh.renderOrder=order
    mesh.onBeforeRender=renderer=>{
      const direct=renderer.getRenderTarget()===null
      shared.backbuffer.value=direct
      if (diffuse) material.blendSrc=direct?OneFactor:DstColorFactor
    }
    group.add(mesh)
  }

  push(x:number,z:number,u:number,v:number, a:number,b:number,c:number,d:number) {
    if(this.count>=this.capacity)return
    this.source.setXYZW(this.count,x,z,u,v)
    this.lamp.setXYZW(this.count++,a,b,c,d)
  }

  flush() {
    this.geo.instanceCount=this.count
    this.mesh.visible=this.count>0
    if (!this.count) return
    for (const attr of [this.source,this.lamp]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,this.count*4)
      attr.needsUpdate=true
    }
  }

  dispose() {
    this.mesh.removeFromParent()
    this.geo.dispose()
    this.mesh.material.dispose()
  }
}

