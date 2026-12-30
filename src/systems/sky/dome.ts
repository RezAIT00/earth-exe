import {
  BackSide, BoxGeometry, Color, Mesh, PMREMGenerator, RepeatWrapping, Scene,
  ShaderMaterial, Texture, Vector2, Vector3,
} from 'three'
import type { WebGLCubeRenderTarget } from 'three'
import {windowLight} from './glass'
import type { Weather } from './weather'
import type { Context, Frame } from '../../core/types'

// Rotate the box with the view only. No finite radius, recentering, or sky
// depth to leak into a walking camera's near plane or the post depth pass.
const vertexShader = /* glsl */`
  varying vec3 vRay;
  void main() {
    vRay = position;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    #ifdef USE_REVERSED_DEPTH_BUFFER
      gl_Position.z = 0.0;
    #else
      gl_Position.z = gl_Position.w;
    #endif
  }
`

const fragmentShader = /* glsl */`
  varying vec3 vRay;
  uniform sampler2D clouds, golden, rain;
  uniform vec3 weather;
  uniform vec2 status;
  uniform float loaded;
  uniform vec3 sun;
  uniform vec2 azimuth;
  uniform float elevationScale;
  uniform vec2 drift;
  uniform vec3 horizon;
  uniform float daylight;
  uniform float dusk;
  uniform bool probe;

  vec3 photograph(sampler2D photo,vec3 ray, float mu, float height) {
    // Wind shears the upper layer slightly. Keep both the horizon and the
    // bright opening in the clouds pinned to the actual light direction.
    ray.xz -= drift * ray.y * (1.0 - smoothstep(0.90, 0.999, mu));
    ray.y *= height;
    float along = dot(ray.xz, azimuth);
    float side = dot(ray.xz, vec2(-azimuth.y, azimuth.x));
    vec2 uv = vec2(0.5 + atan(side, along + 1e-7) * 0.1591549431,
                   atan(max(ray.y, 0.0), max(length(ray.xz), 1e-6)) * 0.6366197724);
    // Avoid a blurred longitude seam when a pixel quad spans u=1 -> 0.
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    dx.x -= round(dx.x);
    dy.x -= round(dy.x);
    // Longitude collapses at the zenith. Sampling a hemisphere-wide mip
    // level there would bring the bright horizon back as a pinhole.
    dx.x *= length(ray.xz);
    dy.x *= length(ray.xz);
    vec3 code = textureGrad(photo, uv, dx, dy).rgb;
    return (exp2(code * 6.0) - 1.0) * 0.125;
  }

  void main() {
    vec3 ray = normalize(vRay);
    float y = max(ray.y, 0.0);
    float mu = clamp(dot(ray, sun), -1.0, 1.0);
    float clearDay=smoothstep(.72,.998,daylight)*(1.-weather.x)*(1.-weather.z);
    #ifdef SUMMER_SKY
    // Bring some distant cloud structure down into the shallow angle visible
    // from a drone. Preserve the solar direction and the reflection probe.
    float lakeBand=(1.-smoothstep(.0,.41,y))*(1.-smoothstep(.82,.985,mu));
    float lift=elevationScale*(1.+.83*lakeBand*smoothstep(.71,.955,daylight));
    vec3 photo = photograph(clouds,ray,mu,probe ? 1. : lift);
    #else
    // Distant cumulus below the tops of high-rises. A cubic falloff
    // keeps elevation monotone from the low bank up through the zenith.
    float bank=max(0.,1.-y/.49);
    float stretch=1.21*bank*bank*bank*clearDay*(1.-smoothstep(.80,.975,mu));
    vec3 photo = photograph(clouds,ray,mu,elevationScale*(probe ? 1. : 1.+stretch));
    #endif
    vec3 clearSky = mix(vec3(0.43, 0.56, 0.79), vec3(0.067, 0.15, 0.315), sqrt(y));
    vec3 sky = mix(clearSky, photo, loaded);
    float cloud = smoothstep(0.48, 0.96, sky.r / max(sky.b, 0.005));
    float forwardLight = pow(max(mu, 0.0), 7.0);
    float backlight = pow(max(mu, 0.0), 3.0);

    #ifdef SUMMER_SKY
    // The lakefront panorama is already balanced for white cumulus and
    // blue air. As the sun drops, warm the clouds first, then the sky.
    vec3 summerTint=mix(vec3(.733,.887,1.064),vec3(1.),smoothstep(.565,.87,sky.r/max(sky.b,.005)));
    vec3 afternoon = sky * mix(summerTint, vec3(1.225,.885,.645),
                               dusk * (.3 + .5 * cloud + .2 * backlight));
    // Preserve the source's reflection highlights. Roll off the visible
    // aureole separately so it doesn't obscure the resolved solar disc.
    float solarVeil = smoothstep(.64,1.,mu);
    afternoon *= mix(vec3(1.),vec3(1.08,1.,.925),solarVeil)
                 / (1. + .36 * solarVeil * max(0.,sky.g-.24));
    #else
    // The shadows of the clouds see cold skylight. Brighter faces warm
    // toward the solar azimuth, most noticeably when crossing twilight.
    float rim = smoothstep(0.38, 1.25, sky.g);
    vec3 tint = mix(vec3(0.78, 1.02, 1.16), vec3(1.31, 0.951, 0.565),
                    clamp(0.68 * rim + 0.49 * backlight, 0.0, 1.0));
    vec3 afternoon = sky * tint * (1.15 / (1.0 + 0.88 * backlight + 0.067 * sky.g));
    // The clear portions carry the blue of the upper sky. Keep the bright
    // cloud edges neutral in both the visible dome and the reflection probe.
    afternoon *= mix(vec3(.68,.875,1.08), vec3(1.055,1.025,1.), cloud);
    afternoon += vec3(0.235, 0.095, 0.021) * forwardLight;
    #endif
    vec3 twilight = mix(vec3(0.10, 0.17, 0.33), vec3(0.63, 0.22, 0.095),
                        (0.26 + 0.74 * forwardLight) * (1.0 - 0.6 * y));
    twilight *= 0.32 + 1.35 * min(sky.g, 1.25);

    // Night light comes from the city below. Use cloud coverage instead
    // of the photograph's solar luminance so there is no second sun.
    vec3 night = mix(vec3(0.022, 0.038, 0.081), vec3(0.008, 0.017, 0.044), y);
    #ifdef SUMMER_SKY
    float nightCloud = cloud * (.21 + .245 * log2(1. + sky.g)) * (1. - solarVeil);
    night += mix(vec3(.052,.037,.035), vec3(.015,.018,.026), sqrt(y)) * nightCloud;
    #else
    night += mix(vec3(0.065, 0.047, 0.041), vec3(0.016, 0.021, 0.032), sqrt(y))
             * cloud * (0.35 + 0.65 * min(1.0, sky.g));
    #endif

    vec3 radiance = mix(night, afternoon, daylight * daylight);
    radiance += dusk * twilight * 0.49;
    float lowSun=smoothstep(.105,.545,daylight)*(1.-smoothstep(.56,.97,daylight))*status.x;
    float sunY=length(sun.xz)/max(.052,sun.y);
    if(lowSun>0.) {
      vec3 orange=photograph(golden,ray,mu,clamp(.10658*sunY,.47,2.4));
      float nearSun=pow(max(0.,mu),5.);
      vec3 blush=mix(vec3(.57,.683,.913),vec3(1.04,.525,.225),min(1.,nearSun*1.34));
      vec3 sunset=orange*blush+vec3(.83,.277,.069)*nearSun*.41;
      radiance=mix(radiance,sunset,.86*lowSun);
    }
    vec3 veil=vec3(.842,.391,.122)*exp2(-13.*y)*(.07+backlight*.17);
    radiance+=veil*weather.z;
    if(weather.x>0.){
      vec3 cloudBank=photograph(rain,ray,mu,1.21);
      float silver=dot(cloudBank,vec3(.25,.63,.12));
      vec3 overcast=vec3(.070,.094,.122)*(.47+min(1.93,2.68*silver*silver));
      overcast+=vec3(.15,.21,.29)*smoothstep(.63,3.,silver)*.46;
      overcast*=.23+.82*daylight+weather.y*1.26;
      radiance=mix(radiance,overcast,weather.x*status.y);
    }
    if (probe) {
      // One neutral sky-only capture. Diffuse urban bounce below the
      // skyline, with direct sunlight supplied by the directional light.
      #ifdef SUMMER_SKY
      vec3 upper = mix(sky, vec3(dot(sky, vec3(.213,.715,.072))), .53);
      // Grass, paths and the low tree line fill the bottom hemisphere
      // of polished metal and painted trim. The sun supplies direct glints.
      vec3 ambient = mix(vec3(.178,.193,.113), vec3(.108,.134,.088),
                         smoothstep(-.72,-.14,ray.y));
      ambient = mix(ambient, vec3(.51,.64,.79), smoothstep(-.09,.04,ray.y));
      gl_FragColor = vec4(mix(ambient, min(upper, vec3(5.4)), smoothstep(.0,.1,y)), 1.);
      #else
      vec3 upper = mix(afternoon, vec3(dot(afternoon, vec3(0.213, 0.715, 0.072))), 0.24);
      vec3 ambient = mix(vec3(0.105, 0.104, 0.113), vec3(0.65, 0.72, 0.80),
                         smoothstep(-0.28, 0.0, ray.y));
      gl_FragColor = vec4(mix(ambient, min(upper, vec3(3.8)), smoothstep(0.0, 0.12, y)), 1.0);
      #endif
      return;
    }
    // Resolve the ~0.53 degree solar disc independently of the texture's
    // radiance ceiling, without sub-texel shimmer or a baked bloom cone.
    float angle = length(ray - sun);
    float aa = max(0.00015, fwidth(angle) * 0.5);
    float disk = 1.0 - smoothstep(0.00465 - aa, 0.00465 + aa, angle);
    float aureole = 0.66 / (1.0 + 980.0 * angle * angle);
    radiance += mix(vec3(1.0, 0.78, 0.45),vec3(1.,.542,.19),dusk) * (disk * 22.0 + aureole) * smoothstep(0.13, 0.59, daylight)*(1.-weather.x);

    gl_FragColor = vec4(radiance, 1.0);
    #include <tonemapping_fragment>
    // Match Three's fog in both display and linear offscreen passes.
    // At altitude the visible skyline is below horizontal. Fade smoothly
    // under it rather than drawing a bright seam through the distant city.
    float drop=clamp(cameraPosition.y/15400.,0.,.21);
    float angular=smoothstep(-.0008-drop,.095+lowSun*.124+weather.x*.036,ray.y);
    #ifdef SUMMER_SKY
      angular=mix(angular,smoothstep(-.0008-drop,.056,ray.y),smoothstep(.67,.95,daylight)*(1.-weather.x));
    #else
      angular=mix(angular,smoothstep(-.0008-drop,.051,ray.y),clearDay);
    #endif
    gl_FragColor.rgb=mix(horizon,gl_FragColor.rgb,angular);
    gl_FragColor.rgb+=vec3(.74,.277,.088)*forwardLight*lowSun*exp2(-99.*pow(abs(ray.y-.027),2.))*.61*angular*(1.-weather.x);
    #include <colorspace_fragment>
  }
`

export function createDome(ctx: Context, horizon: Color, low: boolean, summer = false) {
  const { scene, root } = ctx
  const texture = new Texture()
  texture.name = 'Upper hemisphere · log radiance'
  texture.wrapS = RepeatWrapping
  texture.flipY = false // flipped when decoding the ImageBitmap
  const golden=new Texture(),rain=new Texture()
  for(const layer of [golden,rain]){layer.flipY=false;layer.wrapS=RepeatWrapping}
  golden.name='Low sun'
  rain.name='Storm front'
  const uniforms = {
    golden:{value:golden},rain:{value:rain},
    weather:{value:new Vector3()},status:{value:new Vector2()},
    clouds: { value: texture }, loaded: { value: 0 }, probe: { value: false },
    sun: { value: new Vector3() }, azimuth: { value: new Vector2() },
    elevationScale: { value: 1 }, drift: { value: new Vector2() },
    daylight: { value: 1 }, dusk: { value: 0 }, horizon: { value: horizon },
  }
  ctx.windowLight=windowLight(uniforms)
  const material = new ShaderMaterial({
    name: 'City sky', uniforms, vertexShader, fragmentShader,
    defines: summer ? { SUMMER_SKY: 1 } : {},
    side: BackSide, depthWrite: false, fog: false,
  })
  const mesh = new Mesh(new BoxGeometry(2, 2, 2), material)
  mesh.name = 'Sky · photographic atmosphere'
  mesh.frustumCulled = false
  mesh.renderOrder = 9999 // opaque geometry can reject hidden sky pixels
  root.add(mesh)

  const previous = scene.environment
  const rotation = scene.environmentRotation.clone()
  const abort = new AbortController()
  let target: WebGLCubeRenderTarget | undefined
  let bitmap: ImageBitmap | undefined
  const layers:ImageBitmap[]=[]
  let captureYaw = 0

  function capture() {
    const renderer = ctx.renderer
    if (!renderer.extensions.has('EXT_color_buffer_float') &&
        !renderer.extensions.has('EXT_color_buffer_half_float')) return
    const generator = new PMREMGenerator(renderer)
    const environment = new Scene()
    environment.add(mesh.clone())
    const drift = uniforms.drift.value.clone()
    uniforms.probe.value = true
    uniforms.loaded.value = bitmap ? 1 : 0
    uniforms.drift.value.set(0, 0)
    try {
      target = generator.fromScene(environment, 0, 0.1, 10, { size: 256 })
      captureYaw = uniforms.azimuth.value.angle()
      scene.environmentRotation.set(0, 0, 0)
      scene.environment = target.texture
    } finally {
      uniforms.probe.value = false
      uniforms.loaded.value = 0
      uniforms.drift.value.copy(drift)
      environment.clear()
      generator.dispose()
    }
  }

  async function load() {
    try {
      const base = import.meta.env ? import.meta.env.BASE_URL : '/'
      const url = `${base}sky/${summer ? 'summer' : 'clouds'}-${low ? 2048 : 4096}.webp`
      const response = await fetch(url, { signal: abort.signal })
      if (!response.ok) throw new Error(`Sky request failed (${response.status})`)
      const image = await createImageBitmap(await response.blob(), {
        imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none',
      })
      if (abort.signal.aborted) { image.close(); return }
      bitmap = image
      texture.image = image
      texture.needsUpdate = true
    } catch (error) {
      if (abort.signal.aborted) return
      console.warn('Using clear atmosphere', error)
    }
    try {
      capture()
    } catch (error) {
      console.warn('Sky reflections unavailable', error)
    }
  }
  async function layer(slug:string,dest:Texture,index:number) {
    try {
      const root=import.meta.env?.BASE_URL??'/'
      const url=root+'sky/'+slug+'-'+(low?1024:2048)+'.webp'
      const response=await fetch(url,{ signal:abort.signal })
      if (!response.ok)throw Error('Unavailable '+slug)
      const image=await createImageBitmap(await response.blob(),{
        imageOrientation:'flipY',colorSpaceConversion:'none',premultiplyAlpha:'none'
      })
      if(abort.signal.aborted){image.close();return}
      layers[index]=image
      dest.image=image
      dest.needsUpdate=true
    } catch {
      if(!abort.signal.aborted) console.warn('Using daylight clouds for '+slug)
    }
  }
  if (typeof createImageBitmap !== 'undefined') {
    void load()
    void layer('gold',golden,0)
    void layer('rain',rain,1)
  }

  return {
    restoreGraphics() {
      if(abort.signal.aborted||!target)return
      if(scene.environment===target.texture)scene.environment=previous
      target.dispose()
      target=undefined
      const exposure=uniforms.loaded.value
      try{capture()}
      finally{uniforms.loaded.value=exposure}
    },
    update(frame: Frame, sun: Vector3, daylight: number, dusk: number, state:Weather) {
      uniforms.weather.value.set(state.storm,state.flash,state.dust)
      const ready=uniforms.status.value
      const fade=frame.reducedMotion?1:frame.realDt*3.2
      if(layers[0])ready.x=Math.min(1,ready.x+fade)
      if(layers[1])ready.y=Math.min(1,ready.y+fade)
      uniforms.sun.value.copy(sun)
      const horizontal = Math.hypot(sun.x, sun.z)
      if (horizontal > 1e-5) uniforms.azimuth.value.set(sun.x / horizontal, sun.z / horizontal)
      else uniforms.azimuth.value.set(1, 0)
      // Match the source photographs' reference elevation to frame.sun.
      const tangent = horizontal / Math.max(.05, sun.y)
      uniforms.elevationScale.value = summer ? Math.max(.36, .44 * tangent)
        : Math.min(2.6, Math.max(.36, .60595 * tangent))
      uniforms.daylight.value = daylight
      uniforms.dusk.value = dusk
      if (bitmap) {
        uniforms.loaded.value = Math.min(1, uniforms.loaded.value + (frame.reducedMotion ? 1 : frame.realDt * 3))
      }
      uniforms.drift.value.copy(frame.wind).multiplyScalar(frame.reducedMotion ? 0 : .0045 * Math.sin(frame.time * .032))
      if (target && scene.environment === target.texture) {
        scene.environmentRotation.y = captureYaw - uniforms.azimuth.value.angle()
      }
    },
    dispose() {
      ctx.windowLight=undefined
      abort.abort()
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
      texture.dispose();golden.dispose();rain.dispose()
      for(const bitmap of layers)bitmap?.close()
      bitmap?.close()
      if (target && scene.environment === target.texture) {
        scene.environment = previous
        scene.environmentRotation.copy(rotation)
      }
      target?.dispose()
    },
  }
}
