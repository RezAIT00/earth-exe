import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, MeshBasicMaterial,
  MeshPhysicalMaterial, LinearFilter, LinearMipmapLinearFilter,
  ShapeUtils, Vector2, Vector3,
} from 'three'
import { rng } from '../../core/math'
import { Aggregate, Fines, Steel, finishes } from './finish'

export type Kind = 'splinter' | 'pane' | 'chip' | 'concrete' | 'wall' | 'girder' | 'pile'
export type Point = [number, number, number]
type XY = [number, number]
type Ring = Point[]
type Random = () => number
const tau = Math.PI * 2

// Dominant-plane mapping gives each cut glass face a
// non-singular tangent frame for the anisotropic highlights.
export class Facets {
  xyz: number[] = []
  rgb: number[] = []
  uv: number[] = []
  stock: number[] = []
  // Distance from the exposed lip on a cast surface. Holds a value well
  // outside the wear band on uncut pieces or the underside of a plate.
  lip: number[] = []
  finishId = Aggregate
  private normal = new Vector3()
  private edge = new Vector3()
  private color = new Color()

  face(a: Point, b: Point, c: Point, tint: number, shade = 1, metal = false) {
    const n = this.normal.set(b[0]-a[0], b[1]-a[1], b[2]-a[2])
      .cross(this.edge.set(c[0]-a[0], c[1]-a[1], c[2]-a[2]))
    const axis = Math.abs(n.z) >= Math.max(Math.abs(n.x), Math.abs(n.y)) ? 2
      : Math.abs(n.x) >= Math.abs(n.y) ? 0 : 1
    const col = this.color.setHex(tint).multiplyScalar(shade)
    const stock = metal ? Steel : this.finishId
    this.stock.push(stock,stock,stock)
    this.lip.push(2,2,2)
    for (const p of [a,b,c]) {
      this.xyz.push(...p)
      this.rgb.push(col.r, col.g, col.b)
      this.uv.push(.5 + p[axis === 0 ? 2 : 0] * .68, (metal ? .75 : .25) + p[axis === 1 ? 2 : 1] * (metal ? .24 : .35))
    }
  }

  // Rings wind counterclockwise looking towards the starting cross section.
  join(a: Ring, b: Ring, tint: number, shade: number, metal = false, variation = 0) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      this.face(a[i], a[j], b[j], tint, shade * (1 - variation * ((i * 7) % 5) / 5), metal)
      this.face(a[i], b[j], b[i], tint, shade * (1 - variation * ((i * 3 + 2) % 5) / 5), metal)
    }
  }

  cap(ring: Ring, tip: Point, tint: number, shade: number, flip = false, worn = false) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i+1) % ring.length]
      this.face(flip ? b : a, flip ? a : b, tip, tint, shade * (1 - .05 * (i % 4)))
      if (worn) {
        const dx=b[0]-a[0], dz=b[2]-a[2]
        const distance=Math.abs(dx*(tip[2]-a[2])-dz*(tip[0]-a[0])) / Math.hypot(dx,dz)
        const k=this.lip.length-3
        this.lip[k]=this.lip[k+1]=0
        this.lip[k+2]=distance
      }
    }
  }

  finish() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.rgb, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('salvage',new Float32BufferAttribute(this.stock,1))
    g.setAttribute('lip',new Float32BufferAttribute(this.lip,1))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

const fresh = 0xfff6df
const steel = 0xbdb7ae
const rust = 0x865442

function extrusion(mesh: Facets, shape: XY[], z0: number, z1: number, metal: boolean, glass = false) {
  const bottom: Ring = shape.map(([x,y]) => [x,y,z0])
  const top: Ring = shape.map(([x,y]) => [x,y,z1])
  const ends = ShapeUtils.triangulateShape(shape.map(([x,y]) => new Vector2(x,y)), [])
  for (const [a,b,c] of ends) {
    mesh.face(bottom[c], bottom[b], bottom[a], metal ? steel : 0xffffff, glass ? .93 : .68, metal)
    mesh.face(top[a], top[b], top[c], 0xffffff, 1, metal)
  }
  mesh.join(bottom, top, glass ? 0xceffff : metal ? steel : fresh, glass ? 1.65 : .85, metal, glass ? .05 : .3)
}

// Sweep the actual I section, including the flange undersides. The web buckles
// out of plane, twists through the bend and shears off at an oblique angle.
export function girder(mesh: Facets, low: boolean) {
  const shape: XY[] = [
    [-.48,-.48],[-.39,-.48],[-.39,-.06],[.39,-.06],[.39,-.48],[.48,-.48],
    [.48,.48],[.39,.48],[.39,.06],[-.39,.06],[-.39,.48],[-.48,.48],
  ]
  const ends = ShapeUtils.triangulateShape(shape.map(([y,z]) => new Vector2(y,z)), [])
  let prev: Ring = []
  const count = low ? 3 : 5
  for (let i = 0; i <= count; i++) {
    const t = i / count, bend = Math.max(0, t - .43)
    const spin = .84 * bend - .21, s = Math.sin(spin), c = Math.cos(spin)
    const ring: Ring = shape.map(([y,z], j) => [
      t - .5 + (i === count ? y * .08 - .014 * (j % 3) : i === 0 ? z * .035 : 0),
      c * y - s * z + .84 * bend - .15, s * y + c * z + .12 * Math.sin(t * Math.PI),
    ])
    if (i) mesh.join(prev, ring, i === count ? 0xb59c80 : 0xcacac6, .86, true, .28)
    if (i === count || i === 0) for (const [a,b,c] of ends) {
      mesh.face(ring[i ? a : c], ring[b], ring[i ? c : a], 0xfff6e1, 1.55, true)
    }
    prev = ring
  }
}

// A bent rod along local X, with a bright cut end and an oxidised shank.
function bar(mesh: Facets, x: number, y: number, z: number, dir: number, bend: number, radius: number) {
  const sides = 3
  let last: Ring = []
  for (let i = 0; i < 3; i++) {
    const ring: Ring = []
    for (let j = 0; j < sides; j++) {
      const a = dir * j * tau / sides
      ring.push([x + dir * i * .095, y + radius * Math.cos(a) + (i === 2 ? bend : 0),
        z + 2.4 * radius * Math.sin(a) + (i === 2 ? .09 : 0)])
    }
    if (i) mesh.join(last, ring, i === 2 ? 0x986c53 : rust, .9, true, .2)
    if (i !== 1) for (let j = 1; j < sides - 1; j++) {
      mesh.face(ring[0], ring[i ? j : j+1], ring[i ? j+1 : j], steel, 1.25, true)
    }
    last = ring
  }
}

function stone(mesh: Facets, rand: Random, big: boolean) {
  const a: Ring = [], b: Ring = []
  const n = big ? 7 : 4
  for (let i = 0; i < n; i++) {
    const t = (i + .36 * rand()) * tau / n
    const r = .31 + rand() * .25, x = Math.cos(t)*r, y = Math.sin(t)*r
    a.push([x*.94, y*.94, -.18 - .27*rand()])
    b.push([x*(.45+.66*rand())+.08, y*(.55+.49*rand()), .29 + .18*rand()])
  }
  mesh.cap(a, [-.04,.04,-.49], 0xece7de, .69, true)
  mesh.join(a, b, 0xeae4d9, .93, false, .35)
  mesh.cap(b, [.1,.04,.46], fresh, 1.16)
  if (big) {
    bar(mesh, .35, .055, -.05, 1, -.025, .015)
    bar(mesh, .31, -.13, .01, 1, .075, .011)
  }
}

// Buckled skin torn off a spandrel. Each rib has its own jagged end.
// The centre crease travels across the torn ends and distorts the thickness
// of the weathered facing. Both sides and its cut edges are closed.
function spandrel(mesh: Facets, low: boolean) {
  mesh.finishId=Steel
  const outline = [[-.5,-.24,.32],[-.43,-.47,.05],[-.33,-.32,-.09],[-.12,-.39,-.15],
    [-.06,.01,-.17],[.014,-.32,-.12],[.16,-.21,.19],[.22,-.34,.34],[.47,.07,.03]]
  let prev:Ring=[]
  for(let i=0;i<outline.length;i++){
    const [x,y,z]=outline[i]
    const u=x*.91, t=.37-.2*Math.abs(x)+.054*(i%2), w=.4*z-.08
    const ring:Ring=[[x,y,z-.069],[u,t,w-.069],[u,t,w],[x,y,z]]
    if(i)mesh.join(prev,ring,0xe8dfd3,1,true,.32)
    if(!i||i===outline.length-1){
      for(let j=1;j<3;j++)mesh.face(ring[0],ring[i?j:j+1],ring[i?j+1:j],fresh,1.63)
    }
    prev=ring
  }
  extrusion(mesh, [[-.51,.26],[.19,.3],[.44,.32],[.49,.41],[.19,.37],[-.51,.32]], -.27,.07,true)
  if(!low)bar(mesh, -.36, .29, 0, -1,-.17,.012)
}

// Thin wreckage pushed outside the perimeter. One edge of each slab
// embeds in the dust or touches the local pavement plane at y=0.
function talus(mesh: Facets, rand: Random, low: boolean) {
  mesh.finishId = Fines
  const foot: Ring = [], rim: Ring = []
  for (let i = 0; i < 8; i++) {
    const a = tau * (i + rand()*.35) / 8
    const r = .41 + rand()*.115, x = Math.cos(a)*r, z = -Math.sin(a)*r
    foot.push([x,-.09,z])
    rim.push([x*.57-.08,.14+rand()*.31,z*.65])
  }
  mesh.cap(foot, [0,0,0], 0x6f665e,.5,true)
  mesh.join(foot, rim, 0x817364,.73,false,.42)
  mesh.cap(rim, [-.13,.42,-.05], 0xc5b49e,.84)
  const shades = [0xe7decd,0x928b83,0x765947,0xa89987,0x535e5f,0xd4cab8]
  // Wedges of flooring split down the middle. The narrow pieces of channel
  // keep a rectangular section, with an oblique break at the free end.
  const wedge=[[-.91,-.66],[-1,.47],[-.36,1],[1,.36],[.62,-.28],[.77,-1]]
  const channel=[[-1,-1],[-1,1],[1,1],[1,-1]]
  for (let i = 0; i < (low ? 4 : 10); i++) {
    const angle = i*2.4, d = i===0 ? 0 : .11+.33*rand()
    const x = Math.cos(angle)*d, z = Math.sin(angle)*d
    const k=i%6, metal=k===2||k===4
    mesh.finishId=metal?Steel:Aggregate
    const length = (metal?.39:i===0?.35:.16+.18*rand())*(1-d*1.3)
    const depth = length*(metal?.069:.39+.41*rand()), thick=metal?.079:.14+.16*rand()
    const yaw=rand()*3.14, u=Math.cos(yaw), v=Math.sin(yaw)
    const angleY=.13+.46*rand()
    const base: Ring = [], top: Ring = []
    for (const [a,b] of metal?channel:wedge) {
      const dx=length*a*(.78+.28*rand()), dz=depth*b*(.83+.22*rand())
      const X=x+dx*u+dz*v, Z=z+dz*u-dx*v
      const y=Math.max(-.06,.21-d*1.2)+(a+1)*.5*angleY
      base.push([X,y,Z])
      top.push([X+.012*(rand()-.5),y+thick*(.54+.6*rand()),Z])
    }
    const tint=shades[k]
    mesh.join(base,top,metal?tint:fresh,.75,false,.32)
    for (let j = 1; j < top.length-1; j++) {
      mesh.face(top[0], top[j], top[j+1], tint, .77+.36*rand())
      mesh.face(base[0], base[j+1], base[j], tint,.35)
    }
  }
}

export function model(kind: Kind, low: boolean) {
  const mesh = new Facets()
  switch (kind) {
    case 'splinter': extrusion(mesh, [[-.6,-.36],[.47,-.27],[.13,.53]],-.5,.5,false,true); break
    case 'pane': extrusion(mesh, [[-.49,-.38],[.36,-.47],[.16,-.18],[.53,.22],[-.26,.48]],-.5,.5,false,true); break
    case 'chip': stone(mesh, rng(977), false); break
    case 'concrete': stone(mesh, rng(3221), true); break
    case 'girder': girder(mesh, low); break
    case 'wall': spandrel(mesh, low); break
    case 'pile': talus(mesh, rng(low ? 68 : 73), low); break
  }
  const geometry = mesh.finish()
  geometry.name = 'debris/' + kind
  return geometry
}

function texture(bytes: Uint8Array, n: number) {
  const map = new DataTexture(bytes,n,n)
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export function surfaces(low: boolean) {
  const materials = finishes(low)
  const glass = new MeshPhysicalMaterial({
    vertexColors:true, roughness:.187, anisotropy:.27, metalness:.075,
    envMapIntensity:.83, transparent:true, opacity:.215, depthWrite:false,
  })
  // The fresh bevel is easier to see at a grazing angle. Keep face-on
  // shards translucent, with only the real sun and environment as lights.
  glass.customProgramCacheKey=()=> 'debris-cut-glass-v2'
  glass.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float grazing=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      // Dust clings to ricochet scratches. Bound mirror highlights on
      // fragments facing the camera while keeping the thin rim luminous.
      float edge=smoothstep(.16,.9,grazing);
      diffuseColor.a=mix(diffuseColor.a,.82,grazing);
      float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight/=1.+peak*(.34-.21*edge);
      outgoingLight+=vec3(.021,.047,.058)*edge;
      #include <opaque_fragment>
    `)
  }
  const mask = new Uint8Array(64*64*4)
  for (let i = 0; i < 4096; i++) {
    const r = ((i%64 - 31.5)**2 + ((i >> 6)-31.5)**2) / 1024
    mask[4*i+1] = 255 * Math.max(0,1-r)**2
  }
  const shadowMap = texture(mask,64)
  const shadow = new MeshBasicMaterial({
    color:0x15131a, transparent:true, opacity:.59, depthWrite:false,
    alphaMap:shadowMap, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
  })
  return {
    stone:materials.stone, glass, shadow,
    dispose() {
      materials.dispose(); shadowMap.dispose()
      glass.dispose(); shadow.dispose()
    },
  }
}
