import { MeshStandardMaterial, Vector2, type Texture } from 'three'
import type { loadPhotos } from './atlas'

export enum Surface {
  Plain, Metal, Brick, Stone, Sign, Paper, Display, Door, Upstairs, Cloth, Bulb, Grille, Timber,
  Plaque, Flute, Valance, GlazedTile, Slat, Brass,
}

// Keep Three's lights, shadow maps, PMREM, fog, tone mapping and display conversion.
const varyings = /* glsl */ `
  varying vec4 vShopFace;
  varying vec4 vShopLot;
  varying vec2 vShopUv;
  varying vec3 vShopWorld;
  varying vec3 vShopNormal;
  varying vec2 vShopMask;
`

// Interleaved gradient noise shares the same screen sample across every
// overlapping surface. TAA offsets the threshold by the lens sample, while
// unjittered views (including low tier) retain a fixed spatial pattern.
const mask = /* glsl */ `
  if (vShopMask.x < 1.) {
    float rank = fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)));
    if (fract(52.982 * rank + vShopMask.y) >= vShopMask.x) discard;
  }
`
const helpers = /* glsl */ `
  uniform sampler2D shopAtlas;
  uniform sampler2D shopRooms;
  uniform sampler2D shopFinish;
  uniform vec2 shopReady;
  uniform vec2 shopWeather;
  uniform float shopDay;

  vec4 shopTile(vec2 corner, vec2 size, vec2 coord) {
    vec2 p = corner + 3.0 + clamp(coord, 0.0, 1.0) * (size - 6.0);
    return texture2D(shopAtlas, vec2(p.x, 1632.0 - p.y) / vec2(2048.,1632.));
  }
  float shopRand(vec2 a) {
    vec3 q = fract(a.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec2 shopRow(float id) {
    return vec2(mod(id, 4.0), floor(id * .25));
  }
  // Finish sheet is linear data with sRGB-encoded colour plates interleaved
  // with tangent normals. Differentiate before wrapping to avoid dark mip seams.
  vec3 shopScan(float column, vec2 p) {
    vec2 s = vec2(.248, .496);
    vec2 tc = vec2(column * .25 + .001, .002) + fract(p) * s;
    return textureGrad(shopFinish, tc, dFdx(p) * s, dFdy(p) * s).rgb;
  }
  float shopGrain(vec2 p) {
    vec2 s = vec2(250. / 2048., 250. / 1632.);
    vec2 tc = vec2(1795. / 2048., 611. / 1632.) + fract(p) * s;
    return textureGrad(shopAtlas, tc, dFdx(p) * s, dFdy(p) * s).r * 1.49;
  }
  float shopJoint(vec2 coord, vec2 gap) {
    vec2 edge = abs(fract(coord + .5) - .5);
    vec2 aa = max(vec2(.001), fwidth(coord));
    vec2 fill = smoothstep(gap - aa * .5, gap + aa * .5, edge);
    return mix(fill.x * fill.y, .9, smoothstep(.18, .65, max(aa.x, aa.y)));
  }

  // Project the original photograph onto a virtual room, then intersect the
  // viewer's ray with its walls, floor and ceiling. Every pane, even the door,
  // shares one box and one camera so a display never starts over at a mullion.
  vec3 shopRoom(vec2 slope, bool door, float variation, float night) {
    float brand = floor(vShopLot.w + .5);
    float trade = floor(brand / 6.);
    float second = step(3., mod(brand, 6.));
    vec2 halfRoom = vec2(max(2.64, vShopLot.y * .5 + .09), 1.535);
    vec2 p = vec2(vShopLot.x, vShopWorld.y - 1.68);
    float recess = door ? .095 : 0.;
    float back = mix(2.36, 3.65, variation);
    if (trade == 3. || trade == 5.) back += 1.4;
    // Ground displays stand closer to the glass than the rear wall.
    float stock = (trade == 0. || trade == 1. || trade == 6. || trade == 7.) ? 1. : .35;
    float lower = 1. - smoothstep(1., 2.5, vShopWorld.y);
    back *= 1. - (.24 + .28 * lower) * stock;
    vec2 exits = (halfRoom - p * sign(slope)) / max(abs(slope), vec2(.0001));
    float depth = min(min(exits.x, exits.y), back - recess);
    vec2 hit = p + slope * depth;
    vec2 q = hit / (2. * halfRoom) / (1. + (depth + recess) / 5.25);
    if (mod(brand, 3.) == 1.) q.x = -q.x;
    // Preserve side detail when viewing small or very wide frontages.
    q *= mix(.95, 1., variation);
    vec2 corner = vec2(mod(trade, 2.) + 2. * second, floor(trade * .5));
    vec2 tc = (corner + clamp(vec2(.5 + q.x, .5 - q.y), vec2(.013,.021), vec2(.987,.979))) * .25;
    vec3 photo = texture2D(shopRooms, vec2(tc.x, 1. - tc.y)).rgb;
    photo = mix(vec3(.09,.072,.056), photo, shopReady.x);
    // Shape the window reveal and darken floor and ceiling contacts. Keep
    // highlights on tiny practical lamps in the HDR range for the bloom pass.
    vec2 rim = halfRoom - abs(p);
    float ao = .47 + .53 * smoothstep(.02, .44, min(rim.x, rim.y));
    float side = smoothstep(.97, 1., abs(hit.x) / halfRoom.x);
    float floorShade = smoothstep(-1.55, -.92, hit.y);
    float exposure = mix(.30, .52, variation) * mix(1.,1.92,night);
    if (trade == 3. || trade == 4. || trade == 5.) exposure *= .8;
    if (trade == 2.) exposure *= 1.24;
    vec3 transmitted = photo * (vec3(.94,.99,.98) + photo * photo * .36);
    transmitted += pow(photo, vec3(5.)) * vec3(1.25,1.02,.76);
    vec3 light = transmitted * ao * exposure * (.76 + .24 * floorShade) * (1. - .23 * side);
    if (door) {
      // A glazed vestibule has two jambs, a lit ceiling and a ribbed runner.
      // The back is open into the same shop, with a darker laminated pane.
      vec2 entry = (vShopUv - .5) * vShopFace.zw;
      vec2 t = (.5 * vShopFace.zw - entry * sign(slope)) / max(abs(slope), vec2(.0001));
      float distanceIn = min(t.x, t.y);
      float vestibule = (trade == 3. || trade == 5.) ? .86 : .58;
      if (distanceIn < vestibule) {
        if (t.x < t.y) {
          float moulding = shopJoint(vec2(t.x * 3., p.y * 1.45), vec2(.015, .003));
          light = vec3(.074,.056,.037) * (.32 + .68 * moulding) * (.4 + .7 * t.x);
        } else if (slope.y > 0.) {
          light = vec3(.16,.125,.083);
        } else {
          float ribs = .7 + .3 * sin(t.y * 185.);
          light = vec3(.029,.025,.021) * ribs;
        }
      } else {
        light *= .63;
      }
    }
    return light;
  }

  // The near objects are measured independently of the back wall. Trace
  // through the glass to the merchandise, its shelf top and the front rail.
  // Moving along the sidewalk exposes the background behind the display.
  vec3 shopGoods(vec3 room, vec2 slope, vec2 size, float count, float trade, float night, float variety) {
    float pitch = size.x / count;
    float side = sign(vShopLot.x - (vShopUv.x - .5) * size.x);
    float offset = count > 3. ? 1.5 : .5;
    float center = .5 * size.x + side * (.5 * size.x - pitch * offset);
    vec2 local = vShopUv * size - vec2(center, 0.);
    float halfWidth = min(.451 * pitch, trade == 2. ? .432 : .70);
    if (trade == 1. || trade == 4.) halfWidth *= .85;
    float depth = .26 + .09 * variety;
    float base = .106 + .05 * variety;
    vec2 stock = local + slope * depth;
    vec2 coord = vec2(.5 + stock.x / (2. * halfWidth), .981 - (stock.y - base) / halfWidth);
    // Derivatives must be taken before the silhouette and shelf branches.
    vec2 scale = vec2(508. / 2048., -252. / 1632.);
    vec2 dx = dFdx(coord) * scale, dy = dFdy(coord) * scale;
    if (stock.y > base + halfWidth + .05) return room;
    // A shallow oak plinth sits above the lower sash. Looking down shows a
    // sliver of the top behind the rail and a soft contact under each tray.
    vec2 edge = local + slope * .103;
    float shelfWidth = halfWidth + .05;
    if (slope.y < -.001) {
      float d = (base - local.y) / slope.y;
      float x = local.x + slope.x * d;
      if (d > .103 && d < depth + .17 && abs(x) < shelfWidth) {
        float ao = .23 + .77 * smoothstep(.023,.151,abs(depth - d));
        float grain = shopScan(2.,vec2(.87 * x, 9.4 * d)).r;
        room = vec3(.124,.074,.039) * ao * (1. + .4 * night) * (.57 + .86 * grain);
      }
    }
    if (abs(edge.x) < shelfWidth && edge.y <= base && edge.y >= 0.) {
      float lip = smoothstep(base - .013, base - .006, edge.y);
      float grain = shopScan(2.,edge * vec2(.75,12.)).r;
      return mix(vec3(.045,.024,.013) * (.51 + .96 * grain), vec3(.26,.16,.075), lip);
    }
    if (coord.x < 0. || coord.x > 1. || coord.y < 0. || coord.y > 1.) return room;
    vec2 origin = vec2(2.,510.) + shopRow(trade) * vec2(512.,-256.);
    vec4 plate = textureGrad(shopAtlas, origin / vec2(2048.,1632.) + coord * scale, dx, dy);
    float light = (.34 + .16 * variety) * (1. + .77 * night);
    vec3 items = plate.rgb * (vec3(1.,.925,.83) + plate.rgb * .23) * light;
    return mix(room, items, plate.a);
  }

  // Angle-dependent street reflection. The glass bows separately in each
  // sash. Weather only affects the secondary image and the film on the glass.
  vec3 shopReflection(vec3 ray, float night, float storm) {
    vec2 uv = vec2(atan(ray.x, ray.z) * .15915494 + .26, asin(clamp(ray.y,-1.,1.)) * .31830989 + .75);
    vec2 coord = vec2(fract(uv.x), clamp(uv.y, .51, .99));
    vec3 street = textureGrad(shopFinish, coord, dFdx(uv), dFdy(uv)).rgb;
    street = pow(street, vec3(2.2));
    street = mix(vec3(.12,.145,.18), street / (1.18 - street * .84), shopReady.y);
    float sky = smoothstep(.36,.78,ray.y);
    vec3 color = mix(street, vec3(.48, .61, .78), sky);
    color *= mix(vec3(1.18,1.,.91),vec3(.14,.19,.30),night);
    return color * (1. - storm * .43);
  }

  // The last half millimetre of each extruded rail catches the sky. This
  // bevel is evaluated in metres and fades to the underlying face at distance.
  vec2 shopBevel(vec2 local, vec2 size, float radius) {
    vec2 aa = max(vec2(.0001), fwidth(local));
    vec2 amount = clamp(radius * 1.5 / aa, 0., 1.);
    vec2 a = 1. - smoothstep(vec2(0.), radius + aa * .5, local);
    vec2 b = 1. - smoothstep(vec2(0.), radius + aa * .5, size - local);
    return (b - a) * amount;
  }
`

const shade = /* glsl */ `
  int shopKind = int(vShopFace.x + .5);
  float shopIndex = floor(vShopFace.y + .5);
  bool hasGoods = shopKind == ${Surface.Display} && shopIndex >= 8.;
  if (hasGoods) shopIndex -= 8.;
  vec2 shopSize = vShopFace.zw;
  vec2 shopCoord = vec2(vShopUv.x, 1. - vShopUv.y);
  vec2 shopLocal = vShopUv * shopSize;
  vec2 shopPixel = fwidth(shopLocal);
  float fine = 1. - smoothstep(.022, .132, max(shopPixel.x, shopPixel.y));
  vec2 shopStreet = vec2(dot(vShopWorld.xz, vec2(vShopNormal.z, -vShopNormal.x)), vShopWorld.y);
  float shopNight = 1. - shopDay;
  float shopStorm = clamp(shopWeather.x, 0., 1.);
  float shopSeed = floor(vShopLot.z + .5);
  float shopChoice = shopRand(vec2(shopSeed, 12.3));
  vec3 shopT = abs(vShopNormal.y) < .98 ? normalize(vec3(vShopNormal.z, 0., -vShopNormal.x)) : vec3(1.,0.,0.);
  vec3 shopB = cross(vShopNormal, shopT);
  vec2 shopBump = vec2(0.);
  vec2 shopPanel = vec2(vShopLot.x, vShopWorld.y);

  if (shopKind == ${Surface.Display} || shopKind == ${Surface.Door} || shopKind == ${Surface.Upstairs}) {
    vec3 eye = normalize(cameraPosition - vShopWorld);
    float facing = max(.036, dot(eye, vShopNormal));
    vec2 slope = -vec2(dot(eye, shopT), eye.y) / facing;
    float glare = pow(clamp(1. - facing, 0., 1.), 3.);
    bool upper = shopKind == ${Surface.Upstairs};
    bool door = shopKind == ${Surface.Door};
    float count = max(1., floor(shopSize.x / (shopIndex == 3. ? 2.15 : 1.82) + .5));
    if (door) count = 1. + step(1.65, shopSize.x);
    vec2 pane = vec2(fract(vShopUv.x * count), vShopUv.y);
    vec2 centre = pane - .5;
    float paneSeed = shopRand(vec2(floor(vShopUv.x * count), shopSeed + (door ? 221. : 0.)));
    float stain = shopGrain(shopPanel * vec2(.81,.39));
    float film = shopScan(2.,shopPanel * vec2(.51,.11) + .231).r * shopReady.y;
    shopBump = centre * (vec2(.027,.014) + paneSeed * .026) + (paneSeed - .5) * vec2(.016,.011);
    shopBump += .0027 * sin(shopPanel.yx * vec2(3.8,7.) + 11. * paneSeed);
    shopBump += vec2(.012, .005) * (film - .5);
    if (shopStorm > .05) {
      vec2 wet = shopPanel * vec2(7.2, .54);
      wet.y += shopWeather.y * (.09 + .04 * paneSeed);
      vec2 drip = shopScan(3., wet).rg - .5;
      shopBump += drip * .115 * shopStorm * shopReady.y;
      stain -= .17 * length(drip) * shopStorm;
    }
    vec3 glassN = normalize(vShopNormal + shopT * shopBump.x + shopB * shopBump.y);
    vec3 street = shopReflection(reflect(-eye,glassN), shopNight, shopStorm);
    vec3 image;
    if (upper) {
      float slats = mix(.92, .63 + .37 * smoothstep(.03, .39, fract(vShopUv.y * 33.)),
        1. - smoothstep(.23,.86, fwidth(vShopUv.y) * 33.));
      float drop = .27 + .71 * fract(shopIndex * .618);
      float drawn = smoothstep(drop - .008, drop + .008, vShopUv.y);
      image = mix(vec3(.025, .034, .047), vec3(.116, .106, .092) * slats, drawn);
      if (mod(shopIndex, 5.) < 1.) image += shopNight * vec3(.51, .297, .123) * (1. - .58 * drawn);
    } else {
      image = shopRoom(slope, door, shopChoice, shopNight);
      if (hasGoods) image = shopGoods(image, slope, shopSize, count, shopIndex, shopNight, shopChoice);
      float lintel = 1. - smoothstep(0., .59, 3.11 - vShopWorld.y);
      street *= 1. - .44 * lintel;
      image *= 1. - .22 * lintel;
    }
    float reveal = min(min(pane.x,1. - pane.x) * shopSize.x / count, min(pane.y,1. - pane.y) * shopSize.y);
    float seals = mix(.51,1.,smoothstep(.0,.08,reveal));
    float reflectance = (upper ? .42 : .15) + .105 * paneSeed + .62 * glare;
    float grime = clamp(.61 + .24 * stain + .24 * film, .58, 1.14);
    // Frosted safety bands are confined to banks and apartment lobbies.
    if (!upper && (shopIndex == 3. || shopIndex == 5.)) {
      float rail = abs(vShopWorld.y - 1.17);
      float aa = max(.004, shopPixel.y * .5);
      float frosting = (1. - smoothstep(.042-aa, .042+aa, rail)) * .365;
      frosting += (1. - smoothstep(.003, .008, abs(rail - .062))) * .21 * fine;
      image = mix(image, vec3(.26, .28, .27), frosting);
    }
    // The deep reveal and overhead soffit occlude the brightest street
    // reflection. A lobby behind tinted laminated safety glass is darker.
    float shade = upper ? .91 : shopIndex == 5. ? .62 : .86;
    street *= shade;
    image *= mix(shade, 1., shopNight);
    totalEmissiveRadiance += grime * seals * (
      image * (1. - .88 * glare) * mix(vec3(.94,.99,.99),vec3(.76,.87,.98),paneSeed * .53) +
      street * reflectance);
    diffuseColor.rgb *= vec3(.006,.012,.015) * grime;
    roughnessFactor = .137 + .22 * abs(1. - grime) + .063 * shopStorm + .17 * (1. - fine);
    metalnessFactor = .17;
  } else if (shopKind == ${Surface.Sign} || shopKind == ${Surface.Paper} || shopKind == ${Surface.Plaque}) {
    if (shopKind == ${Surface.Sign}) {
      vec2 size = vec2(512., 64.);
      vec4 mark = shopTile(shopRow(shopIndex) * size, size, shopCoord);
      // Mipmapped lettering covers only part of a distant pixel. Reclaim
      // ink colour lost to transparent black without outlining the glyphs.
      vec3 raised = mark.rgb * (.82 + .24 * vShopUv.y) / mix(max(mark.a,.38),1.,fine);
      raised = min(raised,vec3(1.));
      float lit = smoothstep(.18,.73, dot(raised,vec3(.29,.62,.09)));
      diffuseColor.rgb *= mix(1., shopGrain(shopLocal * .67 + vec2(.11, .71)), .45);
      diffuseColor.rgb = mix(diffuseColor.rgb, raised, mark.a);
      totalEmissiveRadiance += diffuseColor.rgb * (.003 + .061 * shopNight);
      totalEmissiveRadiance += raised * mark.a * (.073 + shopNight * (1.05 * lit + .07));
      roughnessFactor = mix(.52,.32,mark.a);
      metalnessFactor = .27 * mark.a;
    } else {
      bool number = shopKind == ${Surface.Plaque};
      vec2 corner = number ? vec2(shopIndex * 128., 1024.) : vec2(shopIndex * 256., 768.);
      vec2 size = number ? vec2(128., 96.) : vec2(256.);
      diffuseColor.rgb *= shopTile(corner, size, shopCoord).rgb;
      totalEmissiveRadiance += diffuseColor.rgb * (.04 + .34 * shopNight);
      roughnessFactor = number ? .26 : .51;
      metalnessFactor = number ? .4 : 0.;
    }
  } else if (shopKind == ${Surface.Bulb}) {
    totalEmissiveRadiance += diffuseColor.rgb * (.09 + 3.41 * shopNight);
  } else {
    float wear = shopGrain(shopLocal * .67 + vec2(.11, .71));
    float dirt = .58 + .42 * smoothstep(.19, .81, vShopWorld.y + (wear - 1.) * .5);
    if (shopKind == ${Surface.Brick} || shopKind == ${Surface.Stone} || shopKind == ${Surface.Flute}) {
      bool brick = shopKind == ${Surface.Brick};
      vec2 coord = abs(vShopNormal.y) < .96 ? shopStreet : vShopWorld.xz;
      vec2 scan = coord / (brick ? vec2(1.23,1.18) : vec2(1.46));
      float col = brick ? 0. : 2.;
      vec3 pigment = shopScan(col, scan);
      vec2 grain = (shopScan(col + 1., scan).xy * 2. - 1.) * shopReady.y;
      if (brick) {
        vec3 fired = pow(pigment, vec3(2.2)) * vec3(1.21,1.1,1.04);
        diffuseColor.rgb = mix(diffuseColor.rgb, fired, shopReady.y * .93);
      } else {
        vec2 blocks = coord / vec2(.943,.457);
        float joint = shopJoint(blocks,vec2(.004,.008));
        diffuseColor.rgb *= mix(vec3(1.), pow(pigment.rrg * 1.31, vec3(1.53)), shopReady.y);
        diffuseColor.rgb *= (.68 + .32 * joint) * (.88 + .19 * shopRand(floor(blocks)));
        if (shopKind == ${Surface.Flute}) {
          float slot = sin(6.2831853 * vShopUv.x * floor(shopSize.x * 19.));
          float flutes = 1. - smoothstep(.24,.86, shopPixel.x * 19.);
          diffuseColor.rgb *= .81 + .19 * slot * flutes;
          grain.x += .34 * cos(6.2831853 * vShopUv.x * floor(shopSize.x * 19.)) * flutes;
        }
      }
      shopBump = grain * .64 + .41 * shopBevel(shopLocal,shopSize,.011);
      roughnessFactor = .82 - shopStorm * .36;
    } else if (shopKind == ${Surface.Cloth} || shopKind == ${Surface.Valance}) {
      float u = vShopUv.x * ceil(shopSize.x / .42);
      float seam = abs(fract(u + .5) - .5);
      float width = max(.013, fwidth(u)*.5);
      float folds = 1. - smoothstep(.14,.46,width);
      if (shopIndex > .5) {
        float stripe = mix(.445,smoothstep(.2775-width,.2775+width,abs(fract(u) - .5)),folds);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.61, .528, .364), stripe);
      }
      float fold = cos(u * 6.2832) * folds;
      diffuseColor.rgb *= mix(.994,.83 + .17 * smoothstep(.0, .035, seam),fine) * (.92 + .08 * fold);
      diffuseColor.rgb *= .87 + .13 * smoothstep(.0,.18,vShopUv.y);
      shopBump.x = sin(u * 6.2832) * .122 * folds;
      if (shopKind == ${Surface.Valance}) {
        diffuseColor.rgb *= .69 + .31 * smoothstep(.008,.017,abs(shopLocal.y - .022));
      }
    } else if (shopKind == ${Surface.Metal} || shopKind == ${Surface.Brass}) {
      float buff = shopScan(2.,shopLocal * vec2(.33,7.)).r * shopReady.y;
      bool brass = shopKind == ${Surface.Brass};
      shopBump = .67 * shopBevel(shopLocal,shopSize,.004);
      diffuseColor.rgb *= .86 + .21 * buff;
      metalnessFactor = brass ? .81 : .57;
      roughnessFactor = (brass ? .195 : .36) + .12 * (buff - .38) - .054 * shopStorm;
    } else if (shopKind == ${Surface.Grille} || shopKind == ${Surface.Slat}) {
      float rate = shopKind == ${Surface.Grille} ? 41. : 14.;
      float louver = fract(shopLocal.y * rate);
      float slats = 1. - smoothstep(.28,.85,shopPixel.y * rate);
      diffuseColor.rgb *= mix(.55,.18 + .82 * smoothstep(.23, .87, louver),slats);
      shopBump.y = (louver - .4) * .74 * slats;
      metalnessFactor = .3;
    } else if (shopKind == ${Surface.Timber}) {
      float knots = shopScan(2.,shopLocal * vec2(.31,3.5)).r;
      diffuseColor.rgb *= .78 + .38 * knots;
      diffuseColor.rgb *= .68 + .32 * shopJoint(shopLocal * vec2(.24, 7.8), vec2(.002,.015));
      shopBump = .35 * shopBevel(shopLocal,shopSize,.005);
    } else if (shopKind == ${Surface.GlazedTile}) {
      vec2 blocks = shopLocal / vec2(.175,.081);
      blocks.x += .5 * mod(floor(blocks.y),2.);
      float tile = shopJoint(blocks, vec2(.017,.029));
      diffuseColor.rgb = mix(vec3(.17), diffuseColor.rgb * mix(.925,.7 + .45 * shopRand(floor(blocks)),fine), tile);
      shopBump = (fract(blocks) - .5) * (.15 * fine);
      roughnessFactor = .74 - .51 * tile;
    }
    float head = 3.107 - vShopWorld.y;
    float cornice = 3.94 - vShopWorld.y;
    float occlusion = .39 * step(0.,head) * (1. - smoothstep(0.,.29,head));
    occlusion += .29 * step(0.,cornice) * (1. - smoothstep(0.,.16,cornice));
    diffuseColor.rgb *= dirt * mix(1., wear, .67) * (1. - occlusion);
    float spill = 1. - smoothstep(2.67, 4.38, vShopWorld.y);
    totalEmissiveRadiance += shopNight * spill * (.123 - .072 * vShopNormal.y)
      * vec3(1., .69, .43) * (diffuseColor.rgb + .033);
  }
  normal = normalize(normal + mat3(viewMatrix) * (shopT * shopBump.x + shopB * shopBump.y));
`

export function shopMaterial(texture: Texture, day: { value: number },
  photos?: ReturnType<typeof loadPhotos>, weather = new Vector2(),
  visibility: Float32Array = new Float32Array([1,1]), pixels = { value: 1 }) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .79 })
  material.name = 'Shops / physical street frontage'
  const slots = visibility.length / 2
  material.customProgramCacheKey = () => 'shops-surface-v3-' + slots
  material.onBeforeCompile = shader => {
    shader.uniforms.shopAtlas = { value: texture }
    shader.uniforms.shopRooms = { value: photos?.rooms ?? texture }
    shader.uniforms.shopFinish = { value: photos?.finish ?? texture }
    shader.uniforms.shopReady = { value: photos?.ready ?? new Vector2() }
    shader.uniforms.shopWeather = { value: weather }
    shader.uniforms.shopDay = day
    shader.uniforms.shopVisibility = { value: visibility }
    shader.uniforms.shopPixels = pixels
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        attribute vec4 shopFace;
        attribute vec4 shopLot;
        uniform vec2 shopVisibility[${slots}];
        uniform float shopPixels;
        ${varyings}
      `)
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        int code = int(shopFace.x);
        vec2 weight = shopVisibility[code >> 6];
        vShopMask = vec2((code & 32) == 0 ? weight.x : weight.y, .5 * shopPixels * projectionMatrix[2].x);
        vShopFace = vec4(float(code & 31), shopFace.yzw);
        vShopLot = shopLot;
        vShopUv = uv;
        vShopWorld = (modelMatrix * vec4(position, 1.)).xyz;
        vShopNormal = normalize(mat3(modelMatrix) * normal);
      `)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + varyings + helpers)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + mask)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + shade)
  }
  return material
}
