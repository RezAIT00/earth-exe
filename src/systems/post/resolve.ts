import { depthGLSL, resolveContact } from './contact'

// Work in bounded luma and two signed chroma components. The luminance
// denominator keeps a single hot glint from dominating adjacent dark pixels.
// The temporal filter can use a gentler roll-off than the one-frame filter.
export const sampleSpace = (scale: number) => /* glsl */`
  vec3 bounded(vec3 c) {
    c = max(c, 0.0);
    float y = dot(c, vec3(0.25, 0.5, 0.25));
    return vec3(y, 0.5 * (c.r - c.b), c.g - y) / (${scale} + y);
  }
  vec3 radiance(vec3 v) {
    vec3 rgb = vec3(v.x + v.y - v.z, v.x + v.z, v.x - v.y - v.z);
    return max(rgb, 0.0) * (${scale} / max(0.001, 1.0 - v.x));
  }
`

export const temporalFragment = /* glsl */`
  ${depthGLSL}
  ${resolveContact}
  ${sampleSpace(1.3)}
  varying vec2 vUv;
  uniform sampler2D uCity;
  uniform sampler2D uHistory;
  uniform mat4 uPreviousClip;
  uniform vec4 uRay;
  uniform vec4 uHeight; // world-space height row of the inverse view matrix
  uniform vec4 uTemporal; // history weight, camera travel, simulating, light change
  uniform vec4 uKernel;
  uniform vec2 uTexel; // display pixel and history pitch
  uniform bool uReconstruct;
  uniform vec4 uJitter; // current xy and previous zw sample offsets, in pixels

  vec3 current(vec2 uv, float visibility) {
    return bounded(textureLod(uCity, uv, 0.0).rgb * visibility);
  }
  vec3 prior(vec2 uv) {
    return bounded(textureLod(uHistory, uv, 0.0).rgb);
  }

  // Five-tap separable cubic approximation. Combine the two positive lobes
  // in the sampler, omit the four tiny diagonal products and renormalize.
  // Bilinear history alone erases window mullions in a sustained slow pan.
  vec4 historyAt(vec2 uv) {
    vec2 pixel = uv * vec2(textureSize(uHistory, 0)) - 0.5;
    vec2 f = fract(pixel), inv = 1.0 - f;
    vec2 neg = -0.5 * f * inv;
    vec2 middle = 1.0 - neg;
    vec2 edge = (floor(pixel) + 0.5) * uTexel;
    vec2 center = edge + uTexel * (f * (0.5 + f * (2.0 - 1.5 * f))) / middle;
    vec4 h = textureLod(uHistory, center, 0.0);
    vec3 value = bounded(h.rgb);
    vec2 side = neg / middle;
    vec3 x = mix(prior(vec2(edge.x - uTexel.x, center.y)),
                 prior(vec2(edge.x + 2.0 * uTexel.x, center.y)), f.x);
    vec3 y = mix(prior(vec2(center.x, edge.y - uTexel.y)),
                 prior(vec2(center.x, edge.y + 2.0 * uTexel.y)), f.y);
    return vec4((value + side.x * x + side.y * y) / (1.0 + side.x + side.y), h.a);
  }

  void main() {
    // Project each display pixel onto the nearest geometry sample. Compute
    // the fractional phase in source pixels. The unjittered history stays
    // on the output grid even when the geometry budget is reduced.
    vec2 source = vUv, phase = uJitter.xy, pitch = uTexel;
    vec4 kernel = uKernel;
    if (uReconstruct) {
      vec2 dimensions = vec2(textureSize(uCity, 0));
      pitch = 1.0 / dimensions;
      vec2 grid = vUv * dimensions - uJitter.xy;
      vec2 centre = floor(grid) + 0.5;
      source = centre * pitch;
      phase = centre - grid;
      vec2 a = abs(phase);
      kernel = vec4(1.0 - a.x, a.x, 1.0 - a.x, a.x) * vec4(1.0 - a.y, 1.0 - a.y, a.y, a.y);
    }
    float depth = textureLod(uDepth, source, 0.0).r;
    float z = distanceZ(depth);
    vec2 dx = vec2(pitch.x, 0.0), dy = vec2(0.0, pitch.y);
    // Apply contact only to this frame. Reapplying it to accumulated radiance
    // would progressively darken every building foundation.
    // Vented smoke and flames multiply city alpha by transmittance. The
    // underlying wall/sky depth is unreliable inside moving combustion.
    vec4 layer = textureLod(uCity, source, 0.0);
    vec3 raw = layer.rgb;
    float through = clamp(layer.a,0.,1.);
    vec2 depthSlope = vec2(dFdx(z), dFdy(z)) / z;
    float receiver = 1.0 - smoothstep(0.65, 1.7, luminance(raw));
    float visibility = 1.0 - contact(source, z) * receiver * through;
    vec3 c = bounded(raw * visibility);
    vec3 l = current(source - dx, visibility), r = current(source + dx, visibility);
    vec3 b = current(source - dy, visibility), t = current(source + dy, visibility);
    // Include the fourth corner to keep the filter centred on diagonal phases.
    // Reconstruct after compression so a hot reflection has bounded influence.
    vec3 corner = current(source - sign(phase) * pitch, visibility);
    vec3 fresh = c * kernel.x + (phase.x > 0.0 ? l : r) * kernel.y
               + (phase.y > 0.0 ? b : t) * kernel.z + corner * kernel.w;
    float lo = min(min(c.x, corner.x), min(min(l.x, r.x), min(t.x, b.x)));
    float hi = max(max(c.x, corner.x), max(max(l.x, r.x), max(t.x, b.x)));

    // Reproject the *pixel centre*. Only the current geometry samples are
    // jittered. Sky directions ignore translations, including on the horizon.
    bool sky = depth >= 1.0;
    vec3 ray = vec3(vUv * uRay.xy + uRay.zw, -1.0);
    vec4 q = uPreviousClip * vec4(ray, sky ? 0.0 : 1.0 / z);
    vec2 uv = 0.5 + 0.5 * q.xy / max(q.w, 1e-5);
    bool inside = all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)));
    vec3 clipped = fresh;
    float weight = 0.0;
    if (uTemporal.x > 0.0 && q.w > 0.0 && inside) {
      float motion = length((uv - vUv) / uTexel);
      vec4 history;
      if (motion < 0.015) {
        vec4 s = textureLod(uHistory, vUv, 0.0);
        history = vec4(bounded(s.rgb), s.a);
      } else {
        history = historyAt(uv);
      }
      float expected = sky ? z : q.w * z;
      // The stored depth came from the last jittered sample. Subtract the
      // depth change predicted by the local plane before testing for motion.
      vec2 lastPhase = uJitter.zw;
      if (uReconstruct) lastPhase = 0.5 - fract(uv / pitch - uJitter.zw);
      float slope = dot(clamp(depthSlope, -0.012, 0.012), lastPhase - phase);
      float disparity = (history.a - expected) / max(0.01, expected);
      float error = min(abs(disparity), abs(disparity - slope));
      float depthChange = smoothstep(0.00085, 0.004, error);
      // A footprint can straddle two planes. Use the nearer depth in either
      // frame, so newly exposed sky behind leaves and pavement behind cars
      // get the same rejection as the advancing side of the silhouette.
      float front = min(z, history.a);
      float parallax = uTemporal.y / max(0.001, front * uPitch.y);
      float height = dot(uHeight.xyz, ray) * front + uHeight.w;
      float traffic = uTemporal.z * smoothstep(0.06, 0.21, height)
                    * (1.0 - smoothstep(2.2, 3.8, height))
                    * (1.0 - smoothstep(24.0, 78.0, front));
      float reject = max(traffic, 0.70 * smoothstep(0.15, 2.0, parallax));
      weight = uTemporal.x * (1.0 - depthChange * mix(0.018, 0.99, reject));
      weight *= 1.0 - 0.44 * smoothstep(12.0, 64.0, motion);

      // Restrict each channel to the local distribution. This removes trails
      // from moving geometry and alpha effects without a motion-vector pass.
      vec3 mean = (c + l + r + b + t + corner) / 6.0;
      vec3 moment = (c*c + l*l + r*r + b*b + t*t + corner*corner) / 6.0;
      vec3 sigma = sqrt(max(moment - mean * mean, 0.0));
      vec3 extent = 1.82 * sigma + vec3(0.005, 0.002, 0.002);
      clipped = clamp(history.rgb, min(fresh, mean - extent), max(fresh, mean + extent));
      // A negative cubic lobe beside a lamp can otherwise send compressed
      // luminance above one, turning that sample into a false bloom source.
      clipped.x = clamp(clipped.x, lo, hi);
      vec3 delta = abs(history.rgb - clipped);
      float changed = max(delta.x, max(delta.y, delta.z));
      float reactive = smoothstep(0.009, 0.09, changed);
      float localMotion = abs(fresh.x - clipped.x);
      weight *= (1.0 - reactive * 0.95) * (1.0 - uTemporal.w * 0.88);
      // A grille can flip from bright to dark at a fixed world point. Only
      // penalize changes large relative to the current neighbourhood.
      float unstable = smoothstep(0.010 + 0.50 * sigma.x, 0.043 + 1.32 * sigma.x, localMotion);
      weight *= 1.0 - traffic * unstable;
      // Preserve rolling fine hot folds. They do not travel at the opaque
      // surface's reprojected velocity, even with the camera at rest.
      // Samples landing close to the output centre retain more of the fine
      // structure of a window. Never strengthen rejected or moving history.
      if (uReconstruct) {
        float nearCentre = clamp(1.0 - 2.7 * dot(phase, phase), 0.0, 1.0);
        float stable = smoothstep(.52,.87,weight) * through;
        fresh = mix(fresh, c, .62 * stable * nearCentre);
        weight -= .081 * stable * nearCentre * nearCentre;
      }
      weight *= mix(.205,1.,through);
    }

    // On disocclusions, a cold start or independently moving detail, sample
    // along the edge about its true (unjittered) centre. This covers spokes,
    // chrome strips and other surfaces too fast to use the previous colour.
    float span = hi - lo;
    float need = (1.0 - smoothstep(0.35, 0.78, weight)) * smoothstep(0.016, 0.085, span);
    if (need > 0.01) {
      vec2 dir = vec2(t.x - b.x, l.x - r.x);
      dir *= (0.82 * pitch) / (max(abs(dir.x), abs(dir.y)) + 0.012);
      vec2 center = vUv - uJitter.xy * pitch;
      vec3 along = 0.5 * (current(center - dir, visibility) + current(center + dir, visibility));
      vec3 avg = (l + r + b + t) * 0.25;
      float isolate = smoothstep(0.28, 0.86, abs(c.x - avg.x) / span);
      fresh = mix(fresh, mix(along, avg, isolate * 0.54), need * 0.82);
    }
    gl_FragColor = vec4(radiance(mix(fresh, clipped, weight)), z);
  }
`
