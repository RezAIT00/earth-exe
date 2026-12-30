import {glazing} from '../sky/glass'
import { layoutShader } from './layout'

export const cladding = /* glsl */ `
${layoutShader}
${glazing}
flat in float fPanelLayout;
uniform highp sampler2DArray fAtlas;
uniform highp sampler2D fCity;
uniform float fSpan, fStorm;

vec3 fSkyline(vec2 pos) {
  return textureLod(fCity, .5+pos/fSpan,0.).rgb * vec3(510.,1.,1.);
}
float fShelter(vec3 pos, vec3 wall) {
  vec2 n = wall.xz, t = vec2(-n.y,n.x);
  float d = 0.;
  if(wall.y>.65){
    d += smoothstep(2.,18.,fSkyline(pos.xz+vec2(8.,2.)).r-pos.y);
    d += smoothstep(2.,18.,fSkyline(pos.xz-vec2(8.,2.)).r-pos.y);
    d += smoothstep(2.,18.,fSkyline(pos.xz+vec2(-2.,8.)).r-pos.y);
    d += smoothstep(2.,18.,fSkyline(pos.xz-vec2(-2.,8.)).r-pos.y);
    d*=.139;
  }else{
  d += smoothstep(0.,16.,fSkyline(pos.xz+n*6.).r-pos.y) * 1.3;
  d += smoothstep(0.,39.,fSkyline(pos.xz+n*22.).r-pos.y);
  d += smoothstep(0.,38.,fSkyline(pos.xz+n*12.+t*14.).r-pos.y);
  d += smoothstep(0.,38.,fSkyline(pos.xz+n*12.-t*14.).r-pos.y);
  #ifdef FACADE_HIGH
    d += smoothstep(0.,82.,fSkyline(pos.xz+n*58.+t*29.).r-pos.y)*.72;
    d += smoothstep(0.,82.,fSkyline(pos.xz+n*58.-t*29.).r-pos.y)*.72;
  #else
    d*=1.16;
  #endif
    d=min(.84,.147*d);
  }
  return (1.-d)*(.47+.53*smoothstep(-1.,14.,pos.y));
}

// Trace the reflected view vector through the district height field. The
// returned reflection is a proxy for surrounding buildings, never a second
// city scene. Window distortion is shared between adjacent pixels in a pane.
vec3 fCityReflection(vec3 eye,vec3 n,vec3 pos,float jitter,float seed,float pix) {
  vec3 dir=reflect(-eye,n);
  dir.xz += dir.zx*vec2(1.,-1.)*(jitter-.5)*.028;
  dir.y += (seed-.5)*.012;
  dir=normalize(dir);
  float y=dir.y;
  float sun=clamp(dot(fSun,dir),0.,1.);
  vec3 sky=glazingClouds(dir,fSun,pix);
  sky+=vec3(1.24,.79,.36)*(pow(sun,22.)*.74+pow(sun,218.)*1.2+pow(sun,815.)*2.45);
  // At orbit height most reflected rays look down. Keep the distant
  // horizon luminous behind nearby silhouettes, fading into street shade.
  vec3 image=mix(vec3(.047,.061,.074),sky,smoothstep(-.48,.085,y));
  vec3 dayColor=mix(vec3(.055,.071,.11),vec3(.95,.99,1.06),fDay);
  image*=dayColor;
  #ifdef FACADE_HIGH
    // A downward view through the distant cylindrical probe can pass
    // below the street. Preserve the sky contribution in the glass here.
    // The local height trace below still occludes it at actual buildings.
    vec3 district=glazingCity(pos,dir,image,pix);
    image=mix(district,image,.44*fDay*smoothstep(.045,.224,-y));
  #endif
  vec3 electric=vec3(0.);
  vec3 q=pos;
  float p=6.;
  vec3 tap=vec3(0.);
  #ifdef FACADE_HIGH
    const int fSteps=13;
    const float growth=1.43;
  #else
    const int fSteps=7;
    const float growth=1.88;
  #endif
  for(int i=0;i<fSteps;i++) {
    q=pos+dir*p;
    vec2 sampleAt=q.xz+n.xz*1.17;
    tap=fSkyline(sampleAt);
    if(q.y<tap.r+1.) {
      // The height map stores the real facing block's cladding layer.
      // A planar projection keeps lines continuous across ray march steps.
      vec2 tangent=vec2(-n.z,n.x);
      float angle=max(.33,dot(dir,n));
      // Interpolate skyline height for the silhouette, but never blend
      // two building IDs. A filtered ID creates coloured bands at edges.
      ivec2 fieldSize=textureSize(fCity,0);
      ivec2 address=clamp(ivec2((.5+sampleAt/fSpan)*vec2(fieldSize)),ivec2(0),fieldSize-1);
      tap.gb=texelFetch(fCity,address,0).gb;
      vec2 hit=vec2(dot(tangent,pos.xz),pos.y)+
        vec2(dot(tangent,dir.xz),dir.y)*(16.+36.*tap.g)/angle;
      float layer=clamp(floor(7.97*tap.b+.5),0.,7.);
      float blur=clamp(log2(max(2.7,pix*29./angle)),1.35,8.);
      vec3 reflectedWall=textureLod(fAtlas,vec3(hit/vec2(17.,14.),layer),blur).rgb;
      vec3 tint=reflectedWall*mix(vec3(.31,.35,.41),vec3(1.22,1.19,1.13),tap.g);
      tint*=.18+.82*smoothstep(-12.,106.,q.y);
      tint+=vec3(.008,.013,.021);
      if(tap.r<2.)tint=vec3(.042,.048,.051);
      float opacity=smoothstep(-1.,1.+pix*2.,tap.r-q.y);
      image=mix(image,tint*dayColor,opacity*(.97-.84*smoothstep(77.,495.,p)));
      #ifdef FACADE_HIGH
        if(fDay<.61 && q.y>3. && tap.r>5.){
          float occupancy=fHash(floor(hit/vec2(3.31,3.7))+tap.g*37.);
          float fixture=1.-smoothstep(.021,.094,reflectedWall.g);
          float energy=opacity*smoothstep(.71,.85,occupancy)*fixture*(.61-fDay);
          electric=vec3(.24,.136,.063)*energy;
        }
      #endif
      break;
    }
    p*=growth;
  }
  return image+electric;
}

void fArchitectural(inout Finish s,vec2 p,vec2 px,vec3 pos,vec3 wall,vec3 eye,vec3 ray,vec3 sun,
                     int style,float key,float shelter,float stain) {
  float h=fBlock.x, w=max(.1,fFace.y);
  float a=fract(key*573.11), b=fract(key*84.72), c=fract(key*312.6);
  bool siding=fPanelLayout>=128.;
  int id=siding?1:int(fPanelLayout/16.);
  bool clearWall=id==4||id==6;
  bool sash=id==1||id==3;
  vec2 repeatSize=vec2(id==0||id==1?5.:(id==2||id==3?6.:(id==5?7.:8.)),id==0||id==5?3.:4.);
  float bays=max(1.,floor(w/mod(fPanelLayout,16.)+.5));
  vec2 metric=vec2(bays/w,1./h);
  vec2 tile=p*metric, index=floor(tile);
  vec2 uv=tile/repeatSize;
  vec2 ux=dFdx(uv),uy=dFdy(uv);
  vec2 mx=dFdx(p)*.5,my=dFdy(p)*.5;
  vec4 photo=textureGrad(fAtlas,vec3(uv,float(id)),ux,uy);
  vec3 scan=photo.rgb;
  vec2 d=px*metric;
  vec2 resolved=1.-smoothstep(vec2(.24),vec2(.9),d);
  float coarse=1.-min(resolved.x,resolved.y);
  float focus=1.-smoothstep(.074,.35,max(px.x,px.y));
  float nearField=1.-smoothstep(28.,100.,distance(cameraPosition,pos));
  float jitter=mix(fHash(index+vec2(key*18.,fUp.w)),.5,coarse);
  // Match the artist's uneven jamb positions instead of thresholding
  // luminance. Blackened bricks shouldn't reflect the skyline like glass.
  ivec2 slot=ivec2(mod(index,repeatSize));
  vec2 xb=fBounds[id*8+slot.x].xy, yb=fBounds[id*8+slot.y].zw;
  vec2 span=vec2(xb.y,yb.y)/metric;
  vec2 coord=(tile-index-vec2(xb.x,yb.x))/metric;
  vec2 pane=coord/span, edge=.5*span-abs(coord);
  if(id==2)edge.y=min(edge.y,.5*span.y+.074-.77*pane.x*pane.x-coord.y);
  float opening=fCover(edge.x,px.x)*fCover(edge.y,px.y);
  float aircon=0.;
  if(id==1 && (fCondensers[slot.y] & (1<<slot.x))!=0) {
    if(siding) {
      // The painted sash has its own grilles and no through-window unit.
      vec2 inner=fBounds[10].xy;
      float x=(2.+inner.x+clamp(pane.x,-.5,.5)*inner.y)/repeatSize.x;
      scan=textureGrad(fAtlas,vec3(x,uv.y,1.),ux,uy).rgb;
    } else {
      aircon=fCover(.327-abs(pane.x),px.x/span.x)*fCover(-.245-pane.y,px.y/span.y)*opening;
      opening*=1.-aircon;
    }
  }
  float frame=0.;
  if(sash)frame=fLine(coord.y,.034,px.y);
  if(siding){
    frame=max(frame,fLine(abs(coord.y)-span.y*.25,.015,px.y));
    frame=max(frame,fLine(abs(coord.x)-span.x/6.,.014,px.x));
  }
  if(id==0||id==2||id==7)frame=fLine(coord.x,.028,px.x);
  if(id==2)frame=max(frame,max(fLine(coord.y-span.y*.20,.033,px.y),
                             fLine(abs(coord.x)-span.x*.24,.016,px.x)));
  // Leave vertical resolution intact on oblique faces. The alpha mip
  // already includes partial panes in the neighbouring bay and storey.
  float aperture=siding?mix(opening,.36,coarse):mix(photo.a,opening,focus);
  float glass=aperture*(1.-.91*frame*(1.-coarse));
  float lintel=fCover(.15-min(p.x,w-p.x),px.x);
  float trim=max(lintel,fCover(.48-(fBlock.z-p.y),px.y));
  glass*=1.-trim*.9;
  #ifdef FACADE_HIGH
  if(nearField>0. && glass>.1 && aircon<.2) {
    // Sample a second interior in the same architectural family. Its
    // furniture shifts behind the outer glazing and fixed metalwork.
    int next=int(mod(index.x+1.+floor(jitter*3.),repeatSize.x));
    if(id==1 && (fCondensers[slot.y] & (1<<next))!=0)next=2;
    vec2 other=fBounds[id*8+next].xy;
    vec2 inner=pane-clamp(.147*ray.xy/max(.24,ray.z)/span,vec2(-.215),vec2(.215));
    vec2 lookup=(vec2(float(next)+other.x,float(slot.y)+yb.x)+
        clamp(inner,vec2(-.445),vec2(.445))*vec2(other.y,yb.y))/repeatSize;
    vec3 room=textureGrad(fAtlas,vec3(lookup,float(id)),ux,uy).rgb;
    float blend=smoothstep(.04,.23,min(edge.x,edge.y))*(1.-frame);
    scan=mix(scan,room,nearField*blend*glass*(id==0?.38:.68));
  }
  #endif
  vec3 tone=mix(vec3(.78,.71,.63),vec3(1.12,1.15,1.21),b);
  if(id==1)tone=mix(vec3(.58,.52,.48),vec3(1.21,1.27,1.24),b);
  if(id==5||id==7)tone=mix(vec3(.51,.56,.65),vec3(1.12,1.1,.99),b);
  vec3 albedo=scan*tone*(.82+c*.51+stain*.26);
  vec3 stone=fStone(style,key);
  s.slope=vec2(0.);
  if(siding) {
    // Painted lapped boards with the lower edge proud of the next course.
    vec3 paint=mix(vec3(.54,.6,.6),vec3(.81,.778,.675),b);
    if(c<.39)paint*=mix(vec3(.68,.71,.59),vec3(.52,.64,.78),a);
    float joint=fRepeat(p.y,.178,.008,px.y);
    float drip=fRepeat(p.y-.014,.178,.011,px.y);
    float brush=fGrain(p,vec2(.057,.82),px).r;
    float plinth=1.-smoothstep(.41,.62,p.y);
    paint*=(1.+brush*.26+stain*.45-joint*.61-drip*.31);
    paint=mix(paint,vec3(.18,.16,.135),plinth);
    float frameBoard=fCover(.094-max(-edge.x,-edge.y),max(px.x,px.y));
    float shutter=fCover(.56+edge.x,px.x)*fCover(-edge.x-.12,px.x)*fCover(edge.y,px.y);
    float rib=fRepeat(p.y,.065,.016,px.y);
    paint=mix(paint,vec3(.036,.051,.046)*(.68+.53*rib),shutter);
    paint=mix(paint,vec3(.73,.70,.63),frameBoard);
    albedo=mix(paint,scan*(.72+.46*b),opening);
    albedo=mix(albedo,vec3(.72,.70,.64),frame*opening);
    s.slope.y=(joint*.41-drip*.21-.048)*(1.-opening);
  }
  // Separate diffuse and tangent normals. Sample at surveyed metre scale,
  // with a different patch of the wall for every parcel.
  if(!siding && !clearWall && id!=7 && nearField>0. && glass<.97) {
    bool brick=id==1 || id==3;
    vec2 local=p*.5+vec2(key*23.,fUp.w);
    float mask=(1.-opening)*(1.-aircon)*nearField;
    float layer=brick?2.:0.;
    vec3 colour=textureGrad(fMasonry,vec3(local,layer),mx,my).rgb;
    vec2 grain=textureGrad(fMasonry,vec3(local,layer+1.),mx,my).rg-.5;
    float textureValue=dot(colour,vec3(.24,.67,.09));
    // Warm shifted courses on old masonry. Protect the light stone trim.
    float masonry=brick?smoothstep(.005,.067,scan.r-scan.b):.0;
    float fleck=clamp(.48+textureValue*(brick?1.06:.94),.57,1.36);
    albedo*=mix(1.,fleck,mask);
    vec3 coursing=colour*colour*vec3(.77,.38,.30)*tone;
    float body=smoothstep(.028,.21,max(-edge.x-.112,-edge.y-.32));
    albedo=mix(albedo,coursing*(.82+.34*a),mask*masonry*(.47+.28*body));
    s.slope+=grain*mask*(brick?1.16:.77);
    float track=fGrain(p+key*6.,vec2(.38,.033),px).r;
    float runoff=smoothstep(-.09,.19,track)*smoothstep(.0,.47,edge.y+1.2);
    float jamb=1.-smoothstep(.13,.31,max(abs(edge.x),-edge.y));
    float lintelShadow=fCover(.155+edge.x,px.x)*smoothstep(.26,.52,-edge.y);
    float rim=max(jamb,.52*lintelShadow);
    albedo*=1.-mask*(.19*runoff+.26*rim);
  }
  // An office shares blinds and lights across a suite. Apartments vary
  // independently. Fade these patterns at their own projected sizes.
  float floorSeed=mix(.5,fHash(vec2(index.y,453.*a+8.)),resolved.y);
  bool home=sash||style==5;
  float suiteWidth=home?1.:2.+floor(a*3.);
  float suite=resolved.y*(1.-smoothstep(.31,.95,d.x/suiteWidth));
  vec3 tenant=fRandom3(vec2(floor(index.x/suiteWidth),index.y)+vec2(key*48.,fUp.w));
  float drop=mix(.26,smoothstep(.26,.97,tenant.x*.72+floorSeed*.28),suite);
  float blind=mix(.26,fCover(pane.y-.52+drop,px.y/span.y),resolved.y);
  float spec=clamp(dot(wall,eye),0.,1.);
  float facet=fract(key*27.57);
  float shadow=0.;
  float cap=0.;
  if(clearWall) {
    // An enamelled spandrel is behind the same outer glass as the vision
    // panel. Only the aluminium pressure caps interrupt the reflection.
    vec3 backing=mix(vec3(.009,.017,.026),vec3(.031,.049,.062),b);
    if(id==6)backing*=vec3(1.31,.95,.69);
    albedo=mix(backing,scan*(id==4?.238:.32),.28+.24*focus);
    albedo+=glass*blind*vec3(.085,.091,.097)*(.42+.84*tenant.y*suite);
    float upright=fRepeat(p.x,1./metric.x,id==4?.052:.084,px.x);
    float horizontal=fRepeat(p.y,h,.054,px.y);
    cap=max(upright,horizontal);
    float returnWidth=.055+.094*min(2.,abs(ray.x)/max(.25,spec));
    float reveal=fRepeat(p.x+sign(ray.x)*returnWidth,1./metric.x,returnWidth,px.x);
    shadow=max(reveal*.68,fRepeat(p.y+.103,h,.105,px.y));
    vec3 metal=id==6?vec3(.093,.077,.057):mix(vec3(.059,.076,.09),vec3(.36,.405,.42),facet);
    albedo=mix(albedo,metal,cap);
    glass*=1.-cap;
    s.slope+=vec2(.28*sign(ray.x)*upright,.29*horizontal)*(1.-coarse);
  }else if(!siding){
    // Recessed reveals, a sunlit projecting sill, and water travelling
    // down the pier below it. All use the measured edges of this window.
    float across=fCover(edge.x+.13,px.x);
    float sill=fLine(coord.y+span.y*.5+.082,.092,px.y)*across;
    float under=fLine(coord.y+span.y*.5+.282,.122,px.y)*across;
    float reveal=fLine(edge.x-.044,.122,px.x)*fCover(edge.y,px.y);
    float head=fLine(coord.y-span.y*.5+.116,.16,px.y)*across;
    shadow=max(head,reveal*.82)*(1.-coarse);
    float wash=stain*1.05;
    #ifdef FACADE_HIGH
      wash+=fGrain(p+key*14.,vec2(.058,.006),px).x*.67;
    #endif
    vec3 pigment=mix(vec3(.51,.418,.348),vec3(1.08,1.11,1.18),facet);
    if(sash) pigment=mix(vec3(.42,.47,.53),vec3(1.21,1.46,1.71),facet);
    float age=.82+.18*smoothstep(.0,29.,p.y)+clamp(wash,-.34,.21)-.40*under*resolved.y;
    albedo*=mix(pigment*age,vec3(.55),glass);
    albedo=mix(albedo,stone*.9,sill*resolved.y*(sash?.52:.29));
    albedo*=1.-.54*shadow;
    albedo+=glass*blind*vec3(.106,.105,.102)*(.42+.73*floorSeed);
    s.slope+=vec2(-.32*sign(coord.x)*reveal,.39*sill-.34*under)*(1.-coarse);
  }
  // Refinish the photos between openings. The shot noise, staining and
  // printed profiles remain in place under a local stone or enamel coat.
  if(fRegion>.5 && !clearWall && !siding){
    float grey=dot(albedo,vec3(.255,.66,.085));
    float wash=1.-glass*.95;
    if(fRegion<1.5){
      vec3 paint=mix(vec3(.765,.802,.833),vec3(1.14,1.11,1.01),a);
      float joint=fRepeat(p.y,h,.088,px.y);
      float drip=fRepeat(p.y-.18,h,.051,px.y);
      vec3 panel=paint*(grey*(sash?1.36:1.)+.016+.038*c);
      albedo=mix(albedo,panel*(1.-.34*joint-.13*drip),wash*(sash?.91:.58));
      if(id==5||id==7){
        float fascia=fCover((.35+c*.43)-mod(p.y,h),px.y);
        albedo=mix(albedo,panel*(.44+.56*a),fascia*wash*(1.-coarse)*.58);
      }
    }else if(fRegion<2.5){
      vec3 sand=mix(vec3(.9,1.,1.05),vec3(1.18,1.06,.82),c);
      albedo=mix(albedo,sand*(grey*1.12+.038),wash*.74);
    }else if(fRegion>3.5){
      albedo=mix(albedo,(grey*(sash?1.37:1.11)+.038)*vec3(1.14,1.04,.875),wash*.81);
    }else if(id==1||id==3){
      albedo=mix(albedo,grey*vec3(1.2,1.,.74),wash*(.31+.52*c));
    }
  }
  float bright=fDay*(.55+.45*fDay);
  float fresnel=.048+(clearWall?.52:.29)*pow(1.-spec,4.);
  vec3 light=vec3(0.);
  if(glass>.005||clearWall) {
    vec3 r=fRandom3(index+vec2(61.*key,fUp.w));
    float chip;
    float lost=fShards(pane,r,px/span,clamp(1.-fDamage.x+.23*fDamage.y,0.,1.),chip);
    vec3 glazed=wall;
    if(clearWall){
      vec2 warp=sin(pane*6.283)*vec2(.0037,.0022)+vec2(.0005,.0041)*(r.z-.5);
      vec3 tangent=vec3(-wall.z,0.,wall.x);
      glazed=normalize(wall+(warp.x*tangent+vec3(0.,warp.y,0.))*(1.-coarse));
    }
    vec3 reflected=fCityReflection(eye,glazed,pos,jitter,a,max(px.x,px.y));
    float film=clearWall?.14+c*.34:id==7?.184:.081;
    vec3 coat=clearWall?mix(vec3(.37,.616,.961),vec3(.737,.922,.878),b):vec3(.79,.936,1.06);
    if(id==6)coat=mix(vec3(.765,.67,.547),vec3(.71,.824,.921),b);
    vec3 shine=reflected*(film+fresnel)*coat*(.83+.34*jitter)*(.58+shelter*.42);
    shine*=.88+floorSeed*.23+.31*(tenant.y-.5)*suite;
    // Office hours apply to a whole floor. Adjacent panes of a single
    // tenancy share the colour temperature but keep separate shade drops.
    float occupancy=tenant.z+(floorSeed-.5)*(home?.22:mix(.81,.24,bright));
    if(!home){
      occupancy+=(.23*c-.18)*(1.-bright);
      r.z=mix(r.z,.34+.66*tenant.y,.81);
    }
    float lamp=smoothstep(.52+.37*bright,.65+.35*bright,occupancy)
               *smoothstep(.15,.38,jitter)*smoothstep(.51,.93,fDamage.x);
    vec3 room=fInterior(pane,span,ray,r,lamp,focus*nearField,px,home,bright);
    room*=.57-.19*bright;
    // The inside return occludes the room at grazing angles. The printed
    // glass remains the outer plane. Blinds and the room ray sit behind it.
    vec2 inset=coord-.127*ray.xy/max(.19,ray.z);
    vec2 vis=span*.5-abs(inset);
    float depth=mix(1.,fCover(vis.x,px.x)*fCover(vis.y,px.y),focus*nearField);
    float rim=1.-smoothstep(.0,.147,min(edge.x,edge.y));
    float occlusion=(1.-focus*rim*(clearWall?.21:.61))*(1.-shadow*.49);
    vec3 interior=mix(vec3(.067,.047,.026)*(1.-bright)+vec3(.009,.012,.015)*bright,room,suite);
    // Operable bronze bays retain heavier opaque spandrels. Laminated
    // curtain walls vary from deep enamel to an almost continuous mirror.
    float mirror=clearWall?mix(1.-cap,glass,id==6?.74:.35+.44*facet):glass;
    light=(shine*mirror*(1.-lost)+interior*glass*depth*(1.-lost*.95))*occlusion;
    light+=vec3(.34,.46,.58)*chip*(.29+.71*bright)*glass;
    albedo=mix(albedo,albedo*mix(.53,.88,depth)*occlusion,glass*nearField);
    albedo=mix(albedo,vec3(.010,.008,.006),glass*lost);
    glass*=1.-lost;
    s.slope+=vec2(jitter-.5,pane.y)*.008*glass*focus;
  }
  albedo*= (1.+.16*(jitter-.5)*glass+.21*stain)*(.63+.37*smoothstep(-1.,5.3,p.y));
  s.color=mix(albedo,stone*(.57+.4*a),trim*.56);
  // Deepened returns at structural bays break up long, flush elevations.
  // Anchor these to whole measured bays so a pier never cuts through a
  // window. Keep a filtered shadow beside the smaller metal pressure cap.
  if(!siding && bays>=5. && fBlock.z>11.) {
    float group=2.+floor(facet*4.);
    float pitch=group/metric.x;
    float halfPier=clearWall?.083+.13*a:id==7?.15:.206+.17*a;
    float projection=clearWall?.28+.32*c:.26+.23*b;
    float side=sign(ray.x);
    float jambWidth=projection*min(2.4,abs(ray.x)/max(.24,spec));
    float pier=fRepeat(p.x,pitch,halfPier,px.x);
    float cheek=fRepeat(p.x+side*(halfPier+.5*jambWidth),pitch,.5*jambWidth,px.x);
    float shade=0.;
    #ifdef FACADE_HIGH
      float castWidth=projection*min(2.3,abs(sun.x)/max(.23,sun.z));
      shade=fRepeat(p.x+sign(sun.x)*(halfPier+.5*castWidth),pitch,.5*castWidth,px.x)
            *smoothstep(.03,.31,sun.z)*fDay;
    #endif
    float scale=(1.-smoothstep(.25,.82,px.x/pitch))*(1.-nearField*.56);
    if(id==7 || (clearWall && facet>.68))scale*=.28;
    vec3 rib=clearWall?(id==6?vec3(.092,.082,.071):mix(vec3(.088,.129,.168),vec3(.34,.38,.397),b)):stone;
    float profile=clamp(pier+cheek,0.,1.)*scale;
    s.color=mix(s.color,rib*(1.+.52*stain),profile*(clearWall?.91:.49));
    s.color*=1.-(.37*cheek+.39*shade)*scale;
    s.slope.x+=side*.57*cheek*scale;
    light*=1.-profile*.89;
    glass*=1.-profile;
  }
  // Perimeter ventilation and a projecting drip edge above each transfer
  // floor. Vary the spacing by tower, keeping the same height on every face.
  if((clearWall||id==7) && fBlock.z>74. && c>.18) {
    float period=(15.+floor(b*10.))*h;
    float pitch=fBlock.z-p.y;
    float centre=(.5+floor(a*3.))*h;
    float vent=fRepeat(pitch-centre,period,h*.393,px.y)*.85;
    float lip=fRepeat(pitch-centre+.45*h,period,.18,px.y);
    float slot=fRepeat(p.y,.31,.074,px.y);
    float post=fRepeat(p.x,2./metric.x,.078,px.x);
    float shade=fRepeat(pitch-centre-.49*h,period,.25,px.y);
    vec3 louver=id==6?vec3(.079,.065,.054):vec3(.066,.082,.091);
    s.color=mix(s.color,louver*(.33+slot*.89+post*1.44),vent);
    s.color=mix(s.color,stone*1.16,lip);
    s.color*=1.-shade*.55;
    light*=1.-max(vent,max(lip,shade*.61));
    glass*=1.-max(vent,lip);
  }
  // Retain the shadow line of the stonework outside the fitted range.
  // These align with the drip edges of corniceKit and beltKit. Filter them
  // in wall metres so that a distant roof reads as a single continuous lip.
  if(!siding && id<=3 && fBlock.z>7. && p.y>5.8){
    float roof=fBlock.z-p.y;
    float floorY=floor(p.y/h+.5);
    float belt=p.y-floorY*h;
    bool course=floorY==2. || (floorY>2. && mod(floorY,id==2?2.:5.)==0.);
    float fade=(1.-smoothstep(.32,.94,nearField))*(1.-smoothstep(.68,2.79,px.y));
    float moulding=fLine(roof-.39,.34,px.y);
    float lightLip=fLine(roof-.174,.084,px.y)+.43*fLine(roof-.54,.054,px.y);
    float undercut=fLine(roof-.83,.16,px.y)+.56*fLine(roof-.298,.05,px.y);
    if(course && floorY*h>=6.25 && floorY*h<fBlock.z-1.){
      moulding+=fLine(belt+.069,.191,px.y);
      lightLip+=.85*fLine(belt-.054,.062,px.y);
      undercut+=.93*fLine(belt+.349,.123,px.y);
    }
    vec3 ashlar=mix(stone,vec3(.51,.419,.305),.68)*(1.+.26*stain);
    s.color=mix(s.color,ashlar,.52*moulding*fade);
    s.color*=1.+(.28*lightLip-.55*undercut)*fade;
    s.slope.y+=(lightLip-undercut)*.21*fade;
  }
  s.emission=light;
  s.rough=mix(.772,.168+.12*a,glass);
  s.metal=mix(clearWall?.21:.021,.24,glass);
  s.environment=.47-.35*glass;
  s.room=vec3(pane-.072*ray.xy/max(.22,ray.z),jitter);
  float roomHeat=.42+.58*smoothstep(.04,.84,jitter);
  float reveal=smoothstep(-.015,.15,min(edge.x,edge.y));
  s.opening=opening*(1.-frame*.93)*roomHeat*(.21+.79*reveal);
  if(fStorm>.012) {
    float wet=fStorm*(.53+.47*shelter);
    s.color*=1.-wet*(.31-.24*glass);
    s.rough*=1.-wet*(.41-.24*glass);
    s.environment+=.14*wet;
    #ifdef FACADE_HIGH
      if(nearField>0.){
        vec4 rivulet=fGrain(p+vec2(fUp.w,fClock*.56),vec2(.72,.106),px);
        float streak=smoothstep(.097,.26,rivulet.r)*wet*nearField;
        s.slope+=streak*vec2(.23,.058)*rivulet.yz;
        s.emission+=vec3(.061,.068,.079)*streak*glass*fDay;
      }
    #endif
  }
}
`
