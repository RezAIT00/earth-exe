// Positive view distance. The (1 - depth) form keeps the last few bits of a
// 24-bit depth sample useful at street-level near/far ratios.
export const depthGLSL = /* glsl */`
  uniform highp sampler2D uDepth;
  uniform vec2 uClip; // near, near/far
  uniform vec2 uPitch; // metres per pixel at one metre

  float distanceZ(float d) {
    return uClip.x / mix(1.0 - d, 1.0, uClip.y);
  }
`

// A half-resolution obscurance estimate. G stores the distance of the actual
// receiver so the resolve can reject samples on the other side of a silhouette.
export const contactFragment = /* glsl */`
  ${depthGLSL}

  float readZ(ivec2 p, ivec2 last) {
    return distanceZ(texelFetch(uDepth, clamp(p, ivec2(0), last), 0).r);
  }

  // Use the one-sided difference with the smaller depth jump. Derivatives
  // across a roof edge would otherwise face the wall or the sky.
  vec3 tangentAt(ivec2 p, ivec2 stepPx, ivec2 last, float z, vec3 ray) {
    float a = readZ(p - stepPx, last);
    float b = readZ(p + stepPx, last);
    vec3 stepRay = vec3(vec2(stepPx) * uPitch, 0.0);
    return abs(a - z) < abs(b - z)
      ? ray * (z - a) + stepRay * a
      : ray * (b - z) + stepRay * b;
  }

  // Golden-angle disc, with extra density close to the contact. Rotate on
  // a fixed 2x2 lattice, never by time or camera jitter.
  const vec2 disc[12] = vec2[12](
    vec2( 0.13721, 0.02781), vec2(-0.18384, 0.11061),
    vec2( 0.08198,-0.27722), vec2( 0.15951, 0.32679),
    vec2(-0.40772,-0.16052), vec2( 0.47867,-0.18376),
    vec2(-0.26209, 0.52554), vec2(-0.18227,-0.63622),
    vec2( 0.62771, 0.38498), vec2(-0.79609, 0.15433),
    vec2( 0.52715,-0.71144), vec2( 0.09961, 0.95482)
  );

  void main() {
    ivec2 cell = ivec2(gl_FragCoord.xy);
    ivec2 last = textureSize(uDepth, 0) - 1;
    ivec2 p = min(2 * cell + 1, last);
    float depth = texelFetch(uDepth, p, 0).r;
    float z = distanceZ(depth);
    gl_FragColor = vec4(0.0, z, 0.0, 1.0);
    if (depth >= 1.0 || z > 2600.0) return;

    vec3 ray = vec3((vec2(p) - 0.5 * vec2(last)) * uPitch, -1.0);
    vec3 tx = tangentAt(p, ivec2(1, 0), last, z, ray);
    vec3 ty = tangentAt(p, ivec2(0, 1), last, z, ray);
    vec3 normal = normalize(cross(tx, ty));

    float pixel = z * uPitch.y;
    float radius = min(22.0, 1.15 + 0.012 * z);
    float reach = clamp(radius / pixel, 2.0, 32.0);
    float bias = 0.04 * pixel + 7.2e-8 * z * z / uClip.x;
    vec2 spin = vec2(1.0, 0.0);
    if ((cell.x & 1) != 0) spin = spin.yx;
    if ((cell.y & 1) != 0) spin = -spin;
    mat2 turn = mat2(spin, vec2(-spin.y, spin.x));
    float sum = 0.0;
    for (int i = 0; i < 12; ++i) {
      ivec2 q = clamp(p + ivec2(round(turn * disc[i] * reach)), ivec2(0), last);
      float sampleZ = distanceZ(texelFetch(uDepth, q, 0).r);
      vec3 v = ray * (sampleZ - z) + vec3(vec2(q - p) * uPitch * sampleZ, 0.0);
      float d2 = dot(v, v);
      float cosine = (dot(normal, v) - bias) * inversesqrt(d2 + 0.20 * pixel * pixel);
      sum += max(0.0, cosine - 0.075) * max(0.0, 1.0 - d2 / (radius * radius));
    }
    gl_FragColor.r = min(0.24, sum * 0.103) * (1.0 - smoothstep(1100.0, 2600.0, z));
  }
`

export const resolveContact = /* glsl */`
  uniform sampler2D uContact;

  float contact(vec2 uv, float z) {
    if (z > 2600.0) return 0.0;
    ivec2 last = textureSize(uContact, 0) - 1;
    vec2 grid = uv * vec2(textureSize(uDepth, 0)) * 0.5 - 0.75;
    ivec2 base = ivec2(floor(grid));
    vec2 f = mix(vec2(0.5), fract(grid), 0.60);
    float tolerance = max(0.08, 4.5 * uPitch.y * z);
    vec2 accum = vec2(0.0);
    for (int i = 0; i < 4; ++i) {
      ivec2 ij = ivec2(i & 1, i >> 1);
      vec2 tap = texelFetch(uContact, clamp(base + ij, ivec2(0), last), 0).rg;
      vec2 w = mix(1.0 - f, f, vec2(ij));
      float keep = max(0.0, 1.0 - abs(tap.g - z) / tolerance);
      accum += vec2(tap.r, 1.0) * (w.x * w.y * keep * keep);
    }
    return accum.x / max(accum.y, 0.16);
  }
`
