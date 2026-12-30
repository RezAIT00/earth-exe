import { InstancedMesh, Material, Mesh, ShaderChunk, Vector4 } from 'three'
import type { Vector3 } from 'three'
import type { Context, Frame, SimEvent } from '../../core/types'
import {districtSun,wideSun} from './reach'
import {fireTransfer,fireUniforms,smokeCover,fireBounce} from '../fire/transport'
import { createIrradianceField } from './irradiance'
import { createDistrictField } from './district'
import type { Weather } from './weather'

// Only receivers in this city get the lighting extension. Keep Three's
// standard material model, custom vertex deformation and any facade shading.
// Standard and custom materials use the same sun and cloud transmission.
const declarations = /* glsl */`
  ${fireUniforms}
  uniform highp sampler2D citySkyField;
  uniform vec4 citySkyWindow; // origin in metres, proximity, log2(texels / metre)
  uniform vec4 citySkyWind;   // cloud travel, cloud strength, reflected sunlight
  uniform vec3 citySkySun;
  #ifdef CITY_SKY_GARDEN
    uniform highp sampler2D cityDistrict;
    uniform float cityDistrictScale;
    vec4 surveyShade(vec2 world) {
      vec2 p=world*cityDistrictScale;
      float rim=1.-smoothstep(.488,.50,max(abs(p.x),abs(p.y)));
      return textureLod(cityDistrict,p+.5,0.)*rim;
    }
    float cityObstruction(vec3 p,float t) {
      vec3 q=p+citySkySun*t;
      vec3 b=surveyShade(q.xz).rgb;
      float masonry=step(.004,b.r)*smoothstep(-.65,1.15,51.*b.r-q.y);
      float h=51.*b.g;
      float leaves=smoothstep(.20,.56,q.y/max(.65,h))*(1.-smoothstep(h-1.7,h+.74,q.y));
      return max(.87*masonry,.80*b.b*leaves);
    }
    float distantSun(vec3 p) {
      if(p.y>51.)return 1.;
      float a=max(cityObstruction(p,4.4),cityObstruction(p,10.8));
      float b=cityObstruction(p,18.5);
      #ifndef CITY_SKY_LITE
        b=max(b,max(cityObstruction(p,27.2),cityObstruction(p,36.9)));
      #endif
      return .966-.864*max(a,b);
    }
  #endif

  #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
  // Stable weighted PCF. Each comparison is bilinearly filtered by WebGL.
  // Fixed, symmetric taps keep a shadow stationary on a slow camera pan.
  float citySunShadow(highp sampler2DShadow depthMap, vec2 resolution, float intensity,
                      float bias, float radius, vec4 coord, vec3 worldPoint) {
    vec3 uv = coord.xyz / coord.w;
    #ifdef USE_REVERSED_DEPTH_BUFFER
      uv.z -= bias;
    #else
      uv.z += bias;
    #endif
    #ifdef FINE_SCATTER
      // Fine vegetation covers only a few samples. Its own baked skylight
      // handles self-occlusion. A single bilinear depth comparison picks up
      // changing tree and building shadows without filtering each leaf twice.
      vec2 border=abs(uv.xy*2.-1.);
      float borderFade=smoothstep(.81,.995,max(border.x,border.y));
      if(borderFade>=1.)return .799;
      float local=texture(depthMap,uv-vec3(0.,0.,.000008));
      return mix(1.,mix(local,.799,borderFade),intensity);
    #endif
    // Follow the projected receiver plane at each tap. A flat depth test
    // across the whole kernel would shadow a sun-facing sloped surface
    // against itself. Bound the correction for nearly edge-on triangles.
    vec3 dx = dFdx(uv), dy = dFdy(uv);
    float det = dx.x * dy.y - dx.y * dy.x;
    vec2 slope = vec2(dx.z * dy.y - dy.z * dx.y, dy.z * dx.x - dx.z * dy.x);
    slope *= sign(det) / max(abs(det), 1e-14);
    vec2 stepUV = radius / resolution;
    vec2 dz = clamp(slope * stepUV, vec2(-.00045), vec2(.00045));
    #if defined(CITY_SKY_GARDEN) && defined(DOUBLE_SIDED)
      // Thin double-sided cladding casts from the very plane being lit.
      // Cover the four hardware comparisons *within* each bilinear tap.
      // Normal bias already accounts for the first part of this footprint.
      float footprint = .75 * (abs(dz.x) + abs(dz.y)) / max(radius, 1.);
      #ifdef USE_REVERSED_DEPTH_BUFFER
        uv.z += footprint;
      #else
        uv.z -= footprint;
      #endif
    #endif
    vec2 edge = abs(uv.xy * 2.0 - 1.0);
    float rim = smoothstep(0.77, 0.99, max(edge.x, edge.y));
    // Continue with average canyon occlusion past the map boundary instead
    // of a rectangular line where the district abruptly turns fully lit.
    #ifdef CITY_SKY_REACH
      float distant = rim>.0 ? districtLight(worldPoint) : 1.;
    #elif defined(CITY_SKY_GARDEN)
      float distant = rim>.0 ? distantSun(worldPoint) : 1.;
    #else
      float distant = mix(0.39, 1.0, smoothstep(0., 150., worldPoint.y));
    #endif
    if (rim >= 1.0 || uv.z >= 1.0 || uv.z < 0.0) return mix(1., distant, intensity);
    vec3 x = vec3(stepUV.x, 0., dz.x);
    vec3 y = vec3(0., stepUV.y, dz.y);
    #ifdef CITY_SKY_LITE
      // Rotate the four taps off the axes so a single leaf does not
      // project a square, flat-topped kernel on the lower resolution map.
      vec3 a = x * .75 + y * .32;
      vec3 b = y * .75 - x * .32;
      float amount = (texture(depthMap, uv + a) + texture(depthMap, uv - a) +
                      texture(depthMap, uv + b) + texture(depthMap, uv - b)) * .25;
    #else
      float amount = 4.0 * texture(depthMap, uv);
      amount += 2.0 * (texture(depthMap, uv + x) + texture(depthMap, uv - x) +
                       texture(depthMap, uv + y) + texture(depthMap, uv - y));
      amount += texture(depthMap, uv + x + y) + texture(depthMap, uv - x - y) +
                texture(depthMap, uv - x + y) + texture(depthMap, uv + x - y);
      amount *= .0625;
    #endif
    return mix(1., mix(amount, distant, rim), intensity);
  }
  #endif
`

const direct = /* glsl */`
  vec3 citySkyP = cameraPosition - vViewPosition * mat3(viewMatrix);
  #ifdef GROVE_SHADE
    citySkyP+=treeOffset;
  #endif
  // Project one cloud layer onto the city along the sun vector. The roof,
  // facade and pavement under the same cloud see the same attenuation.
  vec2 citySkyUV = citySkyP.xz - citySkyP.y * citySkySun.xz / max(.05, citySkySun.y);
  citySkyUV = (citySkyUV - citySkyWind.xy) / 2370. + vec2(.137, .639);
  #ifdef FINE_SCATTER
    float citySkyCover=.461;
  #else
    float citySkyCover = texture2D(citySkyField, citySkyUV).a;
  #endif
  float citySkyTransmission = 1. - citySkyWind.z * smoothstep(.265,.814,citySkyCover);
  ${smokeCover}
`

const indirect = /* glsl */`
  #if defined(RE_IndirectDiffuse) && !defined(FINE_SCATTER)
    // Blue skylight is visible through cloud shadows. A fraction of the
    // directional light bounces from sun-facing masonry into shaded streets.
    vec3 skyN = normal * mat3(viewMatrix);
    float skyStreet = 1. - smoothstep(6., 76., citySkyP.y);
    vec2 skyLocal = (citySkyP.xz - citySkyWindow.xy) / 160.;
    // Fade in eye space, independent of the grid's snapped 20 m steps.
    vec2 offsetXZ = citySkyP.xz - cameraPosition.xz;
    float skyWeight = citySkyWindow.z * skyStreet *
        (1. - smoothstep(34.*34., 58.*58., dot(offsetXZ, offsetXZ)));
    float skyAmbient = 1.;
    float skyBounce = .18;
    if (skyWeight > 0.) {
      // The normal offset avoids counting the wall underneath a receiver as
      // its opposite wall. Integrate over ~1, 5, and 16 metre footprints.
      vec2 skyOrigin = skyLocal + skyN.xz * .008;
      vec3 nearMask = textureLod(citySkyField, skyOrigin, citySkyWindow.w).rgb;
      vec2 midMask = textureLod(citySkyField, skyOrigin + skyN.xz * .017, citySkyWindow.w + 2.3).rg;
      vec2 farMask = textureLod(citySkyField, skyOrigin + skyN.xz * .045, citySkyWindow.w + 4.).rg;
      float canopy = (.59 * nearMask.g + .41 * midMask.g) * (1. - smoothstep(.3, 6.5, citySkyP.y));
      float walls = .47 * nearMask.r + .29 * midMask.r + .40 * farMask.r;
      #ifdef CITY_SKY_GARDEN
        // Low roofs leave the top of the hemisphere exposed. Light from
        // open lawns reaches vertical trim, soffits and the base of trees.
        walls *= 1. - .76 * smoothstep(1., 8., citySkyP.y);
        float lawn = (1. - farMask.r) * (1. - .74 * canopy) * (1. - max(0., skyN.y));
        float reach = 1. - smoothstep(1., 6., citySkyP.y);
        irradiance += vec3(.149,.172,.068) * lawn * reach * skyWeight * citySkyWind.w;
      #endif
      // A ground plan cannot tell a sun deck from a dark building interior.
      // Keep upward-facing roofs above the street open to the full sky.
      walls *= 1. - smoothstep(2.5, 7., citySkyP.y) * max(0., skyN.y);
      float feet = nearMask.b * (1. - smoothstep(.21, 1.27, citySkyP.y));
      skyAmbient -= skyWeight * min(.76, walls + .55 * canopy + .66 * feet);
      // Approximate the solid angle of nearby illuminated walls in the
      // hemisphere opposite the sun. Offset in the sun bearing, in metres.
      vec2 bounceUV = clamp(skyLocal - citySkySun.xz * .115, vec2(.085), vec2(.915));
      float facingWall = textureLod(citySkyField, bounceUV, citySkyWindow.w + 4.3).r;
      skyBounce = mix(skyBounce, facingWall, skyWeight);
    }
    #ifdef CITY_SKY_GARDEN
      // The detailed contact field near the camera and the district-wide
      // estimate are complementary. Avoid applying both at full strength.
      if(citySkyP.y<29.) {
        vec4 district=surveyShade(citySkyP.xz+skyN.xz*.82);
        float leafCover=district.b*(1.-smoothstep(.18,.96,citySkyP.y/max(.1,district.g*51.)));
        float eave=district.a*(1.-smoothstep(.0,3.4,citySkyP.y));
        float ambient=min(.72,.62*leafCover+.49*eave);
        skyAmbient=min(skyAmbient,1.-ambient*(1.-.54*skyWeight));
        skyBounce*=1.-.36*leafCover;
      }
    #endif
    float skyFacing = max(0., dot(skyN, normalize(vec3(-citySkySun.x,.65,-citySkySun.z))));
    float skyWarm = skyStreet * skyFacing * citySkyWind.w * citySkyTransmission;
    irradiance += vec3(1., .744, .509) * skyWarm * (.20 + .69 * skyBounce);
    irradiance *= skyAmbient;
    #ifdef RE_IndirectSpecular
      radiance *= mix(1., skyAmbient, .56);
    #endif
    ${fireBounce}
  #endif
`

const lights = ShaderChunk.lights_fragment_begin
  .replace('getDirectionalLightInfo( directionalLight, directLight );', `$&
    directLight.color *= citySkyTransmission;`)
  .replace(/directLight\.color \*= [^\n]*getShadow\( directionalShadowMap[^\n]+/, `
    #ifdef SHADOWMAP_TYPE_PCF
      directLight.color *= receiveShadow ? citySunShadow(directionalShadowMap[ i ],
        directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity,
        directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius,
        #ifdef GROVE_SHADE
          directionalShadowMatrix[ i ]*vec4(citySkyP+citySkySun*.213,1.),
        #else
          vDirectionalShadowCoord[ i ],
        #endif
        citySkyP) : 1.;
    #else
      $&
    #endif`)

export function createLighting(ctx: Context, low: boolean, sun: Vector3, summer = false) {
  const field = createIrradianceField(ctx, low)
  const transfer=fireTransfer(low)
  ctx.fireTransfer=transfer
  const belt = districtSun(ctx,low)
  const district = summer && ctx.city?.map?.radius ? createDistrictField(ctx, low) : undefined
  const wind = new Vector4()
  const uniforms = {
    ...belt?.uniforms,
    ...transfer.uniforms,
    citySkyField: { value: field.texture }, citySkyWindow: { value: field.window },
    citySkyWind: { value: wind }, citySkySun: { value: sun },
    ...(district ? {cityDistrict: { value: district.texture }, cityDistrictScale: { value: 1/district.span }} : {}),
  }
  const installed = new Map<Material, () => void>()
  let previous = -1
  // Street instancing and walking update later than the sun. Read their
  // submitted transforms once at draw time, including the first street frame.
  const before = ctx.scene.onBeforeRender
  const prepare: typeof before = function (...args) {
    before.apply(ctx.scene, args)
    if (args[2] === ctx.camera) {
      field.update(ctx.frame)
      district?.update(ctx.frame)
      belt?.update(ctx.frame)
    }
  }
  ctx.scene.onBeforeRender = prepare

  function bind(material: Material) {
    if (installed.has(material) || !('isMeshStandardMaterial' in material ||
        'isMeshLambertMaterial' in material || 'isMeshPhongMaterial' in material)) return
    const original = material.onBeforeCompile
    const key = material.customProgramCacheKey
    const variant = key.call(material) + (low ? '/sky-lite' : '/sky') + (summer ? '/summer' : '') + (belt ? '/reach' : '')
    const cacheKey = () => variant
    const compile: Material['onBeforeCompile'] = function (shader, renderer) {
      original.call(material, shader, renderer)
      if (!shader.fragmentShader.includes('#include <lights_fragment_begin>')) return
      Object.assign(shader.uniforms, uniforms)
      shader.fragmentShader = (low ? '#define CITY_SKY_LITE\n' : '') +
        (summer ? '#define CITY_SKY_GARDEN\n' : '') + (belt?'#define CITY_SKY_REACH\n'+wideSun:'') + declarations +
        shader.fragmentShader
          .replace('#include <lights_fragment_begin>', direct + lights)
          .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>' + indirect)
    }
    material.onBeforeCompile = compile
    material.customProgramCacheKey = cacheKey
    material.needsUpdate = true
    function restore() {
      if (material.onBeforeCompile === compile) material.onBeforeCompile = original
      if (material.customProgramCacheKey === cacheKey) material.customProgramCacheKey = key
      material.removeEventListener('dispose', restore)
      installed.delete(material)
      material.needsUpdate = true
    }
    installed.set(material, restore)
    material.addEventListener('dispose', restore)
  }

  return {
    restoreGraphics(){belt?.restoreGraphics()},
    update(frame: Frame, day: number, weather: Weather, clear = 0) {
      // The sky is created first. Other batches arrive before the initial
      // world update and shader warmup. Never traverse the city per frame.
      if (previous !== ctx.root.children.length) {
        previous = ctx.root.children.length
        ctx.root.traverse(item => {
          if (item instanceof InstancedMesh) field.collect(item)
          if (!(item instanceof Mesh) || !item.receiveShadow) return
          if (Array.isArray(item.material)) item.material.forEach(bind)
          else bind(item.material)
        })
      }
      const illumination = day * (1 - weather.storm)
      const travel = frame.reducedMotion ? 0 : frame.time
      wind.set(frame.wind.x * travel, frame.wind.y * travel,
        (.39 + weather.storm * .28 - clear * .265) * illumination, illumination)
    },
    onEvent(event: SimEvent) {
      field.onEvent(event)
      district?.onEvent(event)
      belt?.onEvent(event)
    },
    dispose() {
      if (ctx.scene.onBeforeRender === prepare) ctx.scene.onBeforeRender = before
      for (const restore of installed.values()) restore()
      if(ctx.fireTransfer===transfer)delete ctx.fireTransfer
      transfer.clear()
      field.dispose()
      district?.dispose()
      belt?.dispose()
    },
  }
}
