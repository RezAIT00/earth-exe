import {
  BufferGeometry, DataTexture, Float32BufferAttribute, MeshDepthMaterial, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace, TextureLoader, type Material, type Texture
} from 'three'
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'
import { rng, saturate } from '../../../core/math'

// Outward normals and offsets of the main splitting planes. Leave some
// convex shoulders between faces, then erode the arrises and open joints.
const faces = [
  [1,.21,-.35,.87], [-1,.16,.45,.91], [-.53,-1,-.42,.86], [.23,-1,.38,.935],
  [.45,.74,.62,.92], [-.57,.88,.19,.83], [.2,.8,-.89,.96], [.27,-.13,-1,.824],
  [-.32,-.28,1,.887], [-.98,-.54,.31,.984], [.85,.42,-.84,.97], [.66,-.36,.7,.86],
  [-.71,.36,-.79,.91], [.9,-.67,-.23,.92], [-.11,-.84,-.99,.937]
].map(([x,y,z,d]) => {
  const s = 1 / (d * Math.hypot(x,y,z))
  return [x*s,y*s,z*s]
})

export function granite(n: number) {
  const noise = new SimplexNoise({random: rng(0x275fd)})
  const position: number[] = [], color: number[] = [], indices: number[] = []
  const vertices = new Map<number, number>()
  const stride = n + 1
  const grid = new Float64Array(3)
  const tangent = Float64Array.from({length:stride}, (_,i) => Math.tan((i/n-.5)*Math.PI*.5))
  function vertex() {
    const key = (grid[0]*stride + grid[1])*stride + grid[2]
    const known = vertices.get(key)
    if (known !== undefined) return known
    const index = vertices.size
    vertices.set(key,index)
    const u = tangent[grid[0]], v = tangent[grid[1]], w = tangent[grid[2]]
    const s = 1 / Math.sqrt(u*u + v*v + w*w)
    const x = s*u, y = s*v, z = s*w
    const swell = noise.noise3d(1.55*x,1.55*y,1.55*z)
    const strata = noise.noise3d(x*3.9+1,y*4.4,z*3.6)
    const flakes = noise.noise3d(x*9.1,y*9.1,z*9.1)
    const pits = noise.noise3d(x*19,y*19,z*19)
    let cut = .954 + .032*swell
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i]
      const dot = x*f[0]+y*f[1]+z*f[2]
      const bevel = Math.max(0,.039 - Math.abs(cut-dot))
      cut = Math.max(cut,dot) + bevel*bevel/.156
    }
    const bend = .05*strata + .02*flakes + .011*pits
    const a = x*.57 + y*.88 - z*.24 + bend
    const b = x*.71 - y*.44 + z*.48 - .37 - bend*.6
    const gap = Math.min(Math.abs(a+.24), Math.abs(b), Math.abs(a-.53)*1.54)
    const seam = saturate(1-gap*17)
    const opening = seam * (.55+.37*swell+.16*flakes)
    const radius = 1/cut + .037*swell + .028*strata + .018*flakes + .009*pits - .102*opening
    position.push(x*radius*1.059,y*radius,z*radius)
    const oxide = saturate(.17+.55*swell-.45*strata+.5*opening)
    const tone = (.94-.82*opening+.18*flakes+.09*pits+.2*strata) * (a < -.24 ? .69 : 1)
    color.push(tone*(.85+.29*oxide),tone*(.956+.03*oxide),tone*(1.057-.25*oxide))
    return index
  }
  // Weld the six subdivided faces before averaging their normals. Variable
  // triangulation avoids rows of parallel edges on the chipped areas.
  const ids = new Uint16Array(stride*stride)
  for (let axis=0; axis<3; axis++) for (const sign of [0,1]) {
    grid[axis] = sign*n
    for (let j=0; j<=n; j++) for (let i=0; i<=n; i++) {
      grid[(axis+1)%3] = sign ? i : n-i
      grid[(axis+2)%3] = j
      const k = i+j*stride
      ids[k] = vertex()
      if (!i || !j) continue
      const a = ids[k-stride-1], b = ids[k-stride], c = ids[k], d = ids[k-1]
      if ((i+j)%2) indices.push(a,b,d,b,c,d)
      else indices.push(a,b,c,a,c,d)
    }
  }
  const geo = new BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position',new Float32BufferAttribute(position,3))
  geo.setAttribute('color',new Float32BufferAttribute(color,3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

// The body rotates around local X. Evaluate support against the actual
// silhouette, including the coarse mobile mesh, instead of a fixed radius.
export function support(p: ArrayLike<number>, angle: number) {
  const c = -Math.cos(angle), s = Math.sin(angle)
  let height = 0
  for (let i=1; i<p.length; i+=3) height = Math.max(height,c*p[i]+s*p[i+1])
  return height
}

type Shader = Parameters<Material['onBeforeCompile']>[0]
function retire(shader: Shader) {
  // Ordered coverage in the closing half-second keeps the rock opaque for
  // depth testing and lets the city shadow pass retire at the same rate.
  shader.vertexShader = 'attribute float rockCover; varying float vRockCover;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vRockCover = rockCover;
    `)
  shader.fragmentShader = 'varying float vRockCover;\n' + shader.fragmentShader
    .replace('#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      if (vRockCover < 1. && fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.005838)))) > vRockCover) discard;
    `)
}

export function finish(low: boolean) {
  let disposed = false
  const textures: Texture[] = []
  function load(normal: boolean) {
    const data = normal ? [128,128,255,255] : [122,111,99,255]
    const tile = new DataTexture(new Uint8Array(data),1,1)
    if (!normal) tile.colorSpace = SRGBColorSpace
    tile.needsUpdate = true
    textures.push(tile)
    const slot = {value:tile as Texture}
    if (typeof document !== 'undefined') {
      const path = 'lakeshore/stone'+(normal ? '-normal' : '')+'.webp'
      new TextureLoader().load(import.meta.env.BASE_URL+path, t => {
        if (disposed) { t.dispose(); return }
        if (!normal) t.colorSpace = SRGBColorSpace
        t.wrapS = t.wrapT = RepeatWrapping
        t.anisotropy = low ? 2 : 4
        t.needsUpdate = true
        textures.push(t)
        slot.value = t
      })
    }
    return slot
  }
  const stone = load(false), slope = load(true)
  const depth = new MeshDepthMaterial()
  depth.onBeforeCompile = retire
  const material = new MeshStandardMaterial({vertexColors:true, roughness:.88})
  material.name = 'Boulder / oxidized granite'
  material.customProgramCacheKey = () => 'granite-'+(low ? 'lite' : 'full')
  material.onBeforeCompile = shader => {
    retire(shader)
    shader.uniforms.gStone = stone
    shader.uniforms.gSlope = slope
    const header = 'varying vec3 gPoint, gAxis; varying mat3 gBasis; varying float gClear;\n'
    shader.vertexShader = header + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      gPoint = position;
      gAxis = normal;
      mat3 gTurn = mat3(instanceMatrix);
      gBasis = mat3(modelViewMatrix) * mat3(normalize(gTurn[0]),normalize(gTurn[1]),normalize(gTurn[2]));
      gClear = (instanceMatrix*vec4(position,1.)).y / max(.05,length(gTurn[1]));
    `)
    shader.fragmentShader = header + (low ? '#define GRIT_LITE\n' : '') + surface + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec3 gN = normalize(gAxis);
        vec3 gW = gN*gN;
        gW *= gW*gW;
        gW /= max(.001, gW.x+gW.y+gW.z);
        vec3 gBase = graniteSample(gPoint*1.25,gW);
        vec3 gGrain = graniteSample(gPoint*8.37+vec3(.15,.62,.3),gW);
        float gAsh = dot(gBase,vec3(.3,.55,.15));
        float gMica = dot(gGrain,vec3(.36,.48,.16));
        float gCrystal = smoothstep(.162,.29,gMica);
        float gTone = max(.023,1.83*gAsh-.098)*(.41+3.83*gMica);
        vec3 gPigment = mix(vec3(gTone),gBase,.09);
        float gJoint = dot(normalize(gPoint),vec3(.54,.86,-.21))+.066*(gBase.r-.17)+.027*gMica;
        float gWidth = max(.001,fwidth(gJoint));
        float gQuartz = 1.-smoothstep(.004,.011+gWidth,abs(gJoint-.26));
        gPigment += vec3(.27,.253,.22)*gQuartz*smoothstep(.055,.19,gMica)*min(1.,.013/gWidth);
        #ifndef GRIT_LITE
          vec3 gSpeck = graniteSample(gPoint*53.11,gW);
          float gFeldspar = smoothstep(.054,.264,gSpeck.g);
          gPigment *= .51+1.35*gFeldspar;
          gPigment += .14*gCrystal*gFeldspar*vec3(1.,.83,.63);
        #endif
        diffuseColor.rgb *= gPigment*(.38+.62*smoothstep(-.01,.46,gClear));
        roughnessFactor = .95-.21*gCrystal;
      `).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 gRise = graniteRelief(gPoint*1.25,gW);
        #ifndef GRIT_LITE
          gRise += .62*graniteRelief(gPoint*8.37+vec3(.15,.62,.3),gW);
        #endif
        normal = normalize(normal + gBasis*(gRise-gN*dot(gN,gRise))*1.22);
      `)
  }
  return {material, depth, stone, dispose() {
    disposed = true
    for (const t of textures) t.dispose()
    material.dispose()
    depth.dispose()
  }}
}

// Object-space triplanar projection keeps every split and flake attached
// as the mass rotates. Project the three slope samples into one tangent.
const surface = /* glsl */ `
  uniform sampler2D gStone,gSlope;
  vec3 graniteSample(vec3 p, vec3 w) {
    return w.x*texture2D(gStone,p.zy).rgb+w.y*texture2D(gStone,p.xz).rgb+w.z*texture2D(gStone,p.xy).rgb;
  }
  vec3 graniteRelief(vec3 p, vec3 w) {
    vec2 a = w.x*(2.*texture2D(gSlope,p.zy).rg-1.);
    vec2 b = w.y*(2.*texture2D(gSlope,p.xz).rg-1.);
    vec2 c = w.z*(2.*texture2D(gSlope,p.xy).rg-1.);
    return vec3(b.x+c.x,a.y+c.y,a.x+b.y);
  }
`
