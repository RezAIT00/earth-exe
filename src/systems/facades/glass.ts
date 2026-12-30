/** Window shading uses bay-local metres. The room ray travels away from the
 * observer, while the street ray reflects toward two rows of distant towers. */
export const glass = /* glsl */ `
vec3 fRandom3(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}

vec4 fStreetRow(vec2 p, float scale, float pixel, float id, float skyline) {
  vec2 block = p / scale;
  float col = floor(block.x);
  vec3 r = fRandom3(vec2(col, id));
  float x = fract(block.x);
  float edge = min(x, 1.0 - x);
  float h = .44 + 2.2 * r.x + r.x * r.x * r.x * 2.3;
  h += step(.17, edge) * .21 + step(.33, edge) * .12;
  float silhouette = fCover((h - block.y) * scale, pixel)
                   * fCover((edge - .022 - r.y * .047) * scale, pixel);
  float side = fCover((x - .64 - r.z * .25) * scale, pixel);
  vec3 stone = mix(vec3(.31, .33, .33), vec3(.56, .47, .36), r.y);
  vec3 reflected = mix(stone, vec3(.13, .19, .23), side) * (.42 + .55 * r.z);
  vec2 band = fract(p / vec2(2.8, 3.65));
  float panes = fCover((.315 - abs(band.y - .5)) * 3.65, pixel)
              * fCover((.36 - abs(band.x - .5)) * 2.8, pixel);
  reflected *= 1.0 - .48 * mix(.41, panes, 1.0 - smoothstep(.7, 2.75, pixel));
  reflected = mix(reflected, vec3(.35, .45, .55), .41 * skyline);
  reflected *= (.12 + .88 * fDay) * (.39 + .61 * smoothstep(-9., 48., p.y));
  return vec4(reflected, silhouette);
}

// The actual scene PMREM remains in the Three lighting pass. These reflected
// streets mask it only below the local skyline. Pane offsets perturb the image
// enough to reveal individual panes on an otherwise continuous curtain wall.
vec3 fReflection(vec3 ray, vec2 p, float key, float pixel, vec3 r, float day,
                 out float skyline, out float incidence) {
  incidence = clamp(ray.z, .0, 1.);
  vec2 slope = (-ray.xy + (r.yz - .5) * .021) / max(.32, ray.z);
  float blur = .28 + pixel * 2.7;
  float upness = clamp(.5 + slope.y * .65, 0., 1.);
  vec3 result = mix(vec3(.16,.20,.24), vec3(.37,.55,.72), upness) * (.065 + .935 * day);
  float haze = 1.0 - smoothstep(.04, .47, abs(slope.y - .03));
  result += vec3(.38, .29, .18) * haze * day;
  skyline = 0.;
  #ifdef FACADE_HIGH
    vec4 farRow = fStreetRow(p + slope * 205., 52., blur * 1.6, key + 15., 1.);
    result = mix(result, farRow.rgb, farRow.a);
    skyline = farRow.a * .68;
  #endif
  vec4 nearRow = fStreetRow(p + slope * 56., 29., blur, key + 3., 0.);
  result = mix(result, nearRow.rgb, nearRow.a);
  skyline = mix(skyline, .93, nearRow.a);
  float street = 1. - smoothstep(-41., 0., p.y + slope.y * 56.);
  result = mix(result, vec3(.045,.057,.069) * (.16 + .84 * day), street);
  skyline = max(skyline, street);
  return result;
}

vec3 fInterior(vec2 pane, vec2 span, vec3 ray, vec3 r, float lamp, float focus,
               vec2 aa, bool home, float day) {
  vec3 bulb = mix(vec3(1.,.395,.116), vec3(1.,.74,.48), r.z);
  if (!home && r.z > .78) bulb = vec3(.80,.88,1.);
  float room = .44 + .19 * r.y;
  float fixture = 0.;
  vec3 capture = vec3(1.);
  // Box projection against a side wall, ceiling, floor or back wall.
  #ifdef FACADE_HIGH
  if (focus > .0) {
    vec2 halfRoom = .5 * span + vec2(.68 + r.x * .7, .48);
    vec2 front = pane * span;
    vec2 depthHit = (halfRoom + sign(ray.xy) * front) / max(abs(ray.xy), vec2(.0005));
    float depth = 3.2 + 2.2 * r.y;
    float t = min(depth / max(ray.z, .001), min(depthHit.x, depthHit.y));
    vec3 hit = vec3(front - t * ray.xy, t * ray.z);
    float edge = clamp(min(halfRoom.x - abs(hit.x), halfRoom.y - abs(hit.y)), 0., .7);
    float wall = .41;
    if (depthHit.y <= t) {
      if (hit.y > .0) {
        vec2 strip = abs(vec2(hit.x, hit.z - 2.1));
        fixture = fCover(.53 - strip.x, aa.x * 3.) * fCover(.14 - strip.y, aa.y * 3.);
        wall = .65 + fixture * .52;
      } else {
        wall = .15 + .095 * smoothstep(.0, 1.2, hit.z);
      }
    } else if (depthHit.x <= t) {
      wall = .37 + .24 * (hit.x > .0 ? r.x : r.y);
      wall *= 1. - .38 * fCover(.37 - abs(hit.z - 2.4), aa.x * 3.)
                       * fCover(.47 - abs(hit.y - .24), aa.y * 2.);
    } else {
      // A door recess on the far wall and a low row of cabinets.
      float recess = fCover(.48 - abs(hit.x + .87 - r.z), aa.x * 2.)
                   * fCover(.72 - hit.y, aa.y * 2.);
      wall = (.47 + edge * .27) * (1. - .44 * recess);
    }
    float desk = fCover(.6 - abs(hit.x - r.z + .8), aa.x * 2.)
               * fCover(-.46 - hit.y, aa.y * 2.) * smoothstep(.45, 1.1, hit.z);
    room = mix(room, wall * (1. - desk * .65), focus);
    if(fSheets>.5) {
      // Intersect the room box above, then look up the direction *from
      // the centre of that box* to the intersection. The observer can
      // see the side walls slide past the rear room when walking by.
      vec3 direction=normalize(vec3(hit.xy,hit.z-depth*.5));
      float roomIndex=step(.5,r.x);
      float yaw=mix(.236,.93,step(.5,r.z))+.091*(r.y-.5);
      float u=atan(direction.x,direction.z+.00001)*.15915494+yaw;
      float v=.5-asin(clamp(direction.y,-1.,1.))*.31830989;
      vec3 atlas=vec3(u,(clamp(v,.025,.975)+roomIndex)*.5,home?4.:5.);
      float lod=clamp(log2(max(1.,max(aa.x,aa.y)*39.)),0.,4.);
      vec3 sampleRGB=textureLod(fMasonry,atlas,lod).rgb;
      vec3 photographic=sampleRGB*sampleRGB*2.16+.039;
      capture=mix(capture,photographic,focus);
      fixture*=.21;
    }
  }
  #endif
  // Blinds hang just behind the glass and move more slowly than the room.
  vec2 uv = pane - ray.xy * .082 / (max(.25, ray.z) * span);
  float drop = r.y < .27 ? .0 : (r.y - .27) * 1.33;
  float blind = fCover(uv.y + drop - .5, aa.y / span.y);
  float slat = .5 + .5 * sin(uv.y * span.y * 98.);
  slat = mix(.5, slat, 1. - smoothstep(.013, .064, aa.y));
  float cloth = fCover(abs(uv.x + .06 * r.z) - .39 + .07 * r.x, aa.x / span.x);
  if (home && r.z > .42) {
    blind = cloth;
    slat = .5 + .5 * cos(uv.x * 41.) * (1. - smoothstep(.036,.21,aa.x));
  }
  capture=mix(capture,vec3(1.),blind*.91);
  room = mix(room, .19 + slat * .29, blind);
  float daylight = (.004 + .012 * r.z + .062 * blind + .047 * room) * day;
  float glow = lamp * mix(1.29, .73, day) * (.62 + .59 * r.y);
  return capture * (bulb * glow * (room + fixture * (1. - blind) * focus) + vec3(daylight))
         * mix(vec3(.72,.86,.93), vec3(1.), lamp);
}

// Fractures are stable in rest coordinates. A pane loses whole wedges first,
// retaining chips on its perimeter and an occasional sunlit fracture line.
float fShards(vec2 uv, vec3 r, vec2 aa, float damage, out float glint) {
  glint = 0.;
  if (damage <= .015) return 0.;
  float threshold = r.x * .83;
  float split = smoothstep(threshold, threshold + .18, damage);
  float rim = max(abs(uv.x), abs(uv.y));
  float shard = smoothstep(threshold + .08, threshold + .26, damage);
  #ifdef FACADE_HIGH
  if (split > .0 && max(aa.x, aa.y) < .28) {
    vec2 q = uv + (r.zy - .5) * .43;
    float dist = length(q);
    float angle = atan(q.y, q.x + .00001) * 2.38732;
    float wedge = fHash(vec2(floor(angle), 31.0 * r.z));
    float radius = .18 + .56 * wedge + damage * .12;
    float crack = fLine((fract(angle + .5) - .5) * dist, .006, aa.x);
    crack = max(crack, fLine(dist - radius, .008, aa.y) * .64);
    float lost = fCover(radius - dist, aa.y);
    glint = split * crack * (1. - .72 * shard * lost);
    shard *= mix(lost, 1., smoothstep(.58, .96, damage));
  }
  #endif
  return max(shard, split * .31) * (1. - .34 * smoothstep(.43, .5, rim));
}
`
