import {windowLight,type WindowLight} from '../sky/glass'
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial,
  MeshDistanceMaterial, MeshStandardMaterial, RepeatWrapping, Vector3 } from 'three'
import {localFinish} from '../../core/finish'
import { rng } from '../../core/math'
import type { Frame, Tier, City } from '../../core/types'
import { architecture } from './architecture'
import { PER_ROW, TEXELS } from './sections'
import { surfaceFunctions, surfaceLighting } from './surfaces'

/** Seamless multi-scale staining and independent pore normals/gravel noise.
 * The mip chain is important on long, nearly edge-on walls. */
function weatherField() {
  const n = 256, random = rng(0x760bed19)
  const pixels = new Uint8Array(n * n * 4)
  const grid = new Float32Array(n * n)
  const value = new Float32Array(n * n)
  for (let cells = 8, gain = 125; cells < n; cells *= 2, gain *= .74) {
    for (let i = 0; i < cells * cells; i++) grid[i] = random() - .5
    for (let y = 0; y < n; y++) {
      const v = y * cells / n, row = Math.floor(v)
      const a = row * cells, b = ((row + 1) % cells) * cells
      const fy = v - row, t = fy * fy * (3 - 2 * fy)
      for (let x = 0; x < n; x++) {
        const u = x * cells / n, k = Math.floor(u), m = (k + 1) % cells
        const fx = u - k, s = fx * fx * (3 - 2 * fx)
        const p = grid[a + k] + (grid[a + m] - grid[a + k]) * s
        const q = grid[b + k] + (grid[b + m] - grid[b + k]) * s
        value[y * n + x] += gain * (p + (q - p) * t)
      }
    }
  }
  for (let i = 0; i < value.length; ++i) {
    pixels[4 * i] = Math.min(255, Math.max(0, 128 + value[i]))
    pixels[4 * i + 1] = random() * 256
    pixels[4 * i + 2] = random() * 256
    pixels[4 * i + 3] = random() * 256
  }
  const map = new DataTexture(pixels, n, n)
  map.name = 'Facade aggregate and weathering'
  map.generateMipmaps = true
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

const vertexInputs = /* glsl */ `
uniform highp sampler2D fSections;
attribute vec4 aPanel;
#ifdef FACADE_COLOR
  varying vec2 fCoord;
  flat out vec4 fBlock, fFace, fDamage, fUp;
  flat out float fPanelLayout;
#endif
`

const transform = /* glsl */ `
  int fId = int(aPanel.x);
  ivec2 fAddress = ivec2((fId % ${PER_ROW}) * ${TEXELS}, fId / ${PER_ROW});
  vec4 fR0 = texelFetch(fSections, fAddress, 0);
  vec4 fR1 = texelFetchOffset(fSections, fAddress, 0, ivec2(1, 0));
  vec4 fR2 = texelFetchOffset(fSections, fAddress, 0, ivec2(2, 0));
  vec4 fPhysical = texelFetchOffset(fSections, fAddress, 0, ivec2(3, 0));
  vec4 fBuilding = texelFetchOffset(fSections, fAddress, 0, ivec2(4, 0));
  int fFlags = int(fBuilding.w);
  float fKind = aPanel.y;
  bool fCrushed = (fFlags & 8) != 0 || ((fFlags & 3) != 0 && fPhysical.x <= .23);
  bool fHidden = (fFlags & 20) != 0
    || (fKind == 2.0 && (fFlags & 2) == 0)
    || (fKind == 3.0 && (fFlags & 1) == 0)
    || (fKind >= 5.0 && fCrushed)
    || (fKind >= 7.0 && fPhysical.x < .33);
  vec4 fP = vec4(position, 1.0);
  if (!fHidden && fFlags != 0 && fKind <= 4.0) {
    // A seam uses the exact same function on both walls and cap rim.
    vec3 fRand = fract(position.xzx * vec3(.1381, .1197, .1147) + fPhysical.z * .02);
    fRand += dot(fRand, fRand.yzx + 21.17);
    float fChip = fract((fRand.x + fRand.z) * fRand.y);
    float fBite = (.12 + fChip * .83) * min(1.0, .24 * (fPhysical.w - fPhysical.z));
    // Keep the solver's contact plane on the downward side of settled rubble.
    bool atRest = (fFlags & 8) != 0;
    if (fCrushed) {
      // The outer LOD retains exactly the same vertex on both sides of a
      // join. Fold the free lip while preserving the low contact corners.
      float fSign = position.y == fPhysical.z ? 1. : -1.;
      if (!atRest || fSign*fR1.y <= 0.) {
        fP.y += fSign*fBite*min(3.8,.34*(fPhysical.w-fPhysical.z));
        fP.xz += (fract(fRand.xy)-.5)*min(4.7,.39*(fPhysical.w-fPhysical.z));
      }
    } else {
      if ((fFlags & 1) != 0 && position.y == fPhysical.z) fP.y += fBite;
      if ((fFlags & 2) != 0 && position.y == fPhysical.w) fP.y -= fBite;
    }
  }
  vec3 fPosition = fHidden ? vec3(0.0) : vec3(dot(fR0,fP), dot(fR1,fP), dot(fR2,fP));
  #ifdef FACADE_COLOR
    vec4 fModule = texelFetchOffset(fSections, fAddress, 0, ivec2(5,0));
    fPanelLayout = fModule.w;
    mat3 fRotation = transpose(mat3(fR0.xyz, fR1.xyz, fR2.xyz));
    fCoord = aPanel.zw / 32.0;
    if (fKind == 0.0) fCoord.y = position.y - fBuilding.x;
    else if (fKind <= 4.0) fCoord -= 1024.0;
    fBlock = vec4(fModule.xy, fBuilding.yz);
    fFace = vec4(fKind, aPanel.w / 32.0, fBuilding.w, fBuilding.x);
    fDamage = vec4(fPhysical.xy, fPhysical.zw - fBuilding.x);
    vec3 fAxis = abs(normal.y) > .5 ? vec3(0.,0.,1.) : vec3(0.,1.,0.);
    fUp = vec4(normalize(normalMatrix * fRotation * fAxis), dot(normal.xz,vec2(31.84,14.27)));
  #endif
`

function vertexShader(source: string, color: boolean) {
  const declarations = (color ? '#define FACADE_COLOR\n' : '') + vertexInputs
  let shader = source.replace('void main() {', declarations + '\nvoid main() {\n' + transform)
    .replace('#include <begin_vertex>', 'vec3 transformed = fPosition;')
  if (color) shader = shader.replace('#include <beginnormal_vertex>', `
    vec3 objectNormal = normalize(transpose(mat3(cross(fR1.xyz, fR2.xyz), cross(fR2.xyz, fR0.xyz),
                                      cross(fR0.xyz, fR1.xyz))) * normal);
  `)
  return shader
}

export function facadeMaterials(sections: DataTexture, tier: Tier,city?:City, light?:WindowLight) {
  const detail=architecture(city,tier)
  const map = weatherField()
  const standard = new MeshStandardMaterial({ roughness: .75 })
  const depth = new MeshDepthMaterial()
  const distance = new MeshDistanceMaterial()
  const uniforms = {
    ...(light??windowLight()),...detail.uniforms,
    fRegion:{value:localFinish(city?.map)},
    fSections: { value: sections }, fWeather: { value: map },
    fDay: { value: 1 }, fSun: { value: new Vector3() }, fClock: { value: 0 }, fStorm: {value:0},
  }
  const high = tier === 'high'
  // Architecture is loaded once, before material creation. Let the
  // compiler remove the unused fallback wall shader and its room model.
  // Distinct program keys also cover recovery after a failed atlas load.
  const scanned=uniforms.fSheets.value>0
  const finish=surfaceFunctions.replace('uniform float fSheets;',
    scanned?'const float fSheets=1.;':'const float fSheets=0.;')
  standard.name = 'District facades'
  standard.customProgramCacheKey = () => 'facades-color-' + tier + (scanned?'-survey':'-fallback')
  standard.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = vertexShader(shader.vertexShader, true)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', (high ? '#define FACADE_HIGH\n' : '') + finish + '\nvoid main() {')
      .replace('#include <normal_fragment_maps>', surfaceLighting)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        reflectedLight.indirectSpecular *= fFinish.environment*fVisibility;
        reflectedLight.indirectDiffuse *= fVisibility;
      `)
  }
  for (const material of [depth, distance]) {
    material.customProgramCacheKey = () => 'facades-' + material.type
    material.onBeforeCompile = shader => {
      shader.uniforms.fSections = uniforms.fSections
      shader.vertexShader = vertexShader(shader.vertexShader, false)
    }
  }
  return {
    standard, depth, distance,detail,
    // The near architecture pass does not own the roof. Aerial imagery
    // uniforms added here can be consumed at FACADE_ROOF in surfaces.ts.
    uniforms,
    update(frame: Frame) {
      detail.update(frame.realTime)
      uniforms.fSun.value.copy(frame.sun)
      uniforms.fDay.value = frame.daylight * (1-.47*(frame.storm??0))
      uniforms.fStorm.value = frame.storm??0
      uniforms.fClock.value = frame.reducedMotion ? 0 : frame.time
    },
    dispose() {
      standard.dispose()
      depth.dispose()
      distance.dispose()
      map.dispose()
      detail.dispose()
    },
  }
}
