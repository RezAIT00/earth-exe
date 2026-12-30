// A single analytic sphere avoids a faceted silhouette, interpenetrating
// cloud shells, and coordinate drift when approaching a point on the ground.
export const vertexShader = /* glsl */ `
uniform vec3 uSpan;
varying vec3 vRay;
void main() {
  vRay = vec3(position.xy * uSpan.xy, -1.) * mat3(viewMatrix);
  gl_Position = vec4(position.xy, 0., 1.);
}
`

export const fragmentShader = /* glsl */ `
uniform vec3 uSun, uTarget;
uniform vec4 uRegion;
uniform float uTime, uDive, uReady, uPatch;
uniform sampler2D uSurface, uFields, uClouds, uDetail;
varying vec3 vRay;

const float TAU = 6.28318530718;
const float CLOUD_H2 = .00378; // (1 + 12 km / 6371 km)^2 - 1

vec2 coords(vec3 p) {
  return vec2(atan(p.x, p.z) / TAU, asin(clamp(p.y, -1., 1.)) * (2. / TAU)) + .5;
}

// Correct the discontinuity at the date line before hardware LOD selection.
vec2 continuous(vec2 d) {
  return vec2(d.x - floor(d.x + .5), d.y);
}

vec3 hash3(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

vec3 space(vec3 ray, float height, float day) {
  vec3 starCell = ray * 366.;
  vec3 seed = hash3(floor(starCell));
  vec3 delta = fract(starCell) - .5 - .52 * (seed - .5);
  float d2 = dot(delta, delta);
  float light = smoothstep(.92, 1., seed.z) * (.045 + .23 * seed.x);
  vec3 starColor = mix(vec3(.55, .73, 1.), vec3(1., .83, .64), seed.y);
  vec3 stars = starColor * light * (exp2(-85. * d2) + .075 * exp2(-21. * d2));
  vec3 sky = vec3(.0032, .0046, .0084) + stars * smoothstep(.012, .085, height);
  // Faint contrast falloff in the optics on the illuminated side.
  return sky + vec3(.015, .034, .075) * exp(-11. * height) * day;
}

float weather(vec2 uv, vec2 dx, vec2 dy) {
  uv.x += .05556 - uTime * .000042;
  float base = textureGrad(uClouds, uv, dx, dy).r;
#ifndef LOW_TIER
  // Fine filaments in the satellite layer drift slightly faster than
  // the underlying weather. The repeated sample only modulates density.
  vec2 small = uv * 7. + vec2(-uTime * .00007, .134);
  small.y = abs(fract(small.y * .5) * 2. - 1.);
  float detail = textureGrad(uClouds, small, dx * 7., dy * 7.).r;
  base += (detail - .21) * min(base, 1. - base) * .72;
  if (uDive > .23) {
    vec2 wisps = uv * 57. + vec2(uTime * .00021, .73);
    wisps.y = abs(fract(wisps.y * .5) * 2. - 1.);
    float fine = textureGrad(uClouds, wisps, dx * 57., dy * 57.).r;
    base += (fine - .19) * smoothstep(.23, .83, uDive) * min(base, 1. - base) * .84;
  }
#endif
  // The original composite leaves a spoke at the pole where all its
  // meridians converge. Fade the final rows into diffuse polar overcast.
  base = mix(base, .49, smoothstep(.472, .499, abs(uv.y - .5)));
  return smoothstep(.075, 1.10, base);
}

vec3 earth(vec3 ray, vec3 foot, float disc, float phaseR, float phaseM) {
  float mu = sqrt(max(0., disc));
  vec3 n = normalize(foot - mu * ray);
  float solar = dot(n, uSun);
  vec2 uv = coords(n), dx = continuous(dFdx(uv)), dy = continuous(dFdy(uv));
  vec3 mapRGB = textureGrad(uSurface, uv, dx, dy).rgb;
  vec3 fields = textureGrad(uFields, uv, dx, dy).rgb;
  float night = fields.b;
#ifndef LOW_TIER
  float glow = textureGrad(uFields, uv, dx * 3.8, dy * 3.8).b;
#else
  float glow = night * .5;
#endif
  vec2 local = (uv - uRegion.xy) * uRegion.zw;
  float patchWeight = uPatch * (1. - smoothstep(.34, .495, max(abs(local.x), abs(local.y))));
  if (patchWeight > .001) {
    vec3 patchColor = textureGrad(uDetail, local + .5, dx * uRegion.zw, dy * uRegion.zw).rgb;
    mapRGB = mix(mapRGB, patchColor, patchWeight);
  }

  // The unshaded Blue Marble has very dark blue offshore samples. Use
  // the same high-resolution coastline as the albedo for the specular mask.
  float water = smoothstep(.0006, .0039, mapRGB.b - mapRGB.r)
              * (1. - smoothstep(.008, .052, mapRGB.r));
  float deep = 1. - smoothstep(.002, .011, max(mapRGB.r, mapRGB.g));
  water = mix(1., max(water, deep), uReady);
  vec2 slope = (fields.rg * 255. - 128.) / 128. * (1. - water) * step(.001, fields.r + fields.g);
  vec3 east = normalize(vec3(n.z, 0., -n.x) + vec3(1e-7, 0., 0.));
  vec3 terrain = normalize(n + east * slope.x + cross(n, east) * slope.y);

  // Intersect the same cloud deck from both the eye and the surface.
  // The solar intersection separates mountain and cloud shadows near dusk.
  vec3 cloudN = normalize(foot - ray * sqrt(max(0., CLOUD_H2 + disc)));
  vec2 cuv = coords(cloudN);
  float cloud = weather(cuv, continuous(dFdx(cuv)), continuous(dFdy(cuv))) * uReady;
  float lightCos = max(.04, solar);
  float offset = sqrt(lightCos * lightCos + CLOUD_H2) - lightCos;
  vec2 shadowUV = coords(normalize(n + uSun * offset));
  float shadow = weather(shadowUV, continuous(dFdx(shadowUV)), continuous(dFdy(shadowUV))) * uReady;
  float clearView = 1. - .93 * smoothstep(.25, .95, uDive)
                  * (1. - smoothstep(.012, .063, length(n - uTarget)));
  cloud *= clearView;
  shadow *= clearView;

  float day = smoothstep(-.115, .135, solar);
  float twilight = smoothstep(-.18, .15, solar);
  float direct = max(0., dot(terrain, uSun));
  vec3 warmth = mix(vec3(1., .43, .20), vec3(1., .965, .908), smoothstep(.0, .43, solar));
  vec3 irradiance = 3.45 * warmth * pow(direct, .82) * day * (1. - .70 * shadow);
  vec3 diffuse = vec3(.026, .05, .094) + vec3(.26, .36, .52) * twilight;
  vec3 ocean = vec3(.0014, .009, .036) + mapRGB * vec3(.35, .7, .85);
  ocean = mix(ocean, vec3(.0014, .011, .043), .93 * deep);
  vec3 albedo = mix(mapRGB * vec3(1.08, 1., .98), ocean, water);
  vec3 result = albedo * (diffuse + irradiance);

  // Broad wind-roughened reflection, a tight solar core, and grazing Fresnel.
  float spec = max(0., dot(n, normalize(uSun - ray)));
  float fresnel = .025 + .975 * pow(1. - min(1., mu), 5.);
  float glint = .23 * pow(spec, 52.) + .92 * pow(spec, 330.);
  result += water * day * (1. - .86 * shadow) * warmth * (glint + fresnel * .071);
#ifndef LOW_TIER
  // Subtle broad changes in the ocean's reflected sky under wind streaks.
  if (water > .01 && uDive > .25) {
    vec2 wind = uv * vec2(24., 73.) + vec2(.19, .43);
    wind.y = abs(fract(wind.y * .5) * 2. - 1.);
    float rough = textureGrad(uClouds, wind, dx * vec2(24., 73.), dy * vec2(24., 73.)).r;
    result += vec3(.003, .009, .014) * water * day * rough * smoothstep(.25, 1., uDive);
  }
#endif

  float lightsOn = 1. - smoothstep(-.12, .105, solar);
  vec3 electric = mix(vec3(1., .36, .077), vec3(1., .8, .53), night * night);
  result += lightsOn * (electric * night * 1.36 + vec3(.48, .155, .032) * glow);
  result += vec3(.003, .0055, .011) * (1. - day);

  float cloudSun = dot(cloudN, uSun);
  float lit = smoothstep(-.092, .08, cloudSun);
  vec3 cloudColor = vec3(.016, .024, .044) + twilight * vec3(.17, .25, .38)
      + lit * warmth * (.34 + 2.65 * max(0., cloudSun));
  cloudColor += vec3(.35, .16, .048) * lightsOn * glow;
  result = mix(result, cloudColor, cloud * .87);

  // Finite air mass at tangency. Shorter wavelengths scatter more strongly
  // and attenuate the surface first. Direct light reddens along the terminator.
  float mass = inversesqrt(mu * mu + .0036) * (1. - .17 * uDive * mu);
  vec3 transmittance = exp(-vec3(.040, .082, .164) * max(0., mass - 1.));
  float skyLight = .018 + .982 * smoothstep(-.22, .52, solar);
  vec3 rayleigh = vec3(.009, .034, .089) * phaseR * skyLight * mass;
  vec3 mie = vec3(.065, .058, .043) * phaseM * skyLight * mass;
  float fringe = exp(-mu * 21.) * smoothstep(-.19, .22, solar);
  return result * transmittance + rayleigh + mie + fringe * vec3(.35, .60, .92);
}

void main() {
  vec3 ray = normalize(vRay);
  vec3 foot = cameraPosition - dot(cameraPosition, ray) * ray;
  float disc = 1. - dot(foot, foot);
  float edge = max(.000001, fwidth(disc) * .55);
  float height = max(0., -.5 * disc) * (1. + 1.17 * uDive * uDive);
  float sunCos = dot(ray, uSun);
  float phaseR = .75 * (1. + sunCos * sunCos);
  // Henyey-Greenstein with g=.76, integrated over the visible solar disc.
  float phaseM = .4224 * pow(1.5776 - 1.52 * sunCos, -1.5);
  float day = smoothstep(-.24, .55, dot(foot, uSun));
  vec3 color = vec3(0.);
  if (disc < edge) {
    color = space(ray, height, day);
    float limb = .032 + day * .968;
    color += vec3(.079, .36, 1.1) * phaseR * limb * exp(-171. * height);
    color += vec3(.54, .76, 1.) * limb * exp(-490. * height);
    color += vec3(.034, .085, .24) * limb * exp(-48. * height);
  }
  if (disc > -edge) {
    vec3 globe = earth(ray, foot, disc, phaseR, phaseM);
    color = mix(color, globe, smoothstep(-edge, edge, disc));
  }
  gl_FragColor = vec4(color, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
