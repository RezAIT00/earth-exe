import * as THREE from 'three'
import { rng } from '../../core/math'

// One periodic 3D field for every storm. Bake the small eddies into the texture
// so each march step can afford a second lookup towards the sun.
export function cloudNoise(mobile: boolean) {
  const side = mobile ? 40 : 64, count = side ** 3
  const data = new Uint8Array(count)
  const random = rng(0x51c10)
  const grid = new Float32Array(28 ** 3)
  const accum = new Float32Array(count)
  const a = new Int32Array(side), b = new Int32Array(side), t = new Float32Array(side)
  function octave(n: number, weight: number) {
    for (let i = 0; i < n ** 3; i++) grid[i] = random()
    for (let i = 0; i < side; i++) {
      a[i] = i * n / side
      b[i] = (a[i] + 1) % n
      const f = i * n / side - a[i]
      t[i] = f * f * (3 - 2 * f)
    }
    let k = 0
    for (let z = 0; z < side; z++) for (let y = 0; y < side; y++) {
      const j = n * (a[y] + n * a[z]), l = n * (b[y] + n * a[z])
      const m = n * (a[y] + n * b[z]), r = n * (b[y] + n * b[z])
      for (let x = 0; x < side; x++) {
        const u = a[x], v = b[x], f = t[x]
        const lo = grid[j+u] + f * (grid[j+v] - grid[j+u])
        const hi = grid[l+u] + f * (grid[l+v] - grid[l+u])
        const lo2 = grid[m+u] + f * (grid[m+v] - grid[m+u])
        const hi2 = grid[r+u] + f * (grid[r+v] - grid[r+u])
        accum[k++] += weight * ((1-t[z]) * (lo + t[y]*(hi-lo)) + t[z] * (lo2 + t[y]*(hi2-lo2)))
      }
    }
  }
  octave(6,.54)
  octave(13,.27)
  octave(28,.13)
  for (let i = 0; i < count; i++) data[i] = Math.round((accum[i]+.06*random()) * 255)
  const texture = new THREE.Data3DTexture(data, side, side, side)
  texture.format = THREE.RedFormat
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

// Same moving centreline for water vapour, the updraft of street litter and
// the lowered wall cloud. Its displacement is exactly zero at street level.
export const axis = /* glsl */`
uniform float uTime, uSeed;
uniform vec2 uLean;
vec2 spine(float h) {
  // The visible rope responds to shear on two scales. Both offsets die
  // away at the attachments, even when a replay starts mid-event.
  float bend = 4.*h*(1.-h);
  float a = 3.15*h - .49*uTime + uSeed;
  float b = 10.8*h + .67*uTime + 3.76*uSeed;
  return h*uLean + bend*(.30*vec2(cos(a),sin(a)) + .083*vec2(sin(b),cos(b)));
}
float widthAt(float h) {
  float throat = .16 + .335*h + .97*h*h*h + .064*exp(-17.*h);
  return throat*(1.+.11*sin(uSeed*5.2+3.8*h-.43*uTime)+.064*sin(11.2*h+uSeed+.34*uTime));
}
`

const vertexShader = /* glsl */`
varying vec3 vEye, vRay;
#ifdef CLOUD_LAYER
  uniform vec4 uCell;
  uniform vec2 uStep;
#endif
void main(){
  vEye = cameraPosition-modelMatrix[3].xyz;
  vRay = mat3(modelMatrix)*position - vEye;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  #ifdef CLOUD_LAYER
    gl_Position.xy = gl_Position.xy*(uCell.zw*uStep)
      +gl_Position.w*((2.*uCell.xy+uCell.zw)*uStep-1.);
  #endif
}
`

const fragmentShader = /* glsl */`
${axis}
uniform highp sampler3D uNoise;
uniform vec3 uSize, uSun;
uniform vec4 uStrike;
uniform float uDay, uStorm, uDetail, uOpacity, uScale, uBase, uFlash, uSamples, uSkirt;
uniform mat4 projectionMatrix;
varying vec3 vEye, vRay;
#include <fog_pars_fragment>
#ifdef CLOUD_LAYER
  uniform vec4 uCell;
  layout(location=1) out vec4 cloudDepth;
#endif

mat2 unwind(float a){
  float c = cos(a), s = sin(a);
  return mat2(c,-s,s,c);
}
float field(vec3 p) {
  return textureLod(uNoise, p, 0.).r - 0.5;
}

// Length through a unit cylinder in the direction of the sun. This term
// shapes the large self-shadow even when fine detail is filtered out.
float lightPath(vec2 point, vec2 sun, float radius) {
  float l = dot(point,sun);
  float depth = sqrt(max(0.,radius*radius-dot(point,point)+l*l));
  return max(0., depth-l);
}

// Clip a view ray to a vertical cylinder. For the funnel, tighten the
// interval a second time to spend samples on its much thinner lower half.
vec2 horizontal(vec2 o, vec2 d, float radius) {
  float a = max(dot(d,d),1e-10);
  float b = dot(o,d), c = dot(o,o)-radius*radius;
  float disc = b*b-a*c;
  if(disc < 0.) return vec2(1.,-1.);
  return (-b + vec2(-1.,1.)*sqrt(disc))/a;
}
void main(){
  #ifdef CLOUD_LAYER
    vec2 pixel=gl_FragCoord.xy-uCell.xy;
    if(any(lessThan(pixel,vec2(0.)))||any(greaterThanEqual(pixel,uCell.zw)))discard;
  #endif
  vec3 rd = normalize(vRay);
  #ifdef CROWN
    // Save the crown's full-screen fill cost in a steep overhead view.
    if(rd.y<-.74) discard;
  #endif
  vec3 o = vEye/uSize, d = rd/uSize;
  vec2 caps = (vec2(-1.,1.)-o.y) / (abs(d.y)<1e-8?1e-8:d.y);
  vec2 bounds = horizontal(o.xz,d.xz,1.);
  float entry = max(max(0.,min(caps.x,caps.y)),bounds.x);
  float exitD = min(max(caps.x,caps.y),bounds.y);
  if(entry>=exitD) discard;
  #ifdef FUNNEL
    float top = 0.5 + 0.5 * (o.y + max(entry*d.y,exitD*d.y));
    float bias = min(.39,1.55*top);
    vec2 shift = 0.5*uLean*(1.+o.y);
    vec2 slope = 0.5*uLean*d.y;
    float bottom = 0.5 + 0.5*(o.y+min(entry*d.y,exitD*d.y));
    float boot = .27 + uSkirt*(1.-smoothstep(0.,.21,bottom));
    vec2 inner = horizontal(vEye.xz/uScale-shift,rd.xz/uScale-slope,
      bias + 1.52 * max(boot,widthAt(top)));
    entry = max(entry,inner.x);
    exitD = min(exitD,inner.y);
    if(entry>=exitD) discard;
  #endif

  float ds = (exitD-entry)/uSamples;
  // Fixed interleaved noise hides slicing and is completely still on pause.
  float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
  float dist = entry + ds*(0.415+0.17*jitter);
  vec3 light = normalize(uSun + vec3(0.,0.001,0.));
  vec2 solar = light.xz/max(.01,length(light.xz));
  float scatter = 1. + 0.38*pow(max(dot(rd,light),0.),6.);
  float twilight = smoothstep(.095,.526,uDay)*(1.-smoothstep(.586,.94,uDay));
  vec3 ambient = mix(vec3(.012,.021,.041),vec3(.092,.115,.142),uDay);
  ambient *= mix(vec3(1.),vec3(.66,.721,.744),uStorm);
  vec3 sunlight = mix(vec3(.045,.084,.148),vec3(.72,.662,.552),smoothstep(.04,.81,uDay));
  sunlight = mix(sunlight,vec3(.76,.35,.161),.71*twilight);
  sunlight = mix(sunlight,vec3(.18,.217,.241)*(.21+.79*uDay),uStorm)*scatter;
  float fine = uDetail*smoothstep(9.,17.,uSamples);
  float stormMass = .54+.46*uStorm;
  vec3 total = vec3(0.);
  float alpha = 0., depth = 0., depthWeight = 0.;
  for(int i=0; i<MAX_STEPS; ++i) {
    if(float(i)>=uSamples || alpha>.988) break;
    vec3 p = o + d*dist;
    float h = p.y*.5+.5;
    vec2 q = p.xz;
    float r, density, extinction, n, detail;
    vec3 uvw, color;
    #ifdef FUNNEL
      q = q*uSize.x/uScale-spine(h);
      float w = widthAt(h)+uSkirt*(1.-smoothstep(0.,.21,h));
      vec2 unit = q/w;
      r = length(unit);
      if(r>1.52 || h<uBase-.11) { dist+=ds; continue; }

      // The condensation threshold carries the silhouette. Turbulence
      // pulls filaments out of this mass instead of stacking separate puffs.
      float shear = 5.31*h + .47*sin(5.6*h-.74*uTime+uSeed);
      vec2 flow = unwind(1.09*uTime+shear)*unit;
      uvw = vec3(.226*flow,.94*h-.038*uTime) + uSeed;
      n = field(uvw);
      vec3 ribs = vec3(.74*flow,1.84*h-.081*uTime) + n*vec3(.32,-.23,.48) + uSeed*1.79;
      detail = field(ribs);
      float fray = 0.;
      if(fine>0. && r>.55)
        fray = fine*field(ribs*3.17+vec3(detail*.27,-.023*uTime,n*.21));
      float rim = 1.-r + .74*n + .385*detail + .19*fray;
      float solid = smoothstep(-.061,.127,rim);
      float tendril = smoothstep(-.50,.075,rim+.78*detail+.48*fray)
                    * smoothstep(-.11,.22,detail+.62*fray-.18*n);
      float saturation = smoothstep(uBase-.09,uBase+.055,h+.07*n);
      density = (solid*(.76+.95*n) + tendril*(.139+.26*detail))*saturation;
      density *= (1.-smoothstep(.716,.983,h))*(1.-smoothstep(1.32,1.52,r));
      extinction = 5.8/(uScale*w);

      // Skylight scatters toward the observer at the thin edges. Sunlight
      // decays through the whole column with a secondary shadow on the ribs.
      float path = lightPath(unit,solar,max(.67,1.+.64*n+.22*detail));
      float transmitted = exp2(-3.83*path);
      float flank = clamp(.47+.55*dot(unit,solar),.08,1.);
      float grain = max(.24,.86+.85*n+.89*detail+.64*fray);
      float hood = 1.-.49*smoothstep(.35,.93,h);
      float edgeLight = smoothstep(.56,1.26,r);
      vec3 diffuse = ambient*(.32+.35*flank+.35*edgeLight);
      vec3 direct = sunlight*(.044+.89*transmitted)*(.14+.64*flank);
      color = (diffuse+direct)*grain*hood;
      color *= mix(vec3(.86,.665,.49),vec3(.95,.995,1.),smoothstep(.04,.48,h+.24*n));
    #elif defined(DUST)
      r = length(q);
      if(r>.998 || h>1.-.54*r) { dist+=ds; continue; }
      // A shallow radial outflow under a much narrower, rising debris skirt.
      // The lofted material gets pulled into the same bent core as the vapour.
      vec2 inflow = q-spine(.27*h)*h*.48;
      vec2 sweep = unwind(.94*uTime+1.91*h-1.43*r)*inflow;
      uvw = vec3(sweep*.61,h*.48-.065*uTime)+uSeed;
      n = field(uvw);
      detail = field(uvw*3.49+vec3(.29*n,.42*n,.052*uTime)+p*.16);
      float shreds = 0.;
      if(fine>0.) shreds = fine*field(vec3(sweep*4.7,h*2.25-.37*uTime)+n*.65+uSeed);
      float curl = 1.13*n+.81*detail+.49*shreds;
      float wall = length(inflow)-.152-.32*exp(-6.4*h);
      float sheet = (.137 + .211*r) - abs(wall) - .145*h + curl;
      float saltation = (1.-smoothstep(.0,.19,h))*(1.-smoothstep(.36,.88,r));
      density = smoothstep(-.113,.319,sheet)*(.92+curl)*(.94-.73*h) + .458*saltation;
      // Broken veils leave windows onto the damage. Suppress the near
      // optical path when the camera is inside the ground circulation.
      density *= .16+.84*smoothstep(.05,.81,dist/uScale);
      density *= (1.-smoothstep(.69,1.,h+.54*r)) * (1.-smoothstep(.69,1.,r));
      extinction = 3.87/uScale;
      float path = lightPath(inflow,solar,.60-.33*h+.37*n);
      float flank = .50+.50*dot(inflow,solar)/(r+.055);
      float direct = (.25+.66*flank)*exp2(-3.6*path);
      vec3 dust = mix(vec3(.849,.646,.486),vec3(1.09,.917,.789),smoothstep(.06,.6,h+n));
      color = dust * (ambient*(.53+.75*h+.23*flank)+sunlight*(.075+.68*direct));
      color *= max(.29,.84+1.34*n+.92*detail+.65*shreds);
      color += (1.-uDay)*vec3(.029,.019,.011)*(1.-h)*(1.+n);
    #else
      // Wall cloud with a sloping, wind-sheared underbelly and long curtains
      // of virga that dissolve before they reach the roofs.
      r = length(q);
      if(r>.996 || h<.013) { dist+=ds; continue; }
      vec2 turn = unwind(.146*uTime+.75*r)*q;
      float slope = .087*dot(q,uLean);
      float base = .486+.208*r+slope;
      float edgeFade = 1.-smoothstep(.42,1.,r);
      float rain = 0.;
      if(h<base+.07 && r>.12) {
        vec2 sheet = q + (base-h)*(.21*uLean+vec2(.099,-.057));
        vec3 rainUv = vec3(sheet*.96,h*.11+.019*uTime) + uSeed;
        float curtain = field(rainUv);
        float strands = field(rainUv*vec3(6.91,6.91,1.08)+.25*curtain);
        float side = smoothstep(-.28,.27,dot(sheet,uLean)+curtain*.36);
        rain = smoothstep(-.13,.24,curtain+.63*strands)*smoothstep(.12,.42,r)*(.23+.77*side);
        rain *= smoothstep(.025,.44,h+curtain*.34)*(1.-smoothstep(base,base+.07,h))*stormMass;
      }
      density = .151*rain;
      color = ambient*.87+sunlight*.062;
      if(h>base-.204) {
        uvw = vec3(turn*.67,h*.535-.023*uTime)+uSeed;
        n = field(uvw);
        detail = field(uvw*3.86+vec3(n*.58,n*.24,.021*uTime)+p*.51);
        float shelf = h-base+.36*n+.143*detail;
        float scud = smoothstep(-.139,.064,shelf);
        float mass = (smoothstep(-.025,.086,shelf)+.27*scud)*smoothstep(base-.204,base-.114,h);
        density += mass*(.83+n+.47*detail);
        float depthInCloud = max(.0,shelf+.12-.095*dot(q,solar));
        float edge = exp2(-10.*depthInCloud);
        float sidelight = .57+.43*dot(q,solar)/(r+.034);
        vec3 bank = (ambient*(.31+.38*edge+.36*r) + sunlight*edge*(.049+.31*sidelight))
                  * max(.23,.83+1.06*n+.81*detail);
        // The discharge scatters from within the bank, brightest at the
        // channel opening and ragged at the edges of the illuminated region.
        float opening = max(0.,r-.36*n-.17*detail);
        bank += uFlash*vec3(.49,.713,1.12)*exp(-6.88*opening*opening)*(.91+1.33*n+detail);
        color = mix(color,bank,smoothstep(.0,.17,mass));
      }
      density *= edgeFade*(1.-smoothstep(.731,.991,h));
      extinction = 13.4/uSize.x;
    #endif
    if(density>.001) {
      float contribution = (1.-alpha)*(1.-exp(-ds*extinction*density));
      total += contribution * color;
      // Approximate the depth of the visible, near-facing condensate rather
      // than that of the proxy box, so towers can stand in the foreground.
      float dw = contribution * (1.-alpha);
      depth += dist*dw;
      depthWeight += dw;
      alpha += contribution;
    }
    dist += ds;
  }
  if(alpha<.003) discard;
  float travel = depth/depthWeight;
  float viewDepth = -(mat3(viewMatrix)*rd).z*travel;
  #ifndef CLOUD_LAYER
    gl_FragDepth = .5 * (1. - projectionMatrix[2].z + projectionMatrix[3].z / max(.01,viewDepth));
  #endif
  float fade = uOpacity * smoothstep(1.,32.,travel);
  #ifdef CROWN
    // Feather the finite edge into the existing storm photograph. Protect
    // the view down through the cloud base in close orbit.
    vec3 intercept = o + d*travel;
    fade *= (1.-smoothstep(.34,.99,length(intercept.xz)))
          * (1.-smoothstep(.07,.74,-rd.y)) * smoothstep(15.,160.,travel);
  #elif defined(FUNNEL)
    fade *= 1.-.75*smoothstep(.50,.94,-rd.y);
    fade *= .46+.54*smoothstep(.03,.66,travel/uScale);
  #elif defined(DUST)
    // Wind-blown material is a translucent foreground layer within the
    // vortex, only reaching full opacity across the entire debris field.
    float eyeRadius=length(o.xz);
    float exposure=smoothstep(.4,1.81,eyeRadius+.27*abs(o.y+1.));
    fade *= mix(.46,1.,exposure) * (.76+.24*smoothstep(.1,.8,travel/uScale));
  #endif
  vec3 rgb = total / alpha;
  if(uStrike.w>.001) {
    vec3 offset = cameraPosition + rd*travel - uStrike.xyz;
    offset.y -= clamp(offset.y,0.,645.);
    rgb += uStrike.w*vec3(.15,.27,.59)/(1.+.000089*dot(offset,offset));
  }
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fog = 1.-exp(-fogDensity*fogDensity*viewDepth*viewDepth);
    #else
      float fog = smoothstep(fogNear, fogFar, viewDepth);
    #endif
  #endif
  gl_FragColor = vec4(rgb,alpha*fade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_FOG
    float shadow = .38*uStorm*(1.-smoothstep(560.,3400.,viewDepth));
    #ifdef FUNNEL
      // From across the harbour the upper rope sits against a shadowed
      // shelf. Horizon-coloured haze here would cut it out of the cloud.
      float altitude = .5+.5*(o.y+d.y*travel);
      fog *= 1.-.70*uStorm*smoothstep(.38,.91,altitude)*smoothstep(1020.,1930.,viewDepth);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor*(1.-shadow),fog);
  #endif
  #ifdef CLOUD_LAYER
    gl_FragColor.rgb *= gl_FragColor.a;
    cloudDepth = vec4(viewDepth*gl_FragColor.a,0.,0.,0.);
  #endif
}
`

export function volume(kind: 'FUNNEL'|'CROWN'|'DUST', box: THREE.BoxGeometry,
                       noise: THREE.Data3DTexture, mobile: boolean, strike: THREE.Vector4) {
  const max = mobile ? 14 : 28
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, defines: { [kind]: 1, MAX_STEPS: max },
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uNoise: { value: noise }, uSize: { value: new THREE.Vector3() },
      uDay: { value: 1 }, uSun: { value: new THREE.Vector3() },
      uStorm: { value: 0 }, uDetail: { value: 0 }, uStrike: { value: strike },
      uLean: { value: new THREE.Vector2() }, uSeed: { value: 0 }, uTime: { value: 0 },
      uOpacity: { value: 0 }, uScale: { value: 1 }, uBase: { value: 0 },
      uFlash: { value: 0 }, uSamples: { value: max }, uSkirt: { value: 0 }
    },
    transparent: true, fog: true, side: THREE.BackSide, depthWrite: false
  })
  const mesh = new THREE.Mesh(box, material)
  mesh.name = kind
  return mesh
}
