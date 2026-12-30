/**
 * Visual side of the three cosmic disasters. All distances are metres and all
 * clocks are Disaster.age. No hit dispatch, lights, renderer or terrain edits.
 * Scars owns every terrain cut. Seismic effects read the newly exposed
 * pavement and supply displaced pieces, dust and their secondary motion.
 */
import * as T from 'three'
import { rng } from '../../core/math'
import type { Context, Disaster, Frame, System } from '../../core/types'
import { quake } from './seismic'

const TAU = Math.PI * 2
const IMPACT = 1.55
const BURST = 8
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const attr = (a: number[] | Float32Array, size: number) => new T.Float32BufferAttribute(a, size)

// A filtered tile for the fine radial streaks and a neutral sampler fallback.
function makeGrain() {
  const random = rng(4101)
  const pixels = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < pixels.length; ++i) pixels[i] = random() * 256
  const grain = new T.DataTexture(pixels, 128, 128)
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.magFilter = T.LinearFilter
  grain.minFilter = T.LinearMipMapLinearFilter
  grain.generateMipmaps = true
  grain.needsUpdate = true
  return grain
}

// A single mipmapped volume shared across the fracture, entry and lens passes.
// Sampling in three dimensions lets the gas evolve without rotating a sprite.
function makeVolume(low: boolean) {
  const n = low ? 32 : 64
  const data = new Uint8Array(n*n*n)
  const random = rng(77304)
  for (let i=0; i<data.length; i++) data[i] = random()*256
  const field = new T.Data3DTexture(data,n,n,n)
  field.name = 'Anomaly / turbulent density'
  field.format = T.RedFormat
  field.wrapS = field.wrapT = field.wrapR = T.RepeatWrapping
  field.magFilter = T.LinearFilter
  field.minFilter = T.LinearMipmapLinearFilter
  field.generateMipmaps = true
  field.needsUpdate = true
  return field
}

const common = /* glsl */ `
  uniform float age, seed, day, motion, storm;
  uniform vec3 sun;
  uniform vec2 wind;
  float sq(float v) { return v*v; }
  float sat(float v) { return clamp(v,0.,1.); }
  mat2 turn(float a) { float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
`
const detail = /* glsl */ `
  uniform sampler2D grain;
  uniform highp sampler3D field;
  float cell(vec3 p) { return texture(field,p/FIELD_WIDTH).r; }
  float billow(vec3 p) {
    float a=cell(p);
    float b=cell(p.yzx*2.17+vec3(a,2.,-a));
    #ifdef ANOMALY_LITE
      return .64*a+.36*b;
    #else
      return .51*a+.31*b+.18*cell(p.zxy*4.61+b);
    #endif
  }
  vec4 noise4ch(vec2 p) { return texture2D(grain, p*(1./128.)); }
`
const project = /* glsl */ `
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`
const finish = /* glsl */ `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

// Effects in a slot share uniforms and a lifetime. Inactive slots stay in the
// tree (hidden) so Three's scene compile pass sees all shader variants at boot.
export class Slot {
  root = new T.Group()
  clock = { value: 0 }
  phase = { value: 0 }
  daylight = { value: 1 }
  motion = { value: 1 }
  storm = { value: 0 }
  sun = { value: vec() }
  wind = { value: new T.Vector2() }
  current?: Disaster
  prepare?: (d: Disaster) => void
  refreshGround?: () => void
  animate!: (d: Disaster, age: number) => void
  marked = false
  order = -1

  constructor(readonly name: string, readonly grain: T.Texture, readonly volume: T.Data3DTexture) {
    this.root.name = 'Anomaly / ' + name
    this.root.visible = false
  }

  mesh(geometry: T.BufferGeometry, name: string, vert: string, frag: string,
       settings: T.ShaderMaterialParameters = {}, order = 0) {
    const material = new T.ShaderMaterial({
      name, fog: true,
      defines: this.volume.image.width === 32
        ? { FIELD_WIDTH: '32.', ANOMALY_LITE: 1 } : { FIELD_WIDTH: '64.' },
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        age: this.clock, seed: this.phase, day: this.daylight, motion: this.motion,
        sun: this.sun, wind: this.wind, grain: { value: this.grain },
        storm: this.storm, field: { value: this.volume },
      },
      vertexShader: '#include <fog_pars_vertex>\n' + common + vert + project,
      fragmentShader: '#include <fog_pars_fragment>\n' + common + detail + frag + finish,
      depthWrite: !settings.transparent, ...settings,
    })
    const mesh = new T.Mesh(geometry, material)
    mesh.name = name
    mesh.renderOrder = order
    this.root.add(mesh)
    return mesh
  }

  start(d: Disaster, order: number) {
    this.current = d
    this.order = order
    this.marked = false
    this.phase.value = rng(d.seed)() * TAU
    this.root.position.set(d.x, 0, d.z)
    this.root.visible = true
    this.prepare?.(d)
  }

  render(frame: Frame, expired: boolean) {
    const d = this.current
    if (!d && !this.marked) return
    this.daylight.value = frame.daylight
    this.storm.value = frame.storm ?? 0
    this.sun.value.copy(frame.sun)
    this.wind.value.copy(frame.wind)
    this.motion.value = frame.reducedMotion ? .35 : 1
    if (!d) return
    this.clock.value = expired ? 30 : d.age
    this.animate(d, this.clock.value)
    if (expired || d.age >= d.duration) {
      this.root.visible = this.marked
      this.current = undefined
    }
  }
}

// ---- Accretion flow --------------------------------------------------------
// The primary image is a continuous annulus. Behind the horizon, warp each
// vertex outwards using the positive root of a thin lens approximation. A
// compressed, inverted second image curls under the shadow. Both images carry
// the same flow coordinates, so a clump stays coherent through the caustic.
function accretionGeometry(low: boolean) {
  const n = low ? 96 : 192, m = low ? 12 : 24
  const vertices: number[] = [], indices: number[] = []
  // Blended geometry does not write depth. Submit the far image first so the
  // approaching stream crosses over its lower lobe, even on the single pass.
  for (let image = 1; image >= 0; --image) {
    const start = vertices.length / 3
    const steps = image ? n / 2 : n
    for (let j = 0; j <= m; ++j) {
      const r = 1.28 + 3.42 * j / m
      for (let i = 0; i <= steps; ++i) {
        const a = (i / n + image * .5) * TAU
        vertices.push(r * Math.cos(a), r * Math.sin(a), image)
        const k = start + j * (steps + 1) + i
        if (j < m && i < steps) indices.push(k, k+1, k+steps+1, k+1, k+steps+2, k+steps+1)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', attr(vertices, 3))
  g.setIndex(indices)
  return g
}

// View-aligned basis at the centre of the lens. Correct for perspective when
// off axis and project the lensed half behind the physical, depth-tested sphere.
const lens = /* glsl */ `
  vec4 lensPosition(vec3 p) {
    vec3 c=modelViewMatrix[3].xyz;
    float radius=length(modelViewMatrix[0].xyz);
    float d=max(.001,length(c));
    vec3 axis=-c/d;
    vec3 right=normalize(vec3(axis.z+.00001,0.,-axis.x));
    vec3 up=cross(axis,right);
    p.xy=turn(.165+.1*sin(seed+.16*age))*p.xy;
    float k=radius/max(d,radius*1.05);
    p.xy*=max(.12,1.-p.z*k)*inversesqrt(max(.16,1.-k*k));
    return vec4(c+radius*(p.x*right+p.y*up+p.z*axis),1.);
  }
`
const diskVertex = lens + /* glsl */ `
  varying vec3 flow;
  void main(){
    flow=position;
    float z=position.y;
    float elevation=abs(dot(normalize(modelViewMatrix[3].xyz),viewMatrix[1].xyz));
    float inc=.153+.145*elevation+.027*cos(seed+.49*age);
    vec2 q=vec2(position.x,-inc*z);
    float b=length(q);
    float farSide=max(0.,-z);
    float r=.5*(b+sqrt(b*b+2.42*farSide));
    if(position.z>.5) r=-(1.006+.12*(length(position.xy)-1.16)*farSide/length(position.xy));
    vec4 mvPosition=lensPosition(vec3(q*(r/b),z*.976));
`
const diskFragment = /* glsl */ `
  varying vec3 flow;
  void main(){
    float r=length(flow.xy);
    vec2 dir=flow.xy/r;
    float t=age*(2.25+age*.105)+seed;
    // Differential rotation stretches knots of accreting gas into filaments.
    // Sampling a cylinder through the volume keeps the azimuth seamless, even
    // across the tiny inverted secondary image beneath the horizon.
    vec2 orbit=turn(-t*pow(1.9/r,1.5))*dir;
    vec2 spiral=turn(log(r)*5.-t*.43)*dir;
    float wake=billow(vec3(spiral*2.7,2.36*r+seed));
    float fil=billow(vec3(orbit*3.7,r*8.+wake*1.41));
    float rho=r+.137*(wake-.5)+.093*(fil-.5)+.018*sin(4.*r+3.*orbit.x);
    float band=cell(vec3(orbit*6.7,rho*26.));
    float silk=cell(vec3(spiral*6.3,rho*83.+band*.74));
    float fine=cell(vec3(spiral*1.48,rho*214.+wake*1.24));
    float density=.22*wake+.24*fil+.19*band+.21*silk+.14*fine;
    float filaments=pow(max(.01,1.98*density),4.2);
    float beam=clamp(.53-.47*dir.x,0.,1.);
    float inside=smoothstep(1.30,1.56,rho);
    float falloff=exp(-.94*max(0.,rho-1.56));
    float cover=inside*(1.-smoothstep(3.21,4.65,rho+.71*(fil-.5)));
    float heat=(.47+beam*1.44)*falloff*(.69+.67*wake);
    float gain=1.+1.02*smoothstep(6.6,7.99,age);
    vec3 gold=mix(vec3(.92,.17,.056),vec3(1.,.71,.43),sat(.096+heat*.84));
    vec3 color=mix(gold,vec3(.52,.81,1.4),smoothstep(1.12,1.95,heat));
    color*=gain*(.195+heat*1.91)*(.145+filaments);
    float alpha=cover*sat((.24+filaments)*sqrt(falloff)*1.12);
    if(flow.z>.5){
      alpha*=smoothstep(.21,.77,-dir.y)*.77;
      color*=.78;
    }
    gl_FragColor=vec4(color,alpha);
`

const coronaVertex = lens + /* glsl */ `
  varying vec2 p;
  void main(){
    p=position.xy*4.45;
    vec4 mvPosition=lensPosition(vec3(p,0.));
`
const coronaFragment = /* glsl */ `
  varying vec2 p;
  void main(){
    float r=length(p);
    vec2 dir=p/max(r,.0001);
    float t=max(0.,age-8.);
    float w=max(.007,fwidth(r)*.6);
    if(r>4.44) discard;
    if(age<8.){
      float d=max(0.,r-1.);
      float halo=exp(-5.*d);
      float ring=exp(-sq((r-1.022)/w))+.47*exp(-sq((r-1.068)/(.012+w)));
      float glint=pow(.5-.5*dir.x,4.);
      vec2 spiral=turn(-age*1.22+log(max(.1,r))*5.+seed)*dir;
      float haze=billow(vec3(spiral*3.6,r*6.-age*.74));
      float gas=exp(-.87*d)*(haze*.56+.06)*(1.-smoothstep(2.15,4.4,r));
      float arc=pow(cell(vec3(spiral*13.7,r*29.+haze)),6.)*gas;
      float caustic=exp(-sq((r-1.141-.026*haze)/(.007+w)))*haze;
      vec3 bright=mix(vec3(1.,.44,.19),vec3(.76,.89,1.),glint);
      vec3 color=bright*(3.8*ring+.42*halo+5.*arc+caustic)+vec3(.83,.46,.225)*gas;
      float light=sat(halo*.58+ring+gas+arc+.46*caustic)*(.62+.38*glint);
      gl_FragColor=vec4(color*(1.+smoothstep(7.,8.,age)),light);
    } else {
      // A short white collapse and a travelling, optically thin wave. The
      // radius grows in world space via the mesh scale, never a screen flash.
      float fleck=billow(vec3(dir*8.3,t*1.4+seed));
      float wisps=billow(vec3(dir*32.1,r*5.7-t*3.4)+fleck*2.);
      float crest=abs(r-2.53+.39*(fleck-.5)+.21*(wisps-.5));
      float flash=exp(-t*8.);
      float wave=exp(-crest*7.9)*(.14+sq(1.45*wisps));
      float fan=pow(noise4ch(dir*57.+seed).b,6.)*exp(-r*.86)*wisps;
      float edge=1.-smoothstep(2.1+.82*fleck,4.41,r);
      float energy=(wave*.61+flash*(2.4*exp(-r*r*.7)+fan*2.1))*edge;
      vec3 color=mix(vec3(.37,.68,1.),vec3(1.,.83,.56),sat(fleck+flash));
      gl_FragColor=vec4(color*(1.9+flash*7.),sat(energy)*(1.-smoothstep(.08,1.52,t))*motion);
    }
`

function singularity(slot: Slot, sphere: T.BufferGeometry, disk: T.BufferGeometry, quad: T.BufferGeometry) {
  const horizon = slot.mesh(sphere, 'Event horizon', `
    varying float incidence;
    void main(){
      vec4 mvPosition=modelViewMatrix*vec4(position,1.);
      incidence=dot(normalize(normalMatrix*normal),normalize(-mvPosition.xyz));
  `, `
    varying float incidence;
    void main(){
      float rim=exp(-14.*max(0.,incidence));
      gl_FragColor=vec4(vec3(.0003,.00051,.0008)+vec3(1.,.4,.17)*rim,1.);
  `)
  const gas = slot.mesh(disk, 'Lensed accretion flow', diskVertex, diskFragment,
    { transparent: true, side: T.DoubleSide, forceSinglePass: true }, 4)
  const light = slot.mesh(quad, 'Photon rings and burst', coronaVertex, coronaFragment,
    { transparent: true, blending: T.AdditiveBlending, side: T.DoubleSide, forceSinglePass: true }, 3)
  light.frustumCulled = gas.frustumCulled = false
  slot.animate = (d, age) => {
    const active = age < BURST && age > 0
    horizon.visible = gas.visible = active
    light.visible = age > 0 && age < BURST + 1.52
    slot.root.position.set(d.x, d.y, d.z)
    const r = d.radius * (.094 + .062 * Math.min(age/BURST, 1))
    const size = r * (1 - Math.exp(-5*age)) * (1 - .78 * T.MathUtils.smoothstep(age, 7.74, BURST))
    horizon.scale.setScalar(size)
    gas.scale.setScalar(size)
    light.scale.setScalar(active ? size : r * (.31 + 2.4 * (1 - Math.exp(-2.4 * (age-BURST)))))
  }
}

// ---- Atmospheric entry -----------------------------------------------------
// The local +Y axis points back along the trajectory. A single irregular field
// carves both the plate boundaries and their emissive seams into the same rock.
function iron(low: boolean) {
  const geometry = new T.IcosahedronGeometry(1, low ? 10 : 18)
  const p = geometry.getAttribute('position')
  const cracks = new Float32Array(p.count * 2)
  const rand = rng(839)
  const sites = Array.from({length: 43}, () => {
    const h = rand()*2-1, a = TAU*rand(), w = Math.sqrt(1-h*h)
    return vec(w*Math.cos(a), h, w*Math.sin(a))
  })
  for (let i = 0; i < p.count; ++i) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const u = x+.071*Math.sin(11*y+6*z), v = y+.057*Math.sin(13*z-5*x), w = z+.046*Math.cos(14*x+5*y)
    let a = 9, b = 9
    for (const q of sites) {
      const s = (u-q.x)**2 + (v-q.y)**2 + (w-q.z)**2
      if (s < a) { b = a; a = s } else if (s < b) b = s
    }
    const seam = Math.sqrt(b)-Math.sqrt(a)
    const f = .08*Math.sin(3*x+4*y-z)*Math.cos(5*z+x) + .067*Math.sin(7*y-6*z)*Math.cos(3*x)
    const flake = .038*Math.sin(23*x+18*y)*Math.sin(27*z-21*x)
    // Broad eroded hollows, then a broken lip and a smoother cup at each site.
    const hollow = .073*Math.cos(3*y-1.68*z)*Math.sin(3*z+x)+.053*Math.cos(x*8+z*3)
    const r = .915 + f + hollow + flake + .101*Math.min(1,seam*8) - .079*Math.exp(-a*98)
    p.setXYZ(i, x*r*1.091, y*r*.917, z*r*.971)
    cracks[i*2] = seam
    cracks[i*2+1] = f+flake
  }
  geometry.setAttribute('fault', attr(cracks, 2))
  geometry.computeVertexNormals()
  return geometry
}

const ironVertex = /* glsl */ `
  uniform vec3 trajectory;
  attribute vec2 fault;
  varying vec3 fissure;
  varying vec3 local, face, eye;
  void main(){
    local=position;
    fissure=vec3(fault,dot(-trajectory,normalize(mat3(modelMatrix)*position)));
    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
    face=normalMatrix*normal;
    eye=-mvPosition.xyz;
`
const ironFragment = /* glsl */ `
  varying vec3 fissure;
  varying vec3 local, face, eye;
  void main(){
    // Object-space grains and cracks travel with the tumbling rock. Heating
    // is strongest on whichever face is currently meeting the airstream.
    float mass=billow(local*7.7);
    vec3 q=local*26.+vec3(mass,1.-mass,mass*.73)*1.5;
    float crust=billow(q);
    float ash=billow(q*4.21+crust*1.37);
    float seam=abs(fissure.x+.089*(mass-.5)+.052*(crust-.5)+.031*(ash-.5));
    float molten=1.-smoothstep(.004,.023+min(.022,.22*fwidth(seam)),seam);
    float heat=exp(-seam*23.)*(.34+mass);
    float flow=smoothstep(-.61,.9,fissure.z);
    float pocket=smoothstep(.61,.77,crust+.17*(ash-.5));
    vec3 n=normalize(face);
    // Perturb the coarse face normal with the same height used for the veins.
    vec3 dx=dFdx(-eye), dy=dFdy(-eye);
    vec3 a=cross(dy,n), b=cross(n,dx);
    float relief=.25*crust+.13*ash-.11*heat;
    float area=max(.0001,abs(dot(dx,a)));
    n=normalize(n-(a*dFdx(relief)+b*dFdy(relief))/area);
    float diffuse=sat(dot(n,mat3(viewMatrix)*sun));
    float edge=sq(1.-sat(dot(n,normalize(eye))));
    float stone=(.54+fissure.y*2.+crust)*(.24+ash)*(.5+.7*mass);
    vec3 ore=vec3(.081,.071,.062)*stone*(.35+day*diffuse*(1.-storm*.71));
    float incandescent=heat*(.8+.2*sin(18.*age+crust*12.));
    vec3 glow=vec3(1.11,.071,.004)*incandescent+vec3(4.92,.86,.048)*molten;
    glow+=vec3(2.4,.37,.037)*pocket*(.31+heat);
    glow*=.48+flow*1.12;
    gl_FragColor=vec4(ore+glow+edge*(.23+flow)*vec3(1.93,.46,.058),1.);
`

// Tapered gas envelope with a rounded stagnation cap. The circumference
// breaks apart into long tongues as the flow separates behind the meteoroid.
function sheath(low: boolean) {
  const cols = low ? 36 : 72, rows = low ? 19 : 34
  const g = new T.PlaneGeometry(1,1,cols,rows)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; ++i) {
    const a = TAU * (i%(cols+1)) / cols
    const u = Math.floor(i/(cols+1)) / rows
    const y = 11*u*u-1.145
    const r = 1.19 * (y < 0 ? Math.sqrt(Math.max(0,1-(y/1.145)**2)) : 1 + y*.022)
    p.setXYZ(i, r*Math.sin(a), y, r*Math.cos(a))
  }
  return g
}
const plasmaVertex = /* glsl */ `
  varying vec3 gas;
  varying float limb;
  void main(){
    gas=position;
    float y=max(0.,gas.y);
    float wake=smoothstep(-.19,3.28,gas.y);
    vec2 side=gas.xz;
    float travel=y-14.*age;
    float ripple=sin(dot(side,vec2(5.,3.))+1.47*travel);
    side*=1.+wake*(.16*ripple+.095*cos(side.y*11.+travel*2.14))+.028*sin(gas.y*7.+seed-age*38.);
    side*=1.-.71*smoothstep(.95,9.3,y);
    side+=wake*vec2(.21*sin(.87*travel),.17*cos(travel*1.18));
    vec3 pos=vec3(side.x,gas.y,side.y);
    vec4 mvPosition=modelViewMatrix*vec4(pos,1.);
    vec3 n=normalize(normalMatrix*vec3(side.x,min(gas.y,0.),side.y));
    limb=1.-abs(dot(n,normalize(mvPosition.xyz)));
`
const plasmaFragment = /* glsl */ `
  varying vec3 gas;
  varying float limb;
  void main(){
    float y=max(0.,gas.y);
    vec2 dir=gas.xz/max(.12,length(gas.xz));
    float travel=gas.y-14.6*age;
    vec3 p=vec3(dir*2.48,travel*.73);
    float roll=billow(p+vec3(seed,age*.75,.0));
    float fire=billow(p*vec3(3.71,3.71,2.6)+2.37*roll);
    float streak=cell(vec3(dir*30.+roll*2.5,travel*2.9+fire*.9));
    float heat=sat(1.1*roll+.84*fire+.39*streak-.66);
    float mask=1.-smoothstep(.64,8.84,y+6.63*(.56-heat));
    float bow=1.-smoothstep(-1.,.36,gas.y);
    float rim=smoothstep(.17,.92,limb);
    float spread=smoothstep(.16,1.2,gas.y);
    float burn=sat(mask*(.89*heat+.24*bow+.43*rim)-.11);
    // The thin, white-hot bow grades into red, separated sheets downstream.
    vec3 hot=vec3(1.75,.071,.006)+vec3(5.63,1.35,.093)*sq(burn);
    hot+=vec3(3.4,3.57,2.86)*bow*sq(rim)*(.37+heat);
    float coverage=mix(.015+.79*rim,.73+.18*rim,spread);
    float edge=1.-.68*smoothstep(.73,.98,limb)*bow;
    gl_FragColor=vec4(hot,mask*edge*coverage*smoothstep(.04,.63,burn));
`

// A bank of camera-facing cards. Only the emitter parameters are per-instance.
// Birth, drift, dissipation and advection are calculated from simulation time.
function cards(count: number) {
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', attr([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3))
  g.setIndex([0,1,2,0,2,3])
  g.setAttribute('stamp', new T.InstancedBufferAttribute(new Float32Array(count*4),4))
  g.instanceCount = count
  return g
}

function entryCards(low: boolean) {
  const plume = low ? 76 : 147, cone = low ? 8 : 16, sparks = low ? 49 : 109
  const g = cards(plume + cone*5 + sparks + 1)
  const stamps = g.getAttribute('stamp')
  const rand = rng(8732)
  let i = 0
  for (; i < plume; ++i) stamps.setXYZW(i, (i+rand())/plume, TAU*rand(), rand(), 0)
  for (let j = 0; j < 5; ++j) {
    for (let k = 0; k < cone; ++k) stamps.setXYZW(i++, .17+.17*j+rand()*.054, TAU*(k+rand())/cone, rand(), 1)
  }
  for (; i < stamps.count-1; ++i) stamps.setXYZW(i, rand(), TAU*rand(), rand(), 2)
  stamps.setXYZW(i, 0,0,0,3)
  return g
}
const entryVertex = /* glsl */ `
  attribute vec4 stamp;
  uniform vec2 flight;
  varying vec2 st;
  varying vec3 puff, trace;
  varying float life, altitude;
  float height(float f){ return flight.x*(1.-f)*(.97+.13*f); }
  void main(){
    float a=stamp.y+seed, k=stamp.z;
    vec2 u=vec2(cos(a),sin(a));
    float r=flight.y;
    float t=age-stamp.x*1.55;
    float s=max(0.,t);
    float kind=stamp.w;
    float size=r*(.43+k*.46+.38*s);
    float y=height(stamp.x);
    float offset=r*(.19+k*.46+s*.34);
    float alpha=smoothstep(.057,.205,t)*(1.-smoothstep(.94,2.87,t+.32*k));
    if(kind>.5){
      size=r*(.23+.28*k+.27*s);
      offset=r*(.74+.34*k+2.64*s);
      y+=r*(.92*k+s*1.38);
      alpha=smoothstep(.016,.11,t)*(1.-smoothstep(.1,.54,t+k*.13))*(.26+.43*k);
    }
    if(kind>1.5){
      float f=age/1.55;
      float trail=fract(stamp.x+age*(1.16+.86*k));
      offset=r*(.88+sqrt(trail)*(.55+2.34*k));
      size=r*(.011+.028*k*k);
      y=height(f)+r*trail*(5.+8.*k);
      alpha=sqrt(1.-trail)*smoothstep(0.,.035,age)*step(age,1.55);
      if(kind>2.5){
        y=height(f)+.45*r;
        offset=0.;
        size=3.5*r;
        alpha=step(age,1.55);
      }
    }
    vec3 pos=vec3(u.x*offset,y,u.y*offset);
    // Counter-rotating streams curl apart and entrain cooler air. Distortion
    // depends on distance along the path, independent of camera orientation.
    if(kind<.5){
      float stream=sign(k-.5);
      float travel=y/r;
      float phase=.82*travel-2.5*s;
      pos.xz=turn(stream*(s*1.41+travel*.19))*pos.xz;
      pos.xz+=turn(seed)*vec2(.51*stream+.23*sin(phase),.45*cos(phase*.67+stream))*r;
      pos.y+=r*(.37*k+.82*s);
    }
    vec4 mvPosition=modelViewMatrix*vec4(pos,1.);
    vec2 along=normalize(modelViewMatrix[1].xy+.00001);
    altitude=1.;
    trace=vec3(0.);
    if(kind<1.5 || kind>2.5){
      vec2 plane=position.xy;
      if(kind<1.5){
        float drift=s+.65*(exp(-1.54*s)-1.);
        mvPosition.xyz+=mat3(viewMatrix)*vec3(wind.x,1.5+k*4.,wind.y)*drift;
        plane+=along*dot(plane,along)*(kind<.5 ? .43+.63*k : .36);
      }
      mvPosition.xy+=plane*size;
      trace=(pos+vec3(plane*size,0.)*mat3(modelViewMatrix))/r;
      trace.xz-=u*s*.19;
      trace.y-=1.1*s;
      altitude=(dot(mvPosition.xyz,viewMatrix[1].xyz)+cameraPosition.y)/r;
      alpha*=smoothstep(size*.12,size*.68,-mvPosition.z);
    }else{
      along=turn(.19*sin(a+2.6*k))*along;
      mvPosition.xy+=(position.x*vec2(along.y,-along.x)+position.y*along*(4.+11.*k))*size;
    }
    if(alpha<.001) mvPosition=vec4(0.,0.,1.,1.);
    st=position.xy;
    puff=vec3(s,k,kind);
    life=alpha;
`
const entryFragment = /* glsl */ `
  varying vec2 st;
  varying vec3 puff, trace;
  varying float life, altitude;
  void main(){
    float d=dot(st,st);
    if(d>=1. || altitude<=0.) discard;
    if(puff.z>2.5){
      float halo=exp(-7.6*d)*(1.-smoothstep(.52,1.,d));
      gl_FragColor=vec4(2.7,.695,.089,life*.39*halo*smoothstep(0.,.56,altitude));
    }else if(puff.z>1.5) {
      float spark=sq(1.-d)*(.63-.43*st.y);
      gl_FragColor=vec4(5.2,.83,.091,life*spark);
    }else{
      vec3 p=trace*vec3(2.42,1.81,2.42)+vec3(seed,.0,puff.x*.4);
      float vortex=billow(p);
      float ash=billow(p*3.22+vortex*2.18);
      float curl=cell(p*10.+1.9*ash);
      float thickness=1.-d+1.47*(vortex-.54)+.87*(ash-.54)+.36*(curl-.5);
      float mask=smoothstep(.0,.91,thickness)*(1.-smoothstep(.51,1.,d));
      vec3 key=mat3(viewMatrix)*sun;
      float light=sat(.29+.46*dot(st,key.xy)+.76*(ash-.5)+.27*curl);
      float rim=(1.-smoothstep(.02,.9,thickness))*sat(.58-.47*key.z);
      vec3 smoke=mix(vec3(.049,.042,.035),vec3(.55,.518,.476),sat(light+.57*rim));
      if(puff.z>.5) smoke=mix(vec3(.31,.382,.5),vec3(1.63,1.52,1.36),light);
      smoke*=mix(.068,.99,day)*(1.-.46*storm);
      float cooling=exp(-7.8*puff.x)*(.35+1.64*ash);
      smoke+=vec3(1.38,.36,.077)*cooling;
      gl_FragColor=vec4(smoke,life*mask*(puff.z>.5?.52:.59)*smoothstep(0.,.98,altitude));
    }
`

function meteor(slot: Slot, metal: T.BufferGeometry,
                plasma: T.BufferGeometry, stream: T.BufferGeometry) {
  const body = slot.mesh(metal, 'Iron meteor', ironVertex, ironFragment)
  const flame = slot.mesh(plasma, 'Ablation front', plasmaVertex, plasmaFragment,
    { transparent:true,side:T.BackSide }, 2)
  const trail = slot.mesh(stream, 'Condensation, embers and wake', entryVertex, entryFragment,
    { transparent:true }, 1)
  trail.frustumCulled = false
  const flight = new T.Vector2()
  trail.material.uniforms.flight = { value:flight }
  const axis = vec(), up = vec(0,1,0)
  body.material.uniforms.trajectory = { value:axis }
  slot.prepare = d => {
    // Cross the player's line of sight even when looking down from a steep orbit.
    axis.set(.64*d.dz-.28*d.dx,.87,-.64*d.dx-.28*d.dz).normalize()
    const across = Math.hypot(d.dx,d.dz)
    if (across < .01) axis.set(.49,.78,-.39).normalize()
    flight.set(640+d.radius*.61, d.radius*.112)
    flame.quaternion.setFromUnitVectors(up,axis)
    trail.quaternion.copy(flame.quaternion)
    trail.position.set(0,d.y,0)
    body.scale.setScalar(flight.y)
    flame.scale.setScalar(flight.y)
  }
  slot.animate = (d,t) => {
    body.visible = flame.visible = t<IMPACT
    trail.visible = t<4.44
    if (t<IMPACT) {
      const f = t/IMPACT, y = flight.x*(1-f)*(.97+.13*f)
      body.position.copy(axis).multiplyScalar(y)
      body.position.y += d.y
      body.rotation.set(t*2.8+slot.phase.value,1.73*t,1.34*t)
      flame.position.copy(body.position)
    }
  }
}

/**
 * Fixed slot counts cap draw calls and retained damage even under repeated
 * input. Only the three owned powers are tracked. Older visuals retire first.
 * The start event primes geometry while frame.disasters remains authoritative
 * for pause, slow motion, replay and removals.
 */
export default function create(ctx: Context): System {
  const low = ctx.tier === 'low' || ctx.mobile
  const grain = makeGrain()
  const volume = makeVolume(low)
  const group = new T.Group()
  group.name = 'Cosmic events'
  const slots: Slot[] = []
  const metal = iron(low), shell = sheath(low), wake = entryCards(low)
  const sphere = new T.SphereGeometry(1,low ? 48 : 88,low ? 28 : 48)
  const disk = accretionGeometry(low), quad = new T.PlaneGeometry(2,2)
  function add(name: string) {
    const slot = new Slot(name,grain,volume)
    slots.push(slot)
    group.add(slot.root)
    return slot
  }
  for (let i=0; i<(low ? 2 : 4); ++i) meteor(add('meteor'),metal,shell,wake)
  for (let i=0; i<(low ? 1 : 2); ++i) {
    quake(add('quake'),ctx,low)
    singularity(add('singularity'),sphere,disk,quad)
  }
  ctx.root.add(group)
  let serial = 0
  const tracked = new Map<number,Slot | null>()
  function begin(d: Disaster) {
    if (d.type!=='quake' && d.type!=='meteor' && d.type!=='singularity') return
    if (tracked.has(d.id)) {
      const slot = tracked.get(d.id)
      if (slot?.current) slot.current = d
      return
    }
    let target: Slot | undefined
    for (const slot of slots) {
      if (slot.name===d.type && (!target || slot.order<target.order)) target = slot
    }
    if (!target) return
    if (target.current) tracked.set(target.current.id,null)
    target.start(d,serial++)
    tracked.set(d.id,target)
  }
  function clear() {
    tracked.clear()
    for (const slot of slots) {
      slot.current = undefined
      slot.marked = slot.root.visible = false
      slot.order = -1
    }
  }
  return {
    onEvent(event) {
      if (event.kind==='start') begin(event.disaster)
      if (event.kind==='hit' && event.hit.type==='meteor') {
        for (const slot of slots) if (slot.marked) slot.refreshGround?.()
      }
      if (event.kind==='ui' && event.action==='reset') clear()
    },
    update(frame) {
      for (const d of frame.disasters) begin(d)
      for (const [id,slot] of tracked) {
        let live = false
        for (const d of frame.disasters) if (d.id===id) { live = true; break }
        if (!live) {
          if (slot?.current) slot.render(frame,true)
          tracked.delete(id)
        }
      }
      for (const slot of slots) slot.render(frame,false)
    },
    dispose() {
      clear()
      group.removeFromParent()
      const geometries = new Set<T.BufferGeometry>()
      group.traverse(object => {
        if (object instanceof T.Mesh) {
          geometries.add(object.geometry)
          object.material.dispose()
        }
      })
      for (const item of geometries) item.dispose()
      grain.dispose()
      volume.dispose()
    },
  }
}
