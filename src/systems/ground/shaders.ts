// All dimensions in the linework are metres. The filtered box integral preserves thin
// strokes when they go subpixel. Nothing here needs a second pass, z bias or alpha test.
export const common = /* glsl */ `
varying vec2 gWorld;
varying vec2 gUV;
flat varying vec2 gCode;
uniform sampler2D gAggregate;
uniform sampler2D gWeather;
uniform sampler2D gMineral;
uniform sampler2D gSlopes;
uniform float gDay;
uniform float gStorm;
uniform float gTime;

float band(float d, float r, float px) {
  float inv = 1.0 / max(px, 0.0005);
  return clamp((r - d) * inv + 0.5, 0.0, 1.0)
       - clamp((-r - d) * inv + 0.5, 0.0, 1.0);
}
float repeatDist(float t, float pitch) { return abs(mod(t + pitch*0.5, pitch) - pitch*0.5); }
float lineTrain(float t, float pitch, float r, float px) {
  return mix(band(repeatDist(t,pitch),r,px), 2.0*r/pitch, smoothstep(pitch*.43,pitch,px));
}
float groundHash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// Convert the screen-space change of a height in metres to a slope in world XZ.
vec2 profileSlope(float height) {
  vec2 dx=dFdx(gWorld),dz=dFdy(gWorld);
  float det=dx.x*dz.y-dx.y*dz.x;
  return vec2(dFdx(height)*dz.y-dFdy(height)*dx.y,
    dFdy(height)*dx.x-dFdx(height)*dz.x)*sign(det)/max(abs(det),.00000005);
}

// A fractured run is continuous across triangles. Long deflections come from
// the substrate, short ones from the individual pieces of aggregate.
float fissure(float u,float k) {
  vec3 d=u*vec3(1.76,8.54,23.37);
  vec3 i=floor(d),p=fract(d);
  vec3 a=vec3(groundHash(vec2(i.x,k)),groundHash(vec2(i.y,k+.36)),groundHash(vec2(i.z,k+.67)));
  vec3 b=vec3(groundHash(vec2(i.x+1.,k)),groundHash(vec2(i.y+1.,k+.36)),groundHash(vec2(i.z+1.,k+.67)));
  return dot(mix(a,b,p)-.5,vec3(.221,.095,.047));
}

// A 480px tile plus a wrapped 16px gutter. Limit the footprint to the gutter
// and fade to the calibrated material colour before the mip chain merges tiles.
void readScan(vec2 uv, vec2 tile, vec2 gx, vec2 gy, out vec3 pigment, out vec3 slopes) {
  float footprint = max(length(gx),length(gy));
  float detail = 1.0-smoothstep(.038,.18,footprint);
  vec2 p = tile*.5 + .015625 + fract(uv)*.46875;
  float scale = .46875*min(1.,.031/max(.000001,footprint));
  pigment = (textureGrad(gMineral,p,gx*scale,gy*scale).rgb-.506)*detail;
#ifdef GROUND_LITE
  slopes = vec3(0.);
#else
  slopes = (textureGrad(gSlopes,p,gx*scale,gy*scale).rgb-vec3(.502,.502,.62))*detail;
#endif
}
`

export const waterFilm = /* glsl */ `
uniform sampler2D gFront,gDistrict;
uniform vec2 gOrigin,gCenter;
// The local distance field lets rainwater catch silhouettes even outside the
// view frustum. It never needs a reflection camera or a copy of the framebuffer.
vec3 skyline(vec3 ray,vec3 sky) {
#ifndef GROUND_LITE
  float t=.4;
  for(int i=0;i<8;i++){
    vec2 offset=ray.xz*t;
    vec2 sampleXZ=gWorld+offset;
    vec2 coord=(sampleXZ-gOrigin)/144.+.5;
    if(any(greaterThan(abs(coord-.5),vec2(.497))))break;
    vec4 hit=textureLod(gFront,coord,0.);
    float dist=hit.a*51.;
    float h=ray.y*t;
    if(dist<.46 && hit.r*255.>h){
      vec2 facade=vec2(dot(sampleXZ,vec2(.73,1.18))*.45+hit.b*28.,h*.277);
      vec2 panes=abs(fract(facade)-.5);
      float windowMask=(1.-smoothstep(.23,.36,panes.x))*(1.-smoothstep(.25,.39,panes.y));
      float lit=groundHash(floor(facade));
      float facing=groundHash(floor(vec2(hit.b*60.,hit.g*17.)));
      vec3 cladding=mix(vec3(.117,.143,.162),vec3(.248,.204,.162),smoothstep(.08,.31,hit.g));
      vec3 wall=cladding*(.52+.73*facing)*(.1+.90*gDay);
      vec3 glass=sky*(.11+.23*lit);
      glass+=vec3(.92,.48,.19)*smoothstep(.83,.94,lit)*(1.05-.91*gDay);
      return mix(mix(wall,glass,windowMask),sky,smoothstep(31.,54.,t));
    }
    t+=max(.75,dist*.9);
    if(t>54.)break;
  }
#endif
  return sky;
}
`

export const reflected = /* glsl */ `
if (pool > .006) {
  vec3 ray = normalize(vec3(gWorld.x-cameraPosition.x, max(.001,cameraPosition.y-.09), gWorld.y-cameraPosition.z));
  float fresnel=pow(clamp(1.-ray.y,0.,1.),4.);
  vec2 ripple=(age.rg-.5)*.029 + grain.gb*.009 - .0045;
#ifndef GROUND_LITE
  if (gStorm>.08) {
    vec2 cell=gWorld*2.35;
    float phase=fract(gTime*1.49+groundHash(floor(cell)));
    vec2 delta=fract(cell)-.5;
    float ring=length(delta)-phase*.46;
    ripple+=delta*gStorm*band(ring,.042,pixel*2.35)*(1.-phase)*.27;
  }
#endif
  ray=normalize(ray+vec3(ripple.x,ripple.y,ripple.x*.71));
  vec3 skyLight=mix(vec3(.024,.041,.084),vec3(.352,.48,.612),gDay);
  skyLight*=1.-.41*gStorm;
  vec3 glance=skyline(ray,skyLight);
  float film=pool*(.107+.62*fresnel);
  outgoingLight=mix(outgoingLight,glance,film);
}
`

export const surface = /* glsl */ `
vec3 grain = texture2D(gAggregate, gWorld * (1.0/2.6)).rgb;
vec3 age = texture2D(gWeather, gWorld * (1.0/12.4)).rgb;
vec2 district = texture2D(gWeather, mat2(.74,.67,-.67,.74)*gWorld*(1.0/68.7)).rg;
float moisture = smoothstep(.56,.86, .52*district.x + .34*age.r + .14*age.g);
float fleck = grain.r - .5;
float dirt = age.g - .5;
float broad = district.y - .5;
vec2 px = max(fwidth(gUV),vec2(.0005));
float pixel = max(px.x,px.y);
vec3 relief = vec3(grain.g-.5,0.0,grain.b-.5);
float gDistance = length(vec3(gWorld.x-cameraPosition.x,cameraPosition.y,gWorld.y-cameraPosition.z));
float gNear = 1.-smoothstep(21.,39.,gDistance);
float pool = 0.;
float contact=1.;
vec3 frontLight=vec3(0.);
// Two distance fields keep door light and the loss of
// visible sky attached to surviving walls in orbit and at walking height.
if(gDistance<267.){
  vec4 field=textureLod(gDistrict,(gWorld-gCenter)/720.+.5,0.);
  float gap=field.a*255.;
  float block=field.r*255.;
  float rangeWeight=1.-smoothstep(174.,267.,gDistance);
  #ifndef GROUND_LITE
    if(gNear>.001){
      vec4 precise=textureLod(gFront,(gWorld-gOrigin)/144.+.5,0.);
      gap=mix(gap,precise.a*51.,gNear);
      block=mix(block,precise.r*255.,gNear);
    }
  #endif
  float heightGain=smoothstep(2.,33.,block);
  float occlusion=.31*exp2(-gap*.98)+(.086+.119*heightGain)*exp2(-gap*.201);
  contact-=rangeWeight*occlusion;
  if(gDay<.69&&gap<22.){
    float glow=(1.-smoothstep(.18,.69,gDay))*smoothstep(2.,11.,block);
    float display=smoothstep(.31,.79,field.b);
    float warmth=.51+.36*sin(field.g*6.9+.25)+.063*district.x;
    vec3 bulb=mix(vec3(.838,.92,1.),vec3(1.,.56,.225),warmth);
    // Low, asymmetric pools of light around entrances and glazed arcades.
    float run=.54+.46*sin(gWorld.x*.733-gWorld.y*.448+field.g*5.);
    float shop=.37+.63*run*run;
    float scatter=exp2(-gap*.305)*(.46+.54*shop);
    scatter+=.48*exp2(-gap*.61)*shop;
    frontLight=bulb*(.092+.686*display)*scatter*glow*rangeWeight*(1.+.24*gStorm);
  }
}
// Low spots fill first. A broad mask sets the boundary while pores leave a
// broken edge. The frequency changes between world axes to avoid circular spots.
vec2 stain=texture2D(gWeather, mat2(.101,.027,-.039,.146)*gWorld).rg;
float catchment=.43*stain.r+.32*age.r+.18*district.x+.07*age.g+.046*fleck;
#ifdef EVANSTON_PAVING
float drySun=smoothstep(.04,.82,gDay)*(1.-.85*gStorm);
#endif
`

export const street = /* glsl */ `
float crossRoad = gUV.x;
float along = gUV.y;
float lateral = abs(crossRoad);
float halfWidth = gCode.x;
float curb = halfWidth - lateral;
float mode = gCode.y;
bool twoWay = mode == 2.0 || mode == 4.0;
bool freeway = mode > 2.5;
float lanes = twoWay ? (halfWidth >= 6.65 ? (halfWidth >= 10.3 ? 6.0 : 4.0) : 2.0)
                     : clamp(floor((2.0*halfWidth+.11)/3.43),1.0,5.0);
float lane = min((halfWidth*2.0-.72)/lanes,3.46);
float carriage = lane * lanes * .5;
float stripe = repeatDist(crossRoad + carriage, lane);
float laneX = mod(crossRoad + carriage, lane) - .5*lane;
float behind = along - gLimits.x;
float ahead = gLimits.y - along;
float clearDist = min(behind,ahead);
float room = gLimits.y - gLimits.x;
float openRoad = smoothstep(.25,1.5,clearDist);
float shoulder = (1.0 - smoothstep(.06,.96,curb))*openRoad;
float wet = clamp(.21 + moisture*.68 + shoulder*.39 + .58*gStorm,0.0,1.0);
float ironness=0.;

// Binder, tire polish, longitudinal run-off and the oxidised centre of each lane.
vec2 repairUV=vec2(crossRoad/14.0,along/48.0) + gCode.x*vec2(.137,.193);
#ifdef EVANSTON_PAVING
// Same paving contract across split ways. Fade into the common junction surface
// and let the actual aggregate break the edges of old utility patches.
float bonded=smoothstep(.04,4.8,clearDist+.53*dirt);
float oxidation=mix(.48,gFinish.x,bonded*(halfWidth<2.7?.59:1.));
vec2 distortion=(stain-.5)*.28+(age.gr-.5)*.16+vec2(fleck,dirt)*.044;
repairUV+=gFinish.yx+distortion*vec2(1./14.,1./48.);
#endif
vec3 repair = texture2D(gRepairs,repairUV).rgb;
vec2 asphaltUv=gWorld*(1./2.6);
vec3 binder=texture2D(gWear,asphaltUv).rgb;
vec3 roadScale=texture2D(gWear,mat2(.86,.51,-.51,.86)*gWorld*(1./22.)).rgb;
vec3 runnel=texture2D(gWeather,gUV*vec2(.33,.088)+gCode.x*.17).rgb;
float scars = repair.g*.57 + repair.b*.39;
float tires = 1.0 - smoothstep(.067,.38+px.x,abs(abs(laneX)-.774-.026*dirt));
tires *= (1.0-smoothstep(carriage-.22,carriage+.14,lateral))*openRoad*(1.0-smoothstep(.3,1.4,px.x));
float patchTone = repair.r - .5;
#ifdef EVANSTON_PAVING
float eroded=clamp(.53+.56*stain.g+.48*dirt,.31,1.);
patchTone*=eroded;
scars*=eroded;
#endif
float joints = max(age.b*clamp(.73+broad*1.62,.16,1.),runnel.b*smoothstep(.21,.63,stain.g));
float sealant = smoothstep(.29,.72,joints+.15*fleck);
float wash=clamp((.54-roadScale.r)*1.18,-.35,.52);
float reflectance = max(.22, 1.0 + .94*fleck + .52*dirt + .39*broad + .9*patchTone
                       - .16*tires - .25*shoulder - .14*wet - scars - .44*joints-.43*wash);
#ifdef EVANSTON_PAVING
reflectance=max(.22,reflectance-.29*fleck*drySun);
#endif
vec3 asphalt=texture(gAsphalt,asphaltUv).rgb;
vec3 pores=texture(gAperture,asphaltUv).rgb*2.-1.;
float micro=1.-smoothstep(.067,.42,pixel);
vec3 road = vec3(.089,.090,.09)*reflectance;
float grey=dot(asphalt,vec3(.29,.62,.09));
asphalt=mix(vec3(grey),asphalt,.28+.49*shoulder);
// The dry, bleached mix retains close-up aggregate colour at the distant mip.
#ifdef EVANSTON_PAVING
float exposure=mix(10.75,17.6,drySun);
road*=mix(vec3(1.),clamp(asphalt*asphalt*exposure,vec3(.46),vec3(2.05)),micro*(.76-.425*drySun));
#else
road*=mix(vec3(1.),clamp(asphalt*asphalt*10.75,vec3(.46),vec3(2.05)),micro*.76);
#endif
relief+=pores.xzy*vec3(.55,.0,.55)*micro;
road*=1.+.38*(runnel.g-.5)-.16*repair.g-.058*tires;
road += vec3(.025,.016,.006)*shoulder*(1.0+2.0*dirt)*(.3+stain.g);
float drainV = mod(along + (crossRoad > 0.0 ? 5.8 : 21.2),31.9)-15.95;
float edgeOfChannel=curb-.264+.013*dirt;
#ifdef EVANSTON_PAVING
edgeOfChannel+=.101*(stain.g-.5)+.023*fleck+.042*(age.r-.5);
float gutter=band(edgeOfChannel+.132,.127,px.x)*openRoad;
float tar=band(edgeOfChannel,.011+.012*smoothstep(.25,.78,runnel.r+.19*dirt),px.x)*openRoad;
tar*=clamp(.61+.91*dirt+.36*fleck+.24*age.r,.15,1.);
#else
float gutter = band(curb-.136,.12,px.x)*openRoad;
float tar=band(edgeOfChannel,.018,px.x)*openRoad;
#endif
road = mix(road, vec3(.136,.13,.116)*reflectance, .71*gutter);
road *= 1.0 - .42*tar - .52*band(curb,.094,px.x)*openRoad;
road=mix(road,vec3(.019,.019,.018)*(.83+fleck),sealant*.67);
// Dust, oil and black aggregate gather inside the broken bead of mastic.
float gritBed=shoulder*(1.-smoothstep(.13,.59,curb+.12*dirt));
road=mix(road,vec3(.064,.047,.033)*(.85+fleck),gritBed*(.37+.24*runnel.g));
float pocket=smoothstep(.52,.86,runnel.r+.26*dirt);
road*=1.-.15*pocket;
roughnessFactor = clamp(.759 + .15*fleck + .105*dirt -.33*wet -.096*tires + .20*(binder.b-.56)
  -.24*sealant-.13*tar -scars*.17, .21, .94);
relief *= .65 - .30*wet;

#ifdef EVANSTON_PAVING
// Oxidation exposes lighter mineral aggregate. Along each wheel path the binder
// stays polished. Broad variations should still read when a lane is a few pixels.
float rut=abs(abs(laneX)-.77+.19*(age.r-.5)+.33*(district.x-.5));
float wheelBed=(1.-smoothstep(.13,.68+px.x*.22,rut))*bonded
  *(1.-smoothstep(carriage-.31,carriage+.22,lateral))*(1.-smoothstep(.34,1.35,px.x));
float polish=wheelBed*clamp(.64+1.29*broad+.5*dirt,.14,1.);
float cutback=smoothstep(.23,.76,.66*district.x+.34*age.r+.12*patchTone);
float shade=(.917+.75*oxidation)*(.925+.213*cutback-.13*polish);
vec3 mineral=mix(vec3(.98,.993,1.016),vec3(1.12,1.052,.967),.68*oxidation+.32*gFinish.y);
road*=mix(vec3(1.),mineral*shade,drySun);

// Pale fines wash down the crown and collect against the asphalt seam. Beside
// the inlets a more porous strip holds water and catches a crescent of dark silt.
float flow=clamp(.48+1.47*(stain.r-.5)+.76*dirt+.21*fleck,.04,1.);
float fan=length(vec2(max(0.,curb-.33)*1.85,drainV*.58));
float silt=(1.-smoothstep(.23,1.17,fan+.25*dirt+.21*(age.r-.5)))*openRoad;
float shelf=(1.-smoothstep(.07,.62+.47*flow,edgeOfChannel))*openRoad;
float rim=band(edgeOfChannel-.037,.08+.059*flow,px.x)*openRoad;
float dust=shelf*(.23+.77*flow)*(1.-silt*.62);
vec3 limestone=vec3(.247,.218,.174)*clamp(.97+.46*fleck+.42*dirt-.21*wet,.51,1.49);
road=mix(road,limestone,drySun*(.57*dust+.414*gutter)*(1.-tar*.71));
float rust=silt*smoothstep(.39,.86,binder.g+.37*dirt+.44*fleck);
road=mix(road,vec3(.115,.066,.033),.41*rust*drySun);
float inletShade=(.21*silt+.158*rim*flow+.13*tar+.23*band(curb,.046,px.x)*openRoad);
road*=1.-drySun*inletShade;
roughnessFactor=clamp(roughnessFactor+(.085*oxidation-.09*polish-.11*silt-.064*rim)*drySun,.2,.95);
#ifndef GROUND_LITE
// The crown drains towards both curbs, with shallow troughs at wheel tracks,
// gravel shoulders and recessed grates. Keep collision and painted stations flat.
float roadProfile=-.017*lateral-.008*wheelBed-.012*silt-.006*rim-.005*tar
  +.007*patchTone-.006*joints+.003*(runnel.r-.5);
relief*=1.-.17*drySun;
relief.xz-=clamp(profileSlope(roadProfile),-.18,.18)*gNear*drySun;
#endif
#endif

// Two-way yellow median, parking shoulder lines, lane dividers and advance markings.
float white = 0.0;
float ochre = 0.0;
if (mode > .5) {
  bool crossings = !freeway && room > 10.25;
  float apron = crossings ? 4.56 : .78;
  float laneMask = smoothstep(apron-.12,apron+.09,clearDist);
  if (twoWay) {
    float centre = halfWidth < 3.34 ? band(crossRoad,.061,px.x)
                 : band(lateral-.122,.05,px.x);
    ochre = centre * laneMask;
  }
  if (lanes > (twoWay ? 2.0 : 1.0)) {
    float divider = band(stripe,.059,px.x)*lineTrain(along,9.14,1.48,px.y);
    white = divider * laneMask * (1.0-smoothstep(carriage-.35,carriage-.18,lateral));
    if (twoWay) white *= smoothstep(.2,.32,lateral);
  }
  if (freeway || halfWidth - carriage > 1.22) {
    white = max(white,band(lateral-carriage,.066,px.x)*laneMask);
  }

  if (crossings) {
    float fray=(fleck*.022+(binder.g-.5)*.038+dirt*.018)*micro;
    float crossing = band(clearDist-1.87,1.44+fray,px.y);
    float bars = lineTrain(crossRoad,.91,.168+fray,px.x);
    white = max(white, crossing * bars * smoothstep(.25,.39,curb));
    float toward = twoWay && crossRoad < 0.0 ? behind : ahead;
    float limit = 1.0 - smoothstep(carriage-.06,carriage+.06,lateral);
    float stopBar = band(toward - 4.15,.148+fray,px.y) * limit;
    white = max(white,stopBar);
    if (room > 24.0 && halfWidth >= 3.95) {
      float v = 12.2-toward;
      float stem = band(laneX,.135,px.x)*band(v+.79,1.53,px.y);
      float tip = band(laneX,clamp((2.12-v)*.39,0.0,.72),px.x)*band(v-1.28,.84,px.y);
      float arrow = max(tip,stem)*limit*(1.0-smoothstep(.4,1.4,pixel));
      white = max(white,arrow);
    }
  }
}
float chips = 1.0-smoothstep(.19,.41,grain.r+.3*dirt+(.23-binder.g)*.21);
float flaked = smoothstep(.36,.58,binder.g+.28*fleck+.31*dirt+.18*wash);
float wear = clamp(.832 + .67*fleck + .33*dirt - .185*tires - .67*repair.g - .85*joints
  - .51*chips - .365*flaked*smoothstep(.23,.67,stain.g+.27*tires),.014,.934);
float fine = 1.0 - smoothstep(1.0,3.7,pixel);
road = mix(road,vec3(.688,.345,.037),ochre*wear*fine);
road = mix(road,vec3(.625,.598,.524),white*wear*fine);
roughnessFactor = mix(roughnessFactor,.57-.24*gStorm,max(ochre,white)*wear);
float puddle=.81*catchment+.19*runnel.r+.127*gStorm+.115*shoulder+.042*tires-.016
  -.031*max(white,ochre)-.027*sealant-.15*gritBed;
pool=gNear*smoothstep(.603,.647,puddle)*mix(mode<.5?.065:.67,1.,smoothstep(.04,.56,gStorm));
if (mode<.5) {
  // Sun-bleached aggregate on the unpainted streets and older alleys.
  road=mix(road,road*vec3(1.29,1.22,1.13)+vec3(.012,.009,.007),.87-.48*gStorm);
  roughnessFactor=mix(roughnessFactor,.758,.69*(1.-gStorm));
}
float damp=smoothstep(.504,.628,puddle);
roughnessFactor=clamp(roughnessFactor-.078*damp,.174,.945);
road*=1.-.115*damp;
road*=1.-.23*pool;
roughnessFactor=mix(roughnessFactor,.147+.075*age.g,pool);
relief*=1.-pool*.942;

#ifndef GROUND_LITE
// Across older asphalt a few joints have opened back up after resurfacing.
// A thin secondary branch follows the edge of the larger seal.
if (gNear>.001 && mode<2.5) {
  float seamStation=along;
  float seamKey=gCode.x;
#ifdef EVANSTON_PAVING
  seamStation+=17.27*gFinish.y;
  seamKey+=33.*gFinish.x;
#endif
  float repairRow=floor(seamStation/17.27);
  float pitchKey=groundHash(vec2(repairRow,seamKey));
  float bend=cos(pitchKey*53.9)*.467;
  float t=mod(seamStation,17.27)-(5.9+pitchKey*5.8)+crossRoad*bend;
  float erode=1.-smoothstep(.034,.142,pixel);
#ifdef EVANSTON_PAVING
  float split=t+.74*fissure(crossRoad,repairRow+seamKey)+.12*(stain.r-.5)+.032*dirt+.012*fleck;
  float bevel=band(split,.014+.017*pocket,pixel);
  float fissured=band(split,.0036+.005*pitchKey,pixel);
  erode*=clamp(.7+.57*dirt+.56*(age.r-.4)-.17*polish,.09,1.);
#else
  float split=t+1.83*fissure(crossRoad,repairRow)+.048*dirt+.017*fleck;
  float bevel=band(split,.024+.026*pocket,pixel);
  float fissured=band(split,.006+.008*pitchKey,pixel);
#endif
  float fork=band(split-(crossRoad-.77)*.261+.11*fleck,.0043,pixel)
    *smoothstep(.71,.83,crossRoad)*(1.-smoothstep(1.2,2.74,crossRoad));
  float fissureMask=gNear*erode*smoothstep(.025,.39,curb);
  road*=1.-fissureMask*(.29*bevel+.56*fissured+.36*fork);
  roughnessFactor-=.184*bevel*fissureMask;
}
#endif
// Cast iron access covers with raised concentric ridges, a lozenge tread and inset key holes.
float coverU = crossRoad + min(1.08,halfWidth*.39);
float coverV = mod(along+17.36,53.7)-26.85;
float coverR = length(vec2(coverU,coverV));
float closeDetail = 1.0 - smoothstep(.065,.41,pixel);
if (coverR < .65 && closeDetail > 0.0) {
  float lid = band(coverR,.387,pixel);
  float ridge = band(coverR-.349,.013,pixel)+band(coverR-.275,.006,pixel);
  float diamond = max(lineTrain(coverU+coverV,.074,.006,pixel),lineTrain(coverU-coverV,.074,.006,pixel));
  float key = band(abs(coverU)-.219,.012,px.x)*band(coverV,.028,px.y);
  vec3 iron = vec3(.038,.033,.029)*(.86+.39*fleck+.52*diamond+1.12*ridge);
  float collar=band(coverR-.405-dirt*.053-fleck*.029,.032,pixel);
  road=mix(road,vec3(.022,.019,.018)*(.9+fleck),collar*.71*closeDetail);
  road = mix(road,iron*(1.0-.9*key),lid*closeDetail);
  ironness=.58*lid*closeDetail;
  pool*=1.-lid*closeDetail;
  roughnessFactor = mix(roughnessFactor,.39,lid*closeDetail);
}
// Storm grates lie flush with the channel, with a rust-stained concrete reveal.
if (curb < .85 && abs(drainV) < .87 && closeDetail > 0.0) {
  float frame = band(curb-.304,.281,px.x)*band(drainV,.491,px.y);
  float grate = band(curb-.302,.223,px.x)*band(drainV,.436,px.y);
  float slot = lineTrain(drainV,.074,.022,px.y)*band(curb-.302,.186,px.x)*(1.0-band(curb-.305,.014,px.x));
  vec3 grille = mix(vec3(.102,.083,.058),vec3(.036,.034,.032)*(1.0-.92*slot),grate);
  road = mix(road,grille*(1.0+fleck),frame*openRoad*closeDetail);
  ironness=.54*grate*closeDetail;
  pool*=1.-frame*closeDetail;
  roughnessFactor = mix(roughnessFactor,.46,grate*closeDetail);
}
diffuseColor.rgb = road * contact;
`

export const paving = /* glsl */ `
float kind = gCode.y;
float edgeDistance = abs(gUV.x) - gCode.x;
bool parkway = kind == 7.0;
bool sidewalk = kind == 1.0 || parkway;
bool plaza = kind == 2.0;
bool grass = kind == 3.0;
bool sand = kind == 4.0;
bool kerb = sidewalk && gCode.x > .01 && edgeDistance < .224 && edgeDistance > -.002;
vec2 pavement = gUV;
if (sidewalk && gCode.x > .01) pavement.x = edgeDistance - .224;
float pour=groundHash(vec2(floor(gCode.x*19.),floor(gCode.x*15.)));
vec2 cells = sidewalk ? mix(vec2(1.17,1.18),vec2(1.56,1.67),pour) : vec2(3.78,4.73);
if (parkway && !kerb) {
  pavement.x=edgeDistance-1.79;
  cells=vec2(1.55,1.514);
}
if (plaza) cells=vec2(2.52);
if (kerb) cells=vec2(.224,1.02);
#ifdef EVANSTON_PAVING
// The two footways were poured separately. Leave the curb and tactile landings
// on their surveyed stations and vary only the scoring of the pedestrian slabs.
bool slab=sidewalk && !kerb;
if (slab) {
  cells.y*=.94+.12*gFinish.y;
  pavement.y+=cells.y*(gFinish.x*19.3+sign(gUV.x)*.24);
}
#endif
vec2 id = floor(pavement/cells);
float tile = (groundHash(id)-.5)*(1.0-smoothstep(.34,2.0,pixel));
float gap = sidewalk ? .0057 : plaza ? .007 : .013;
vec2 distEdge = (abs(fract(pavement/cells+.5)-.5)*cells) + (.004*fleck+.006*dirt);
// A few spalled joints widen into pockets of grit. Slab-to-slab offsets leave
// one rounded uphill edge instead of continuous, uniformly ruled dark lines.
vec2 weathered=texture2D(gWeather,pavement*vec2(.38,.44)).rg;
float spall=smoothstep(.61,.89,weathered.g+.052*tile+.20*fleck+.24*dirt)*gNear;
float offsets=sidewalk ? .0041*tile : .0018*tile;
#ifdef EVANSTON_PAVING
if (slab) {
  // Small setbacks where forms met, occasional widened expansion joints, and
  // cold-weather spalling concentrate at the corners of older pours.
  float longJoint=repeatDist(pavement.y,5.*cells.y);
  float expansion=1.-smoothstep(.065,.11,longJoint);
  gap+=.0026*expansion;
  distEdge.y+=.008*(weathered.r-.5)+.006*tile;
  float corner=1.-smoothstep(.025,.21,max(distEdge.x,distEdge.y));
  spall=clamp(spall*(.66+.66*gFinish.x)+corner*weathered.r*gNear,0.,1.);
  offsets*=1.65;
}
#endif
distEdge-=spall*(.018+.012*weathered.r)+offsets;
float jointX = band(distEdge.x,gap,px.x);
float jointY = band(distEdge.y,gap,px.y);
float groove = max(jointX,jointY);
float jointD=min(distEdge.x,distEdge.y);
float margin=(1.-smoothstep(.008,.055,jointD))*(1.-smoothstep(.033,.21,pixel));
float lip=band(jointD-.023,.013,pixel);
float variation = max(.34,1.0+.49*fleck+.40*dirt+.33*broad+.287*tile-.157*moisture-.13*gStorm);
vec3 base = sidewalk ? vec3(.268,.256,.232) : plaza ? vec3(.325,.293,.249) : vec3(.167,.16,.147);
if (kind == 5.0) base = vec3(.136,.137,.131);
if (kind == 6.0) base = vec3(.113,.096,.079);
if (kerb) base = vec3(.288,.278,.259);
float cracks = age.b*clamp(.55+tile+1.35*broad,.04,.88);
#if defined(EVANSTON_PAVING) && !defined(GROUND_LITE)
if (parkway && !kerb && gNear>.01) {
  float row=floor(pavement.y/cells.y);
  float key=groundHash(vec2(row,floor(gCode.x*7.)+16.*gFinish.y));
  float mark=fract(pavement.y/cells.y)-(.23+.39*key)
    +(pavement.x-.85)*(key-.43)*.38+.56*fissure(pavement.x,key*4.)+.011*fleck;
  float hairline=band(mark,.0018+.0029*key,pixel);
  float worn=band(mark,.0074+.0031*key,pixel);
  float strength=smoothstep(.82,.966,key)*gNear*(1.-smoothstep(.033,.129,pixel));
  cracks=clamp(cracks+(.41*worn+.71*hairline)*strength,0.,1.);
  float edges=1.-smoothstep(.018,.156,distEdge.x);
  float stainMask=clamp(.51+dirt*1.71+fleck*.74+spall*.76+.125*tile,0.,1.);
  float earth=edges*stainMask;
  base*=mix(vec3(1.),vec3(.57,.58,.406),earth);
  base=mix(base,vec3(.094,.114,.035),groove*smoothstep(.72,.91,weathered.r+stainMask*.19));
  variation*=1.-gNear*(.11*edges+.052*spall);
}
#endif
float scaleScan=grass?.386:plaza?.396825:.516;
vec2 tileKey=grass ? vec2(1.,0.) : plaza ? vec2(0.,1.) : vec2(0.);
vec2 shift=sidewalk ? vec2(tile,-tile*1.763) : vec2(0.);
vec3 pigment,scan;
readScan(gWorld*scaleScan+shift,tileKey,dFdx(gWorld)*scaleScan,dFdy(gWorld)*scaleScan,pigment,scan);
float runOff=clamp((.65-stain.g)*2.,0.,1.);
float border=sidewalk ? 1.-smoothstep(.02,.31,abs(edgeDistance-.231)) : 0.;
float blemish=1.-smoothstep(-.19,.024,pigment.g+.26*dirt+.27*(stain.x-.41));
float grout=clamp(.58*groove+.21*margin*(.4+runOff)-.11*lip+.62*cracks+.31*spall*margin,0.,.83);
float brightness=variation*(1.-grout)*(1.-.16*border-.27*blemish*runOff);
base*=clamp(1.+pigment*(sidewalk?1.23:1.78),.41,1.58);
base+=vec3(.019,.009,.002)*runOff*blemish;
base=mix(base,vec3(.113,.106,.056),margin*spall*.56);
diffuseColor.rgb = base * brightness;
float washout=moisture+.38*margin+.4*border;
roughnessFactor = clamp(.814+.15*fleck+.23*scan.b-.247*washout-.17*gStorm,.33,.96);
relief=relief*.33+vec3(scan.r,0.,scan.g)*.87;
float heightDetail=.003*lip-(.005+.006*spall)*margin-.0045*groove-.003*cracks
  +offsets*1.8+.002*weathered.r;
#ifdef EVANSTON_PAVING
if (slab) {
  float powder=clamp(.54+.68*dirt+.91*(weathered.g-.5)+.45*tile,.02,1.);
  float bevel=(1.-smoothstep(.005,.034,.89*jointD-.004*spall))*gNear;
  float settled=1.-smoothstep(.009,.125,jointD+.022*(weathered.r-.5));
  float earthLine=parkway ? 1.-smoothstep(.007,.109,distEdge.x+.051*dirt) : border;
  float deposit=clamp(.64*settled*powder+.47*earthLine+.43*margin*spall,0.,1.);
  // Concrete lightens as the trowelled skin wears away. Keep the moss and dust
  // in the recessed edges where they stay damp after the rest has dried.
  vec3 cement=mix(vec3(1.09,1.075,1.044),vec3(1.295,1.215,1.087),.65*gFinish.x+.35*powder);
  diffuseColor.rgb*=mix(vec3(1.),cement,drySun);
  diffuseColor.rgb*=clamp(1.-.51*pigment.g-.14*fleck,.84,1.23);
  diffuseColor.rgb*=mix(vec3(1.),vec3(.7,.65,.49),deposit);
  diffuseColor.rgb*=1.+.042*lip-.19*bevel*powder-.088*groove;
  heightDetail-=.003*bevel+.002*deposit;
  roughnessFactor=clamp(roughnessFactor-.147*deposit+.038*powder,.29,.96);
}
#endif
if (sidewalk && gLimits.y-gLimits.x > 10.25) {
  // Scored landing and truncated-dome warning strip, set back from the granite lip.
  float toCrossing = min(gUV.y - gLimits.x,gLimits.y - gUV.y) - 1.87;
  float landing = band(toCrossing,1.25,px.y)*band(edgeDistance-.95,.94,px.x);
  float insert = band(toCrossing,.933,px.y)*band(edgeDistance-.588,.286,px.x);
  float stud = length(vec2(repeatDist(toCrossing,.057),repeatDist(edgeDistance,.057)));
  float cap = band(stud,.011,pixel);
  float rim = band(stud-.012,.0027,pixel);
  vec3 ochre = vec3(.416,.207,.044)*variation*(.84+.26*cap-.31*rim);
  diffuseColor.rgb = mix(diffuseColor.rgb,base*1.16*variation,landing*.65);
  diffuseColor.rgb = mix(diffuseColor.rgb,ochre,insert*(.94-.27*blemish));
  heightDetail+=insert*(.004+.006*cap);
}
relief.xz-=clamp(profileSlope(heightDetail),-.43,.43)*gNear;
pool=.57*gNear*smoothstep(.716,.79,catchment+.114*gStorm+.042*border-.06*tile);
roughnessFactor=mix(roughnessFactor,.238,pool);
relief*=1.-pool*.7;
if (grass || sand) {
  vec3 turf = texture2D(gTurf,gWorld*(1.0/3.34)).rgb;
  float brown = smoothstep(.32,.97, .34*turf.g + .31*age.r + .35*district.x);
  vec3 leaves = mix(vec3(.048,.111,.032),vec3(.175,.167,.049),brown);
  float tuft = max(.23,1.0+1.27*(turf.r-.47)+.36*dirt+.53*broad);
  float dried=clamp(.35+2.2*(pigment.r-pigment.g)+.66*(stain.g-.5),.03,.96);
  vec3 turfColor=mix(leaves,vec3(.152,.154,.045),dried*.54);
  diffuseColor.rgb = sand ? vec3(.457,.363,.221)*variation : turfColor*tuft*clamp(1.+2.48*pigment.g,.22,1.76);
  roughnessFactor = .917-.08*gStorm;
  relief = vec3(scan.r,0.,scan.g)*1.23+vec3(grain.g-.5,0.,grain.b-.5)*.34;
  pool=0.;
}
#ifdef GARDEN_LOOP
// Stone edging, the shadow at the planter skirt and the light cast by the
// crown lamps. Use a bounded loop so pixels outside the park do no lookups.
if(all(lessThan(abs(gWorld-vec2(776.,231.)),vec2(87.,111.)))){
  float dark=1.-smoothstep(.17,.704,gDay);
  for(int i=0;i<12;i++){
    vec4 tree=gGrove[i];
    vec2 spoke=gWorld-tree.xy;
    float rr=dot(spoke,spoke);
    if(rr>610.||tree.w<.5)continue;
    float radius=sqrt(rr),radial=abs(radius-tree.z-.54);
    float pool=exp2(-.484*radial);
    float inset=1.-smoothstep(.08,.22+pixel,radial);
    diffuseColor.rgb*=1.-.432*inset-.32*pool;
    if(dark>.0){
      float wash=.5+.5*sin(gTime*.312+tree.w*2.31+1.693);
      vec3 tint=mix(vec3(.089,.175,1.),vec3(1.,.062,.365),wash);
      float fan=.5+.5*cos(8.*atan(spoke.y,spoke.x+.01));
      float down=exp2(-.0059*rr);
      frontLight+=dark*(tint*(.27*down+.9*pool*fan*fan)+vec3(.235,.126,.046)*pool);
    }
  }
}
#endif
diffuseColor.rgb*=contact;
`

export const masonry = /* glsl */ `
vec3 grain = texture2D(gAggregate,gUV*(1.0/2.2)).rgb;
vec3 age = texture2D(gWeather,gUV*(1.0/5.8)).rgb;
vec2 px = max(fwidth(gUV),vec2(.0005));
float u = gUV.x, y = gUV.y;
float kind = gCode.y;
float fleck = grain.r - .5;
float value = 1.0 + .76*fleck + .37*(age.g-.5) - .46*age.b;
vec3 stone = vec3(.27,.253,.218);
roughnessFactor = .805-.19*gStorm;
vec3 wallNormal=normalize((vec4(vNormal,0.)*viewMatrix).xyz);
vec3 tangent=vec3(wallNormal.z,0.,-wallNormal.x);
vec3 relief=tangent*((grain.g-.5)*.39)+vec3(0.,(grain.b-.5)*.39,0.);
vec3 masonryTone,masonryRelief;
float scaleStone=kind==1.?.241:.46;
readScan(gUV*scaleStone,kind==1.?vec2(1.):vec2(0.),dFdx(gUV)*scaleStone,dFdy(gUV)*scaleStone,masonryTone,masonryRelief);
relief+=(tangent*masonryRelief.r+vec3(0.,masonryRelief.g,0.))*.92;
value*=clamp(1.+1.69*masonryTone.g,.36,1.64);
roughnessFactor+=.24*masonryRelief.b;
if (kind == 0.0) {
  float joint = lineTrain(u,1.02,.007,px.x);
  float shadow = 1.0 - smoothstep(.024,.13,y);
  value *= (1.0 - .52*joint) * (1.0-.55*shadow);
  float topLip=band(y-.154,.006,px.y);
  relief.y+=.3*topLip;
  value*=1.+.22*topLip-.19*(1.-age.g);
} else if (kind == 1.0) {
  float splash = 1.0-smoothstep(-1.74,-.89,y+.42*(age.r-.5)+.2*fleck);
  float stain = texture2D(gWeather,vec2(u*.39,y*.036)).g;
  stone = mix(vec3(.185,.172,.148),vec3(.034,.057,.038),splash);
  stone+=vec3(.026,.009,.002)*smoothstep(.74,.86,stain);
  value *= (.56+.75*stain);
  if (y > -.222) {
    stone = vec3(.284,.256,.208);
    value *= 1.0-.39*band(y+.186,.014,px.y);
  }
  roughnessFactor -= splash*.39;
} else if (kind == 4.0) {
  stone = vec3(.051,.054,.052);
} else if (kind == 5.0) {
  float tide = 1.0-smoothstep(-1.88,-1.45,y+.24*age.g);
  stone = mix(vec3(.129,.123,.108),vec3(.028,.046,.033),tide);
  value *= 1.0 - .36*band(y+.97,.024,px.y);
  roughnessFactor -= tide*.38;
} else {
  float joint = lineTrain(u,4.6,.012,px.x);
  stone = vec3(.243,.232,.209);
  value *= (1.0-.63*joint) * (.82+.35*age.r);
  if (kind == 2.0 && y < -.09) {
    stone = vec3(.078,.095,.096);
    value *= .64+.45*band(y+.52,.056,px.y);
  }
  if (kind < 4.0) value *= 1.0-.52*band(y-.235,.027,px.y);
}
diffuseColor.rgb = stone * value;
`
