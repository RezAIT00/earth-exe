import { MeshStandardMaterial, Texture, TextureLoader } from 'three'

// One UV tile for the top, one for the walls. The bake in tools/roofs stores
// linear albedo multipliers, tangent normal XY and linear roughness.
export enum Tile {
  Paint, Membrane, Zinc, Louver,
  Fan, Stave, Skylight, Deck,
  Grate, Door, Masonry, Coping,
  Casing, Curtain, Screen, Cap,
  Rotor, // marker for the rotating portion of the near fan assembly
  Light,
}

function atlas(name: string) {
  // Geometry-only consumers have no DOM or image decoder.
  if (typeof document === 'undefined') return new Texture()
  const texture = new TextureLoader().load(import.meta.env.BASE_URL + 'roofs/' + name + '.webp')
  texture.name = 'Rooftop ' + name
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}

export function roofMaterial(high: boolean, storm: { value: number }, clock: { value: number }, dusk: { value: number }) {
  const material = new MeshStandardMaterial({
    map: atlas('coatings'), normalMap: high ? atlas('microstructure') : null,
    metalness: .19, roughness: .64, vertexColors: true,
  })
  material.name = 'Weathered rooftop finishes'
  material.onBeforeCompile = shader => {
    shader.uniforms.roofWetness = storm
    shader.uniforms.roofClock = clock
    shader.uniforms.roofDusk = dusk
    shader.vertexShader = 'uniform float roofClock;\nattribute vec2 roofTile;\nvarying vec3 roofSurface;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>', `#include <uv_vertex>
        float tile = roofTile.x >= 16. ? 0. : (normal.y > 0.5 ? roofTile.x : roofTile.y);
        vMapUv = (vec2(mod(tile, 4.0), floor(tile * .25)) +
          (vMapUv * 366.0 + 9.0) / 384.0) * .25;
        #ifdef USE_NORMALMAP
          vNormalMapUv = vMapUv;
        #endif
        float conducting = float(tile==2. || tile==15. || tile==11. || tile==3. || tile==14.);
        float porous = float(tile==5. || tile==10. || tile==7. || tile==1.);
        float emission = roofTile.x == 17. ? 1. : (tile == 9. ? .5 : 0.);
        roofSurface = vec3(.12 + .29 * conducting - .108 * porous, normal.y, emission);`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        bool spinning = roofTile.x == 16. && position.y < 0. && roofClock > 0.;
        mat2 rotorTurn;
        if (spinning) {
          float a = roofClock * (2.1 + instanceColor.r * 2.6);
          rotorTurn = mat2(cos(a), sin(a), -sin(a), cos(a));
          objectNormal.xz = rotorTurn * objectNormal.xz;
        }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (spinning) transformed.xz = rotorTurn * position.xz;`)
    shader.fragmentShader = 'uniform float roofWetness, roofDusk;\nvarying vec3 roofSurface;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        float wet = roofWetness * (.48 + .52 * max(0., roofSurface.y));
        #ifdef USE_NORMALMAP
          vec3 finishData = texture2D(normalMap, vNormalMapUv).rgb;
          float roughnessFactor = clamp(finishData.b, .22, .94);
        #else
          float roughnessFactor = roughness;
        #endif
        roughnessFactor = mix(roughnessFactor, .23, .6 * wet);
        diffuseColor.rgb *= 1. - .19 * wet;`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = roofSurface.x;')
      .replace('#include <emissivemap_fragment>', `
        if (roofSurface.z > .25 && roofDusk > 0.) {
          vec2 d = (fract(vMapUv*4.)-vec2(.5,1.)) * vec2(1.,1.8);
          float falloff = max(0., 1.-length(d));
          vec3 light = roofSurface.z > .75 ? vec3(3.8) : diffuseColor.rgb * falloff * falloff * 2.6;
          totalEmissiveRadiance += vec3(1.,.62,.27)*light*roofDusk;
        }`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP
          vec2 xy = (finishData.rg * 2. - 1.) * .73;
          normal = normalize(tbn * vec3(xy, sqrt(max(.01, 1. - dot(xy,xy)))));
        #endif`)
  }
  material.customProgramCacheKey = () => 'roofs-weathered-2'
  return material
}
