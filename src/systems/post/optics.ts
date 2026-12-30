import {aperture} from './focus'
import { depthGLSL } from './contact'
import { compositeVolume } from './volume'
import { sampleSpace } from './resolve'

export const triangleVertex = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Threshold each source texel *before* averaging. This preserves small lamps
// regardless of their position in a 2x2 block. Limit outliers by a scalar to
// keep the colour of fire and electric arcs.
export const brightFragment = /* glsl */`
  uniform sampler2D uCity;
  uniform float uThreshold;

  vec3 extractLight(ivec2 p) {
    vec3 c = texelFetch(uCity, min(p, textureSize(uCity, 0) - 1), 0).rgb;
    float peak = mix(luminance(c), max(max(c.r, c.g), c.b), 0.62);
    float x = peak - uThreshold;
    float knee = clamp(x + 0.35, 0.0, 0.7);
    float energy = min(7.0, max(x, knee * knee / 1.4));
    return c * (energy / max(peak, 0.001));
  }

  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy) * 2;
    vec3 sum = extractLight(p) + extractLight(p + ivec2(1, 0))
             + extractLight(p + ivec2(0, 1)) + extractLight(p + 1);
    gl_FragColor = vec4(sum * 0.25, 1.0);
  }
`

// Two reductions give both a narrow penumbra and a wider, weaker glow.
// Each of these bilinear fetches covers four pixels of the preceding level.
export const spreadFragment = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D uSource;
  void main() {
    vec2 d = 2.0 / vec2(textureSize(uSource, 0));
    vec3 c = texture(uSource, vUv).rgb * 4.0;
    c += 2.0 * (texture(uSource, vUv + vec2(d.x, 0.0)).rgb
              + texture(uSource, vUv - vec2(d.x, 0.0)).rgb
              + texture(uSource, vUv + vec2(0.0, d.y)).rgb
              + texture(uSource, vUv - vec2(0.0, d.y)).rgb);
    c += texture(uSource, vUv + d).rgb + texture(uSource, vUv - d).rgb
       + texture(uSource, vUv + vec2(-d.x, d.y)).rgb
       + texture(uSource, vUv + vec2(d.x, -d.y)).rgb;
    gl_FragColor = vec4(c * 0.0625, 1.0);
  }
`

// Evaluate sun visibility three times per frame, on the fullscreen triangle's
// vertices. The sky draws its own disc. Only add a soft veil when it is visible.
export const finishVertex = /* glsl */`
  uniform sampler2D uCity;
  uniform highp sampler2D uDepth;
  uniform vec3 uSun;
  uniform vec2 uDisc;
  varying float vSun;
  varying vec2 vUv;

  float solarSample(vec2 uv) {
    float radiance = dot(textureLod(uCity, uv, 0.0).rgb, vec3(0.2126, 0.7152, 0.0722));
    return step(0.9999999, textureLod(uDepth, uv, 0.0).r) * smoothstep(3.0, 12.0, radiance);
  }

  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
    vSun = 0.0;
    if (uSun.z > 0.0) {
      vec2 d = uDisc * 0.67;
      vSun = uSun.z * 0.2 * (solarSample(uSun.xy)
           + solarSample(uSun.xy + vec2(d.x, 0.0)) + solarSample(uSun.xy - vec2(d.x, 0.0))
           + solarSample(uSun.xy + vec2(0.0, d.y)) + solarSample(uSun.xy - vec2(0.0, d.y)));
    }
  }
`

export const finishFragment = /* glsl */`
  ${depthGLSL}
  uniform sampler2D uCity;
  // History alpha stores depth. Read foreground transmittance directly from
  // this frame's radiance target, including on the one-pass mobile path.
  uniform sampler2D uMedium;
  uniform vec2 uTexel;
  uniform vec3 uSun;
  ${compositeVolume}
  uniform vec4 uGrade; // daylight, twilight, storm cover, sunward scattering
  uniform vec4 uLens;     // xy = UV, z = radius in picture heights, w = response
  uniform vec4 uShock;
  uniform vec4 uIgnition;
  uniform float uExtent;
  uniform vec4 uStroke; // view-space attachment and instantaneous power
  uniform vec2 uEventZ;   // nearest depth affected by each event
  varying float vSun;
  varying vec2 vUv;

  #ifdef CITY_HIGH
    uniform sampler2D uInner;
    uniform sampler2D uOuter;

    // Restore the fine contrast lost to reconstruction. Bound the gain on
    // silhouettes and apply it only at display time, outside the feedback loop.
    vec3 detail(vec2 uv) {
      vec2 x = vec2(1.25 * uTexel.x, 0.0), y = vec2(0.0, 1.25 * uTexel.y);
      vec3 c = textureLod(uCity, uv, 0.0).rgb;
      vec3 ring = textureLod(uCity, uv - x, 0.0).rgb + textureLod(uCity, uv + x, 0.0).rgb
                + textureLod(uCity, uv - y, 0.0).rgb + textureLod(uCity, uv + y, 0.0).rgb;
      float signal = luminance(c), surrounding = 0.25 * luminance(ring);
      float contrast = (signal - surrounding) / (signal + surrounding + 0.06);
      return c * (1.0 + clamp(0.865 * contrast, -0.161, 0.184));
    }
  #endif

  ${aperture}
  // Bend background rays toward the mass. Leave the core and the foreground
  // intact. A hit instead produces a short travelling pressure gradient.
  vec2 refractCity(vec2 uv, vec2 aspect) {
    if (uLens.w + uShock.w <= 0.0) return uv;
    float z = distanceZ(textureLod(uDepth, uv, 0.0).r);
    vec2 shift = vec2(0.0);
    float front = 0.0;
    if (uLens.w > 0.0) {
      vec2 delta = uv - uLens.xy;
      float r = length(delta * aspect) / uLens.z;
      float bend = smoothstep(0.21, 0.42, r) * (1.0 - smoothstep(0.42, 1.0, r));
      float behind = smoothstep(0.88 * uEventZ.x, uEventZ.x, z);
      shift -= delta * (bend * behind * uLens.w);
      if (bend * behind > 0.0) front = uEventZ.x;
    }
    if (uShock.w > 0.0) {
      vec2 delta = uv - uShock.xy;
      float r = length(delta * aspect);
      float x = clamp((r - uShock.z) / max(0.012, 0.24 * uShock.z), -1.0, 1.0);
      float wave = 1.0 - x * x;
      float behind = smoothstep(0.86 * uEventZ.y, uEventZ.y, z);
      shift += delta * (x * wave * wave * uShock.w * behind / max(r, 0.01));
      if (wave * behind > 0.0) front = max(front, uEventZ.y);
    }
    // Keep the frame border fixed and avoid pulling a near silhouette into
    // distant scenery at the displaced sample.
    vec2 edge = min(uv, 1.0 - uv) * aspect;
    shift *= smoothstep(0.0, 0.07, min(edge.x, edge.y));
    if (dot(shift, shift) > 0.0) {
      float dst = distanceZ(textureLod(uDepth, uv + shift, 0.0).r);
      shift *= smoothstep(0.82 * front, front, dst);
    }
    return uv + shift;
  }

  #ifndef CITY_HIGH
    ${sampleSpace(0.52)}

    // A single-pass spatial filter on mobile. Cardinal neighbours catch
    // one-pixel bars and checkerboards missed by a diagonal-only pattern.
    vec3 localColor(vec2 uv) {
      return bounded(textureLod(uCity, uv, 0.0).rgb);
    }
    vec3 edgeResolve(vec2 uv) {
      vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
      vec3 raw = textureLod(uCity, uv, 0.0).rgb;
      vec3 c = bounded(raw);
      vec3 l = localColor(uv - dx), r = localColor(uv + dx);
      vec3 b = localColor(uv - dy), t = localColor(uv + dy);
      float lo = min(c.x, min(min(l.x, r.x), min(t.x, b.x)));
      float hi = max(c.x, max(max(l.x, r.x), max(t.x, b.x)));
      float span = hi - lo;
      if (span < max(0.016, hi * 0.10)) return raw;
      vec2 tangent = vec2(t.x - b.x, l.x - r.x);
      tangent *= (0.64 * uTexel) / (max(abs(tangent.x), abs(tangent.y)) + 0.012);
      vec3 fit = 0.5 * (localColor(uv - tangent) + localColor(uv + tangent));
      vec3 average = (l + r + b + t) * 0.25;
      float subpixel = smoothstep(0.25, 0.90, abs(c.x - average.x) / span);
      vec3 edge = mix(c, fit, 0.68);
      return radiance(mix(edge, average, 0.23 * subpixel));
    }
  #endif

  void main() {
    vec2 aspect = vec2(uTexel.y / uTexel.x, 1.0);
    vec2 uv = refractCity(vUv, aspect);
    #ifdef CITY_HIGH
      vec3 c = detail(uv);
    #else
      vec3 c = edgeResolve(uv);
    #endif
    float z = distanceZ(textureLod(uDepth, uv, 0.0).r);
    float through=clamp(textureLod(uMedium,uv,0.).a,0.,1.);
    if(uIris.y>.0002)c=mix(c,resolveLens(uv,c,z),through);
    #ifdef CITY_HIGH
      c += 0.068 * textureLod(uInner, uv, 0.0).rgb + 0.044 * textureLod(uOuter, uv, 0.0).rgb;
    #endif
    float day=uGrade.x, dusk=uGrade.y, storm=uGrade.z;
    if (uBeamWeight>.001) {
      vec3 warmth=mix(vec3(1.,.875,.60),vec3(1.,.52,.21),dusk);
      c+=warmth*sunBeams(uv,z)*through;
    }
    // Gentle aerial perspective in the clear space ahead of the far fog.
    // Leave the actual dome untouched so the solar disc retains its range.
    // Geometry already reaches the sky's fog colour near the horizon.
    // Fade the extra foreground scattering before terrain and ocean end.
    // Fire already receives fog at the particle distance. The skyline
    // behind it must not draw a second opaque band across a rising column.
    float air=(1.-exp2(-.000215*max(.0,z-29.)))*(1.-smoothstep(2200.,5550.,z));
    vec3 haze=mix(vec3(.387,.482,.611),vec3(.486,.322,.224),dusk);
    // Daytime side light resolves individual floors well beyond the nearest
    // block. Keep the denser layer against the sun and out at the skyline.
    float clearDay=smoothstep(.65,.98,day)*(1.-storm)*(1.-.17*uGrade.w);
    air*=1.-.982*clearDay*(1.-smoothstep(3030.,5840.,z));
    haze=mix(haze,vec3(.29,.405,.576),clearDay);
    c=mix(c,haze,air*day*(1.-.954*storm)*through);
    if(uGrade.w>.001) {
      vec2 d = (uv - uSun.xy) * aspect;
      float d2 = dot(d, d);
      vec3 color=mix(vec3(1.,.856,.68),vec3(1.,.527,.213),dusk);
      float depth=(1.-exp2(-z*.000549))*through;
      float ray=exp2(-4.3*d2);
      c+=color*ray*depth*uGrade.w*(.063+.34*dusk);
      // Geometry-occluded aerial light along the ray to the solar disc.
      #ifdef CITY_HIGH
      if(ray>.08 && uGrade.w>.22 && z<8800. && day>.16 && d2>.00015 && uSun.y<1.1) {
        vec2 delta=uSun.xy-uv;
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float transmitted=0.;
        for(int j=0;j<7;j++){
          vec2 tap=uv+delta*((float(j)+jitter)*.142857);
          float b=distanceZ(textureLod(uDepth,tap,0.).r);
          transmitted+=smoothstep(1850.,8600.,b);
        }
        float gate=(1.-smoothstep(2700.,8800.,z))*smoothstep(.08,.24,ray)*smoothstep(.22,.49,uGrade.w);
        c+=color*(.0041+.011*dusk)*transmitted*ray*uGrade.w*(.21*through+.79*depth)*gate;
      }
      #endif
      c += color * vSun * (.019 * exp2(-3.7*d2)+.119*exp2(-112.*d2)+.09*exp2(-690.*d2)+.039*exp2(-24.*d2));
    }
    if(uIgnition.w>.003){
      vec3 ray=normalize(vec3((uv-.5)*uPitch*vec2(textureSize(uDepth,0)),-1.));
      float distanceAlong=dot(uIgnition.xyz,ray);
      vec3 offset=(uIgnition.xyz-distanceAlong*ray)/uExtent;
      float radial=dot(offset,offset);
      float depth=(-z/ray.z-distanceAlong)/uExtent;
      float distanceFactor=smoothstep(-.24,.32,distanceAlong/uExtent);
      float core=smoothstep(-.43,.19,depth)*exp2(-4.1*radial);
      float halo=smoothstep(-1.55,.46,depth)*exp2(-.65*radial);
      float scattered=exp2(-.166*radial)*smoothstep(-2.57,.1,depth);
      vec3 light=vec3(7.,4.69,2.74)*core+vec3(2.45,1.25,.623)*halo+vec3(.475,.251,.128)*scattered;
      c+=light*distanceFactor*uIgnition.w*(.37+.63*through);
    }
    if(uStroke.w>.002){
      // Integrate two Gaussian scattering lobes along the visible ray.
      // Near walls truncate the integral continuously, without cutting a
      // triangular hole where a luminous billboard meets a corner.
      vec3 ray=normalize(vec3((uv-.5)*uPitch*vec2(textureSize(uDepth,0)),-1.));
      float s=dot(uStroke.xyz,ray);
      vec3 d=uStroke.xyz-s*ray;
      float r2=dot(d,d);
      float toSurface=-z/ray.z-s;
      float mist=smoothstep(-27.,27.,toSurface)-smoothstep(-27.,27.,-s);
      float core=smoothstep(-4.8,4.8,toSurface)-smoothstep(-4.8,4.8,-s);
      float falloff=mist*(.32*exp2(-.0085*r2)+.057*exp2(-.0015*r2))
                    +core*1.74*exp2(-.153*r2);
      c+=uStroke.w*falloff*vec3(.82,1.25,2.15)*(.24+.76*through);
    }
    if(uIris.x>.001){
      // The low, humid air separates the deep trunks. Keep the near foliage
      // clear and leave the lake, sun disc and sky to the atmospheric dome.
      float optical=1.-exp2(-min(76.,max(0.,z-2.67))*.014);
      float local=uIris.x*(1.-smoothstep(1050.,4700.,z))*through;
      vec3 pollen=mix(vec3(.145,.137,.112),vec3(.204,.135,.069),dusk);
      float glow=exp2(-3.35*dot((uv-uSun.xy)*aspect,(uv-uSun.xy)*aspect))*uGrade.w;
      c*=mix(vec3(1.),vec3(1.112,1.053,.922),local);
      c=mix(c,pollen*(1.+glow*.44),optical*local*(.33+.23*glow));
    }
    // Maintain cool fill and warm direct light without tinting the whites.
    float y=max(.0,luminance(c));
    vec3 shadow=mix(vec3(.935,1.017,1.093),vec3(.865,1.,1.08),storm);
    c*=mix(shadow,vec3(1.05,1.013,.971),smoothstep(.008,.41,y));
    c+=(1.-smoothstep(.01,.12,y))*vec3(.0022,.0037,.0054)*(.58+.42*day);
    c=mix(vec3(luminance(c)), c,1.079-.092*storm);
    c*=1.045+.06*(1.-day);
    // Separate sunlit cladding from shaded glass at district scale. Preserve
    // street exposure, distant haze, and the peaks of sparks and water glints.
    float daylightDetail=clearDay*smoothstep(110.,490.,z)*(1.-smoothstep(2050.,4580.,z))*through;
    c*=1.+daylightDetail*mix(-.075,.14,smoothstep(.029,.259,y))*(1.-smoothstep(.63,1.48,y));
    // Neutral optical falloff, then the renderer's single ACES and output
    // transforms. Static sub-code-value dither keeps sky gradients smooth.
    vec2 film = vUv - 0.5;
    float falloff = dot(film, film);
    c *= 1.0 - 0.24 * falloff * falloff;
    gl_FragColor = vec4(max(c, 0.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    gl_FragColor.rgb += (noise - 0.5) / 255.0;
  }
`
