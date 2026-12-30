import { glass } from './glass'
import { cladding } from './cladding'
import { wall } from './wall'

export const surfaceFunctions = /* glsl */ `
// fBlock: level pitch, bay pitch, height, style + deterministic variation.
// fFace: surface kind, width, exposed boundaries, building base.
// fDamage: integrity, heat, section bottom/top relative to the building base.
varying vec2 fCoord;
flat in vec4 fBlock, fFace, fDamage, fUp;
uniform highp sampler2D fWeather, fGravel;
uniform highp sampler2DArray fStoneLayers;
uniform highp sampler2DArray fMasonry;
uniform float fSheets;
uniform float fDay, fClock;
uniform float fRegion;
uniform vec3 fSun;

struct Finish {
  vec3 color;
  vec3 emission;
  vec2 slope;
  float rough;
  float metal;
  float environment;
  float opening;
  vec3 room;
};

float fHash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float fCover(float distanceToEdge, float pixel) {
  return clamp(.5 + distanceToEdge / max(pixel, .0001), 0., 1.);
}

float fLine(float distanceToCenter, float halfWidth, float pixel) {
  return min(fCover(halfWidth - abs(distanceToCenter), pixel), 2. * halfWidth / max(pixel, .0001));
}

float fRepeat(float p, float period, float width, float pixel) {
  float d = abs(fract(p / period + .5) - .5) * period;
  return mix(fLine(d, width, pixel), 2. * width / period, smoothstep(.28, .87, pixel / period));
}

vec4 fGrain(vec2 uv, vec2 scale, vec2 pixel) {
  vec2 footprint = pixel * scale;
  float lod = log2(max(1., 256. * max(footprint.x, footprint.y)));
  return textureLod(fWeather, uv * scale, lod) - .5;
}

vec3 fStone(int style, float key) {
  // Linear reflectances, before sun, hemisphere, PMREM and display conversion.
  vec3 pigment;
  if (style == 0) pigment = mix(vec3(.089,.132,.161), vec3(.24,.282,.31), key);
  else if (style == 1) pigment = mix(vec3(.35,.292,.218), vec3(.64,.582,.467), key);
  else if (style == 2) pigment = mix(vec3(.152,.066,.046), vec3(.394,.195,.117), key);
  else if (style == 3) pigment = mix(vec3(.233,.234,.224), vec3(.557,.54,.498), key);
  else if (style == 4) pigment = mix(vec3(.055,.063,.075), vec3(.14,.117,.097), key);
  else if (style == 5) pigment = mix(vec3(.31,.206,.129), vec3(.54,.471,.385), key);
  else pigment = mix(vec3(.178,.193,.197), vec3(.408,.399,.343), key);
  return pigment * mix(.88, 1.09, fract(key * 31.62));
}

${glass}
${cladding}
${wall}

void fDeck(inout Finish finish, vec2 p, vec2 aa, int face, float seed, vec4 detail, float weather) {
  float kind = fract(seed * 21.73);
  if (face == 1) {
    // Bituminous roll roofing, silver mineral membrane or precast ballast pavers.
    bool tiles = kind > .68;
    vec2 size = tiles ? vec2(1.24, 1.24) : vec2(1.14, 8.3);
    p += seed * 14.2;
    p.y += tiles ? .0 : floor(p.x / size.x) * 1.74;
    float mat = fHash(floor(p / size));
    vec2 local = fract(p / size);
    float seam = max(fRepeat(p.x, size.x, .013, aa.x), fRepeat(p.y, size.y, .014, aa.y));
    float lip = fRepeat(p.x - .026, size.x, .017, aa.x);
    float nearField = 1. - smoothstep(.3, 1.1, max(aa.x,aa.y));
    vec3 membrane = mix(vec3(.103,.107,.111), vec3(.41,.42,.417), kind);
    vec3 paver = mix(vec3(.303,.274,.238), vec3(.516,.494,.459), seed);
    vec3 color = tiles ? paver : membrane;
    float pool = smoothstep(.087, .34, weather + detail.x * .27);
    float edge = clamp(.14 - min(local.x, local.y), .0, .14) * nearField;
    color *= 1. + (mat - .5) * .16 * nearField + .64 * detail.a + .36 * detail.x
            - .46 * seam + .12 * lip - edge - pool * .28;
    vec3 sheet=texture(fStoneLayers,vec3(p/(29.+seed*16.),0.)).rgb;
    vec3 substrate=mix(vec3(.35,.36,.38),vec3(1.11,1.08,1.01),kind);
    finish.color = mix(color,sheet*substrate,fSheets*.88)*(.89+weather*.57);
    finish.rough = clamp(.82 - pool * .32 + detail.x * .21, .34, .94);
    finish.slope = detail.yz * .46 + vec2(lip - seam, seam * .5) * .21;
  } else if (face == 4) {
    float seam = max(fRepeat(p.x, 2.2, .021, aa.x), fRepeat(p.y, 1.1, .015, aa.y));
    finish.color = vec3(.24,.231,.213) * (.75 + .32 * detail.x - .31 * seam);
  } else {
    // Spalled slab caps, column pads and a broken reinforcement grid.
    vec2 q = p + vec2(weather, detail.x) * .19;
    vec2 modGrid = abs(fract(p / 5.8 + .5) - .5) * 5.8;
    float pad = fCover(.36 - max(modGrid.x,modGrid.y), max(aa.x,aa.y));
    float grid = max(fRepeat(q.x, .31, .012, aa.x), fRepeat(q.y, .31, .012, aa.y));
    float spall = smoothstep(.01,.23,weather + .57 * detail.x);
    float beam = max(fRepeat(p.x,5.8,.18,aa.x),fRepeat(p.y,5.8,.18,aa.y));
    vec3 rubble = vec3(.175,.156,.134) * (.91 + .63 * detail.a + .31 * beam + pad * .5);
    finish.color = mix(rubble, mix(vec3(.042,.039,.034), vec3(.155,.091,.047), grid), spall);
    finish.slope = detail.yz * (.37 + spall * .42);
    finish.rough = .87;
    vec3 broken=texture(fStoneLayers,vec3(p*.13,1.)).rgb;
    finish.color=mix(finish.color,broken*(.32+.24*beam),.78);
    finish.slope+=(texture(fGravel,p*.13).rg-.5)*.84;
    finish.metal = grid * spall;
  }
}

void fTrim(inout Finish finish, vec2 p, vec2 aa, int face, int style, float seed, vec4 detail) {
  vec3 color = fStone(style, seed);
  if (style == 2) color = mix(color, vec3(.445,.39,.313), .62);
  if (face == 5) {
    float rolled = fLine(p.y - .79, .045, aa.y) + .75 * fLine(p.y - .37, .035, aa.y);
    float dentils = fRepeat(p.x, .35, .065, aa.x) * fLine(p.y - .55, .136, aa.y);
    float seam = fRepeat(p.x, 1.36, .012, aa.x);
    color *= .83 + .24 * step(.84,p.y) - .32 * rolled - .39 * dentils - .36 * seam;
    finish.slope.y = .34 * (fLine(p.y - .87, .046, aa.y) - rolled);
  } else if (face == 6) {
    color *= 1.06 - .3 * fRepeat(p.x, 1.36, .014, aa.x);
  } else {
    color = mix(vec3(.342,.336,.294), vec3(.49,.504,.487), seed);
    float ribs = fRepeat(p.y, .082, .025, aa.y) * fLine(p.y - .5,.34,aa.y);
    if (face == 7) {
      vec2 d = vec2(p.x - .238, (p.y - .5) * .44);
      float outer = fCover(.184 - length(d),aa.x);
      float rotor = fCover(.149 - length(d),aa.x) - fCover(.035 - length(d),aa.x);
      color *= 1. - .29 * outer - rotor * (.58 - .22 * ribs)
                  - fLine(p.x - .59,.125,aa.x) * ribs * .74;
      color *= 1. - .65 * fLine(p.y - .084,.024,aa.y);
    } else {
      color *= 1. - .46 * ribs * fLine(p.x - .23,.148,aa.x);
    }
    finish.rough = .48;
  }
  finish.color = color * (1. + .24 * detail.x + .094 * detail.a);
}

// Distant sections and intricate plans use the existing cut hull. Resolve
// the same floor rhythm and broken patches even outside the geometry pool.
void fRuin(inout Finish finish, vec2 p, vec2 aa, float weather, vec4 detail, int face) {
  float heat=clamp(fDamage.y,0.,1.);
  float stain=fGrain(p+fDamage.z,vec2(.066),aa).r+.61*detail.r+.24*heat;
  float soot=smoothstep(-.16,.27,stain);
  vec3 concrete=vec3(.126,.114,.095)+texture(fStoneLayers,vec3(p*.137,1.)).rgb*.67;
  if(face==0){
    float h=max(.6,fDamage.w-fDamage.z);
    float pitch=h/clamp(floor(h/fBlock.x+.5),1.,3.);
    float y=p.y-fDamage.z+weather*.47+detail.x*.24;
    float x=p.x+weather*.52+detail.y*.18;
    vec2 cell=floor(vec2(x/3.3,y/pitch));
    float chip=fHash(cell);
    float slab=fRepeat(y,pitch,.106*pitch,aa.y);
    float pillar=fRepeat(x,6.6,.22,aa.x);
    float skin=smoothstep(.36,.75,chip+.23*stain);
    float rod=fRepeat(x+.16*y,1.37,.058,aa.x);
    vec3 dark=mix(vec3(.013,.014,.016),vec3(.149,.083,.041),rod);
    vec3 glass=mix(vec3(.055,.081,.094),vec3(.164,.181,.183),chip);
    finish.color=mix(mix(dark,glass,skin),concrete,max(slab,pillar));
    finish.opening=(1.-skin)*(1.-max(slab,pillar));
  }else{
    float line=abs(stain+.23*weather);
    float crack=fLine(line,.014,max(.004,fwidth(line)));
    finish.color=concrete*(1.-crack*.78);
  }
  finish.color*=.97-.69*soot;
  finish.slope=detail.yz*.43+(texture(fGravel,p*.137).rg-.5)*.64;
  finish.rough=.87;
  finish.environment=.45;
  float ember=smoothstep(.23,.53,stain+.22*detail.a);
  finish.emission=vec3(1.2,.117,.012)*heat*ember*(.14+.86*finish.opening);
}

// Keep lap seams, repairs and streaks on the roof's own axes, even on
// an unphotographed roof or a slab separating from its neighbours.
void fRoofWear(inout Finish finish, vec2 p, vec2 aa, float weather, vec4 detail) {
  float key=fract(fBlock.w);
  float grade=fract(key*19.36);
  vec2 size=vec2(1.86+grade,8.7+key*4.);
  vec2 deck=p+vec2(key*96.,grade*13.);
  deck.y+=floor(deck.x/size.x)*2.67;
  float coat=fHash(floor(deck/size)+key);
  float repair=smoothstep(.87,.935,coat);
  float seam=max(fRepeat(deck.x,size.x,.031,aa.x),fRepeat(deck.y,size.y,.056,aa.y));
  float sealed=fRepeat(deck.x+.08,size.x*4.,.079,aa.x);
  float resolved=1.-smoothstep(.23,.94,max(aa.x/size.x,aa.y/size.y));
  float wear=clamp(.63*weather+.39*detail.x,-.26,.21);
  float asphalt=mix(.61,1.,smoothstep(.1,.63,grade));
  finish.color*=asphalt*(.94+wear+resolved*((coat-.5)*.19-repair*.37-seam*.5)-sealed*.29);
  finish.rough=clamp(finish.rough+resolved*(.11*seam-.16*repair),.27,.96);
}

void fBurn(inout Finish finish, vec2 p, vec2 aa, float weather, vec4 detail, int face) {
  // The survey shader injects its aerial colour immediately before fBurn.
  // Restore the membrane detail on top of that colour and beneath any soot.
  if(face==1)fRoofWear(finish,p,aa,weather,detail);
  float loss = clamp(1. - fDamage.x,.0,1.);
  float heat = clamp(fDamage.y,.0,1.);
  if (face == 0 && fFace.z > .5) {
    int exposed = int(fFace.z);
    float bottom = (exposed & 1) != 0 ? p.y - fDamage.z : 999.;
    float top = (exposed & 2) != 0 ? fDamage.w - p.y : 999.;
    float d = min(bottom,top);
    vec2 fracGrid = floor(p * vec2(2.7, 4.6));
    float bite = fHash(fracGrid) * .52 + weather * .67 + detail.x * .46;
    float broken = fCover(1.25 + bite - d, aa.y);
    if (broken > .0) {
      float columns = fRepeat(p.x, 4.62, .18, aa.x);
      float edge = fCover(.29 + .24 * bite - d, aa.y);
      float rods = fRepeat(p.x + d * .24, .71, .021, aa.x);
      vec3 slab = vec3(.24,.217,.183) * (.76 + detail.a * .83 + bite * .37);
      vec3 exposedSteel = mix(vec3(.024,.022,.019),vec3(.175,.089,.046), rods);
      finish.color = mix(finish.color, mix(exposedSteel,slab,max(edge, columns)), broken);
      finish.emission *= 1. - broken;
      finish.opening = mix(finish.opening, .47 * (1. - max(edge, columns)), broken);
      finish.slope = mix(finish.slope, detail.yz * .66, broken);
      finish.color=mix(finish.color,texture(fStoneLayers,vec3(p*.119,1.)).rgb*.47,.56*broken);
      finish.rough = mix(finish.rough, .82, broken);
      finish.metal *= 1. - broken;
    }
  }
  if (heat + loss <= .003) return;
  float field = fGrain(p, vec2(.116,.048), aa).r;
  float charcoal = smoothstep(.08,.92, loss * .78 + heat + .22 * detail.r + field * 1.33 + weather);
  float soot = charcoal * min(1., (loss + heat) * 4.);
  finish.color = mix(finish.color, vec3(.041,.038,.035) * (1. + .53 * detail.a), .79 * soot);
  finish.rough = mix(finish.rough,.91,soot);
  finish.metal *= 1. - soot;
  finish.environment *= 1. - .7 * soot;
  finish.emission *= 1. - soot;
  if (heat > .08) {
    // Light the room behind the reveals. Advect the fuel and the colder
    // ceiling layer independently. A narrow band of incandescent gas curls
    // around the fuel with a cooler, smoky centre and cooler jambs.
    float ember = smoothstep(.39,.62,field + .43 * weather + .27 * detail.a) * soot;
    float pulse = .86 + .14 * sin(fClock * 9. + field * 18. + fDamage.z);
    finish.emission += vec3(.31,.033,.001) * ember * heat * pulse;
    if(face==0 && finish.opening>.003) {
      vec2 pane=finish.room.xy;
      float seed=finish.room.z;
      float clock=fClock*(.88+.23*seed)+seed*15.71;
      vec2 base=p+vec2(.31*seed,17.4*seed);
      float vent=smoothstep(.04,.52,.74*heat-.73+.79*seed+.34*field);
      float lean=.13*sin(clock*3.1+pane.y*4.+seed*13.);
      float roll=fGrain(base+vec2(lean,-clock*1.21),vec2(.176,.095),aa).r;
      float rope=fGrain(base+vec2(.44*roll+lean*.62,-clock*1.74),vec2(.41,.166),aa).r;
      float air=fGrain(base+vec2(.071*rope+.27*roll,-clock*2.15),vec2(.83,.41),aa).r;
      float height=pane.y+.5;
      float jamb=smoothstep(.22,.53,abs(pane.x)+.12*roll);
      float smoke=smoothstep(.38,1.02,height-.46*roll+.16*rope);
      float feed=.456*heat+.235*vent+.35*field+.76*roll+.60*rope+.41*air;
      float fuel=feed-.23*height-.17*smoke-.24*jamb;
      float plume=smoothstep(.25,.77,fuel);
      float sheet=smoothstep(.395,.79,fuel)*(.65+.31*sin(11.*feed+6.*air)+.17*rope);
      float flicker=.83+.11*sin(8.3*clock+4.*roll)+.06*cos(13.2*clock+9.*rope);
      vec3 light=vec3(.062,.012,.005)*(.29+.51*vent)*(1.-.75*smoke);
      light+=vec3(1.72,.192,.009)*plume*(.31+.63*vent);
      light+=vec3(4.31,1.61,.326)*sheet*(.31+.69*vent);
      light+=vec3(.21,.032,.004)*max(.0,feed-.16)*(.18+.68*vent);
      finish.emission+=light*finish.opening*heat*flicker;
    }
  }
}
`

export const surfaceLighting = /* glsl */ `
  int fKind = int(fFace.x);
  int fStyle = int(floor(fBlock.w));
  float fSeed = fract(fBlock.w);
  vec2 fFootprint = max(fwidth(fCoord), vec2(.001));
  vec2 fNoiseCoord = fCoord + vec2(fUp.w, fSeed * 24.);
  vec4 fDetail = fGrain(fNoiseCoord, vec2(.231), fFootprint);
  float fBlotch = fGrain(fNoiseCoord, vec2(.027), fFootprint).r;
  vec3 fU = normalize(fUp.xyz);
  vec3 fT = normalize(cross(normal, fU));
  Finish fFinish = Finish(vec3(.3),vec3(.0),vec2(.0),.74,.0,1.,.0,vec3(.0));
  vec3 fWorldNormal=normalize((vec4(normal,0.)*viewMatrix).xyz);
  vec3 fWorldView=(vec4(vViewPosition,0.)*viewMatrix).xyz;
  vec3 fWorldPos=cameraPosition-fWorldView;
  float fVisibility=fShelter(fWorldPos,fWorldNormal);
  int fBits=int(fFace.z);
  bool fRuined=(fBits & 8)!=0 || ((fBits & 3)!=0 && fDamage.x<=.23);
  if (fRuined) {
    fRuin(fFinish,fCoord,fFootprint,fBlotch,fDetail,fKind);
  } else if (fKind == 0) {
    vec3 fEye = normalize(vViewPosition);
    vec3 fRay = vec3(dot(fT, fEye), dot(fU, fEye), max(.001, dot(normal, fEye)));
    vec3 fLight = mat3(viewMatrix) * fSun;
    vec3 fLocalLight = vec3(dot(fT,fLight),dot(fU,fLight),dot(normal,fLight));
    if(fSheets<.5)fWall(fFinish, fCoord, fFootprint, fRay, fLocalLight, fStyle, fSeed, fDetail, fBlotch);
    else fArchitectural(fFinish, fCoord, fFootprint, fWorldPos,fWorldNormal,normalize(fWorldView),
                      fRay,fLocalLight,fStyle,fSeed,fVisibility,fBlotch);
  } else if (fKind <= 4) {
    fDeck(fFinish, fCoord, fFootprint, fKind, fSeed, fDetail, fBlotch);
    // FACADE_ROOF · aerial colour can be applied to fKind == 1 here.
  } else {
    fTrim(fFinish, fCoord, fFootprint, fKind, fStyle, fSeed, fDetail);
  }
  if(!fRuined) {
    // Keep the survey layer's insertion point on undamaged roofs.
    fBurn(fFinish, fCoord, fFootprint, fBlotch, fDetail, fKind);
  }
  diffuseColor.rgb = max(vec3(.001),fFinish.color);
  totalEmissiveRadiance = fFinish.emission;
  roughnessFactor = fFinish.rough;
  metalnessFactor = fFinish.metal;
  normal = normalize(normal + fFinish.slope.x * fT + fFinish.slope.y * fU);
`
