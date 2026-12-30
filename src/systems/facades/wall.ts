export const wall = /* glsl */ `
float fOpening(vec2 q, vec2 halfPane, vec2 aa, float arch) {
  float s = clamp(q.x / halfPane.x, -1., 1.);
  float top = halfPane.y - arch * s * s;
  return fCover(halfPane.x - abs(q.x), aa.x) * fCover(top - q.y, aa.y)
       * fCover(q.y + halfPane.y, aa.y);
}

void fMasonryFinish(inout Finish finish, vec2 p, vec2 aa, int style, vec4 detail, float seed) {
  bool brick = style == 2 || (style == 5 && seed < .46);
  vec2 size = brick ? vec2(.223, .083) : vec2(1.27, .61);
  if (style == 3) size = vec2(2.38, 1.19);
  if (style == 6) size = vec2(1.12, 3.45);
  float row = floor(p.y / size.y);
  vec2 uv = p + vec2(style == 3 || style == 6 ? 0. : mod(row, 2.) * size.x * .5, 0.);
  vec2 tile = floor(uv / size);
  vec2 d = (fract(uv / size + .5) - .5) * size;
  float w = brick ? .005 : .009;
  vec2 relief = vec2(fLine(d.x, w, aa.x), fLine(d.y, w, aa.y));
  float contrast = 1. - smoothstep(.35,1.22,max(aa.x / size.x, aa.y / size.y));
  float tint = (fHash(tile + seed) - .5) * contrast;
  float joint = max(relief.x, relief.y) * contrast;
  finish.color *= 1. + tint * (brick ? .45 : .13);
  if (brick) {
    finish.color *= vec3(1. + tint * .1, 1. - tint * .21, 1. - tint * .23);
    finish.color = mix(finish.color, vec3(.273,.223,.164), joint * .86);
    finish.rough = .86;
  } else {
    finish.color *= 1. - joint * .4;
    if (style == 3) {
      vec2 tie = abs(d) - vec2(.186,.14);
      finish.color *= 1. - .63 * fLine(length(tie), .016,max(aa.x,aa.y)) * contrast;
    }
    if (style == 6) {
      float rib = fRepeat(p.x, .107,.018,aa.x);
      finish.color *= 1. - .24 * rib;
      finish.slope.x += (fRepeat(p.x - .023, .107,.015,aa.x) - rib) * .23;
      finish.rough = .59;
    }
  }
  finish.slope += sign(d) * relief * contrast * .26;
  finish.slope += detail.yz * (brick ? .29 : .18);
}

// Recesses, trim and coursing share the exact opening used by the glass.
// This keeps the lintels, piers and shadows aligned even on irregular lots.
void fSurround(inout Finish finish, vec2 p, vec2 q, vec2 size, vec2 h, float arch,
               vec2 aa, int style, float seed, float runoff, float roofDistance) {
  float dx = abs(q.x) - h.x;
  float dy = q.y - h.y + arch * pow2(clamp(q.x / h.x, -1., 1.));
  float width = fCover(.153 - dx, aa.x);
  float sill = fLine(q.y + h.y + .075, .072, aa.y) * width;
  float shadow = fLine(q.y + h.y + .205, .081, aa.y) * width;
  float side = fLine(dx - .053,.058,aa.x) * fCover(h.y + .12 - abs(q.y),aa.y);
  float head = fLine(dy - .109, .112, aa.y) * width;
  float wash = width * fCover(-q.y - h.y, aa.y) * runoff;
  vec3 trim = mix(vec3(.324,.283,.219), vec3(.62,.568,.451), seed);
  if (style == 2 || style == 5) {
    // Brick soldier course above each window. The mortar fans out at the crown.
    float soldier = fRepeat(q.x / (1. + arch * clamp(dy,0.,.24)), .089,.005,aa.x);
    vec3 soldierColor = finish.color * (1.14 - .3 * soldier);
    if (style == 5 && seed > .44) soldierColor = trim;
    finish.color = mix(finish.color,soldierColor,head);
    finish.color = mix(finish.color,trim,sill);
    finish.color *= 1. - .24 * side - .33 * shadow - .36 * wash;
    if (style == 2 && seed > .52) {
      float key = head * fLine(q.x,.092,aa.x);
      finish.color = mix(finish.color, trim, key);
    }
    finish.slope.y += sill * .23 - shadow * .08;
  } else if (style == 1) {
    float flute = fRepeat(q.x - .5 * size.x, .174, .021,aa.x) * fCover(dx - .21, aa.x);
    float cornice = fLine(dy - .23,.046,aa.y) * fCover(.24 - dx,aa.x);
    float belt = fRepeat(p.y, size.y * 4.,.13,aa.y);
    finish.color *= 1. + .13 * head - .24 * flute - .21 * side - .31 * shadow - .33 * wash;
    finish.color = mix(finish.color, trim * 1.17, max(belt, max(sill,cornice)));
    finish.slope += vec2(.17 * sign(q.x) * (side - flute), .29 * (sill + cornice) - .2 * head);
  } else {
    float reveal = fLine(dx - .092,.093,aa.x);
    float spandrel = fRepeat(p.y,size.y,.26,aa.y);
    finish.color *= 1. + .146 * spandrel - .23 * reveal - .28 * shadow - .27 * wash;
    finish.slope.x += .21 * sign(q.x) * reveal;
  }
  finish.color *= 1. - .32 * fCover(.89 - roofDistance,aa.y);
}

// The larger architectural rhythms survive the loss of individual window detail.
void fStructure(inout Finish finish, vec2 p, vec2 size, vec2 aa, int style, float seed,
                float top, vec3 stone, float facing) {
  float side = min(p.x, fFace.y - p.x);
  if (style == 0 || style == 4) {
    float pitch = size.x * (3. + floor(seed * 4.));
    float ribWidth = style == 4 ? .165 : mix(.072, .218, seed);
    float ribs = max(fRepeat(p.x, pitch, ribWidth, aa.x), fCover(.195 - side,aa.x));
    float head = fCover(.39 - top, aa.y);
    float band = fRepeat(p.y, size.y, .082, aa.y);
    float plant = 0.;
    if (fBlock.z > 46.) {
      float vents = (18. + floor(seed * 7.)) * size.y;
      plant = fRepeat(top - .54 * size.y, vents, size.y * .48, aa.y);
      plant *= step(.155, seed);
    }
    float blades = fRepeat(p.y, .228,.05,aa.y);
    float dark = max(.45 * band, plant);
    finish.color = mix(finish.color, stone * (.46 + .42 * blades), dark);
    finish.rough = mix(finish.rough, .56, dark);
    float frame = max(ribs, head);
    vec3 trim = style == 4 ? vec3(.17,.145,.118) : mix(vec3(.115,.14,.16),vec3(.52,.534,.50),seed);
    finish.color = mix(finish.color, trim, frame);
    finish.emission *= (1. - frame) * (1. - dark);
    finish.metal = mix(finish.metal,.67,frame);
    finish.slope.x += ribs * facing * .27;
  } else if (style == 1 || style == 3) {
    float pitch = size.x * (2. + floor(seed * 3.));
    float w = style == 1 ? .31 : .145;
    float piers = max(fRepeat(p.x,pitch,w,aa.x), fCover(w - side,aa.x));
    float belt = fRepeat(p.y, size.y * (4. + floor(seed * 3.)), .24, aa.y);
    float cap = fCover(.65 - top, aa.y);
    float highlight = max(piers,max(belt,cap));
    float shadow = fRepeat(p.x + w * facing,pitch,.115,aa.x);
    finish.color = mix(finish.color, stone * 1.075, .68 * highlight);
    finish.color *= 1. - .24 * shadow;
    finish.emission *= 1. - .85 * highlight;
  }
}

void fWall(inout Finish finish, vec2 p, vec2 aa, vec3 ray, vec3 light, int style,
           float seed, vec4 detail, float weather) {
  bool curtain = style == 0 || style == 4;
  bool home = style == 2 || style == 5;
  bool factory = style == 6;
  float width = max(fFace.y, .03125);
  float roofDistance = fBlock.z - p.y;
  float key = seed * 211.7 + fUp.w;
  vec2 size = vec2(width / max(1.,floor(width / fBlock.y + .5)),fBlock.x);
  vec2 cell = floor(p / size);
  vec2 local = (fract(p / size) - .5) * size;
  vec2 q = local;
  vec2 h = size * vec2(.285, .311);
  float arch = 0.;
  float depth = .166;
  float mullion = .026;
  float pixel = max(aa.x, aa.y);
  float fine = 1. - smoothstep(.093,.48,pixel);
  float resolved = 1. - smoothstep(.36,1.11,max(aa.x / size.x,aa.y / size.y));
  vec3 base = fStone(style, seed);
  float ground = smoothstep(-2.,min(72.,fBlock.z + 7.),p.y + fFace.w);
  float occlusion = .61 + .39 * ground;
  finish.color = base;
  if (curtain) {
    // Clear vision glazing above recessed opaque spandrel panels.
    depth = .046;
    h = vec2(max(.005, .5 * size.x - (style == 4 ? .095 : .043)),
             size.y * (style == 4 ? .325 : .398));
    q.y -= size.y * .036;
    mullion = .019;
    finish.rough = .43;
    finish.metal = .73;
  } else if (style == 1) {
    h.x = size.x * (.248 + seed * .05);
    if (seed > .62 && (cell.y <= 1. || roofDistance < size.y)) arch = .31;
    depth = .24;
  } else if (home) {
    h = size * (style == 2 ? vec2(.242,.307) : vec2(.328,.297));
    arch = style == 2 && seed < .68 ? .163 : 0.;
    q.y -= size.y * .033;
  } else if (style == 3) {
    h = size * vec2(.437,.317);
    depth = .235;
  } else if (factory) {
    h = size * vec2(.42,.235);
    q.y -= .08 * size.y;
  }
  // Areas smaller than a window resolve to the weighted facade rather than
  // flickering between one bright apartment and the surrounding masonry.
  vec2 axis = 1. - smoothstep(vec2(.34),vec2(.96),aa / size);
  vec2 cellArea = mix(2. * h / size, vec2(fLine(q.x,h.x,aa.x),fLine(q.y,h.y,aa.y)),axis);
  float coverage = cellArea.x * cellArea.y * step(1.18, width);
  float groupWidth = curtain ? 2. + floor(seed * 3.) : 1.;
  vec3 group = fRandom3(vec2(floor(cell.x / groupWidth),cell.y) + vec2(key,seed * 67.14));
  float occupancy = fract(seed * 13.37);
  float floorUse = fHash(vec2(cell.y, seed * 99.18));
  float evening = home ? .41 + occupancy * .23 : .19 + occupancy * .31;
  evening *= mix(.64, 1.27, floorUse);
  float reflectY = p.y + fFace.w - ray.y * 107. / max(.28,ray.z);
  float sky = smoothstep(3.,146.,reflectY);
  vec3 tint = mix(vec3(.47,.719,.88), vec3(.79,.918,.906),seed);
  if (style == 4) tint *= vec3(.86,.81,.73);
  vec3 glassMean = mix(vec3(.074,.082,.096), vec3(.143,.168,.182), sky) * tint;
  vec3 spandrel = curtain ? base * .52 : base;
  float blinds = (group.x - .5) * axis.y * (1. - smoothstep(.4,1.,aa.x/(size.x*groupWidth)));
  vec3 averageWall = mix(spandrel * occlusion, glassMean * (1. + .48 * blinds), coverage);
  vec3 averageLight = vec3(.56,.36,.19) * (1. - fDay) * (1. + 1.36 * blinds)
                    * mix(home ? .52 : .34, evening, axis.y);
  averageLight += vec3(.15,.18,.21) * tint * (.12 + .46 * sky) * fDay;
  averageLight *= coverage;
  if (resolved < .001) {
    finish.color = averageWall;
    finish.emission = averageLight;
    finish.rough = .66 - coverage * .32;
    finish.metal = curtain ? .24 : .0;
    fStructure(finish,p,size,aa,style,seed,roofDistance,base,sign(light.x));
    return;
  }

  float rain = fGrain(p + key,vec2(.41,.021),aa).x;
  float runoff = smoothstep(-.064,.29,rain + .26 * detail.x)
               * (.36 + .64 * fHash(cell + key));
  float streak = (1. - smoothstep(.0,2.38,roofDistance)) * .35 + .23;
  float grime = runoff * streak;
  finish.color *= 1. + detail.x * .31 + detail.a * .14 + weather * .26 - grime * .48;
  if (!curtain) {
    #ifdef FACADE_HIGH
      if (pixel < 1.3) fMasonryFinish(finish,p,aa,style,detail,seed);
    #else
      if (pixel < .16) fMasonryFinish(finish,p,aa,style,detail,seed);
    #endif
  }

  float openMask = 0.;
  if (width >= 1.18) {
    if (curtain) {
      float fin = fLine(abs(local.x) - size.x * .5, style == 4 ? .062 : .031,aa.x);
      float thin = fRepeat(p.y, size.y,.043,aa.y);
      float brace = fRepeat(p.x, size.x * 4.,.126,aa.x) * step(.47,seed);
      finish.color *= .69 + .19 * step(.0,local.y) - .24 * thin;
      vec3 alloy = style == 4 ? vec3(.18,.157,.139) : vec3(.394,.414,.419);
      finish.color = mix(finish.color,alloy * (.66 + .21 * sign(q.x)),max(fin,.67 * brace));
      finish.slope.x = sign(q.x) * (fin * .38 + brace * .21);
    } else {
      fSurround(finish,p,q,size,h,arch,aa,style,seed,runoff,roofDistance);
    }

    float opening = fOpening(q,h,aa,arch);
    if (opening > .0) {
      vec2 back = q - depth * ray.xy / max(ray.z,.113);
      vec2 inner = max(h - vec2(.052,.061),vec2(.023));
      float recess = fOpening(back,h,aa,arch);
      float jamb = opening * (1. - recess);
      finish.color *= 1. - .57 * jamb;
      finish.slope += .36 * jamb * sign(q);
      float rim = fOpening(back,inner,aa,arch);
      float bars = 0.;
      if (factory) {
        bars = max(fRepeat(back.x,inner.x * .5,.023,aa.x),
                   fRepeat(back.y,inner.y * .6667,.022,aa.y));
      } else if (curtain) {
        bars = fLine(back.y - .65 * h.y,.019,aa.y) * step(.65, seed);
      } else if (style == 5) {
        bars = max(fLine(abs(back.x) - .36 * h.x,.036,aa.x), fLine(back.y + .18,.021,aa.y));
      } else {
        bars = max(fLine(back.x,mullion,aa.x),fLine(back.y - (home ? .014 : .46) * h.y,.031,aa.y));
        if (style == 3) bars = max(bars, fLine(abs(back.x) - .5 * h.x,.023,aa.x));
      }
      float surround = opening * recess;
      float frame = surround * (1. - rim * (1. - bars));
      openMask = surround * rim * (1. - bars);
      vec3 frameColor = home && seed > .59 ? vec3(.418,.401,.354) : vec3(.051,.059,.062);
      if (curtain && style == 0) frameColor = vec3(.185,.209,.224);
      finish.color = mix(finish.color,frameColor * (.8 + .21 * sign(back.x)),frame);
      finish.metal = mix(finish.metal, .61, frame);
      finish.rough = mix(finish.rough, .49, frame);
      if (openMask > .0) {
        vec3 r = fRandom3(cell + vec2(key,seed * 67.14));
        float loss = max(1. - fDamage.x, smoothstep(.23,.89,fDamage.y));
        vec2 pane = back / (2. * inner);
        float glint;
        float shards = fShards(pane,r,aa / (2. * inner),loss,glint);
        float whole = 1. - shards;
        float occupied = mix(evening, .041 + .061 * occupancy, fDay);
        float lit = step(1. - occupied, group.y) * (1. - smoothstep(.14,.68,loss));
        lit *= 1. - smoothstep(.29,.63,fDamage.y);
        vec3 fixtures = vec3(r.yx, mix(r.z, group.z, curtain ? .83 : .0));
        vec3 room = fInterior(pane, 2. * inner, ray, fixtures, lit, fine, aa, home, fDay);
        float city, incidence;
        vec3 reflected = fReflection(ray,vec2(p.x,p.y + fFace.w), key,pixel,r,fDay,city,incidence);
        float fresnel = .18 + .64 * pow2(1. - incidence);
        float recessLight = fOpening(back + depth * light.xy / max(.19,light.z),h,aa,arch);
        float shade = mix(1., .64 + .36 * recessLight, smoothstep(.0,.25,light.z));
        float glow = max(0., dot(vec3(-ray.xy,ray.z),light));
        float flash = smoothstep(.997,.99998,glow) * shade * fine * fDay;
        vec3 reflectedLight = reflected * tint * fresnel * (curtain ? 1.28 : .87);
        vec3 interior = room * (1. - fresnel) * (1. - .66 * shards);
        vec3 glassColor = mix(vec3(.012,.022,.031),vec3(.053,.097,.124),r.x) * tint * shade;
        vec3 cavity = vec3(.012,.013,.014) * (.82 + .47 * r.z);
        finish.color = mix(finish.color,mix(cavity,glassColor,whole),openMask);
        finish.emission += (interior + whole * reflectedLight
          + vec3(1.,.827,.59) * flash * whole * .13 + vec3(.43,.52,.56) * glint * fDay) * openMask;
        finish.room=vec3(pane,r.z);
        finish.opening = openMask * (.13 + .87 * shards) * (.24 + .76 * r.z);
        finish.metal = mix(finish.metal,0.,openMask);
        float rough = .177 + .085 * r.x + .077 * city + .088 * grime + .093 * (1. - fine);
        finish.rough = mix(finish.rough,mix(.87,rough,whole),openMask);
        finish.environment = mix(1.,(.33 + .67 * whole) * (1. - .74 * city), openMask);
        vec2 bend = (r.xy - .5) * .017 + pane * abs(pane) * .021;
        finish.slope = mix(finish.slope, bend * whole + detail.yz * .13 * shards,openMask);
      }
    }
  }
  // A dark plinth remains visible below shop thresholds. A continuous deeper
  // cornice and service joints read at a longer distance than individual bays.
  float plinth = fCover(.46 - p.y,aa.y) * step(fFace.w,.2);
  float edge = min(p.x,width - p.x);
  float joint = max(fLine(edge,.047,aa.x),fRepeat(p.y,size.y,.024,aa.y));
  float crown = fCover(.46 - roofDistance,aa.y);
  float baseShade = occlusion * (1. - .42 * plinth - .18 * joint);
  finish.color *= baseShade;
  finish.color = mix(finish.color,base * .81,crown);
  finish.color = mix(averageWall,finish.color,resolved);
  finish.emission = mix(averageLight,finish.emission,resolved * (1. - crown));
  finish.rough = mix(.66 - coverage * .32,finish.rough,resolved);
  finish.slope *= resolved;
  finish.metal = mix(curtain ? .24 : .0,finish.metal,resolved);
  fStructure(finish,p,size,aa,style,seed,roofDistance,base,sign(light.x));
}
`
