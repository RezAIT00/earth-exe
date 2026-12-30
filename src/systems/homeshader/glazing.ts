export const glazing = /* glsl */ `
// Inward rays intersect a furnished box before sampling the image taken at its
// centre. The trees outside reflect around the pane normal independently.
vec3 homeView(vec3 d,float layer,float turn,float lod) {
  d=normalize(d);
  vec2 uv=vec2(atan(d.x,d.z)*.15915494+turn,asin(clamp(d.y,-1.,1.))*.31830989+.5);
  vec3 x=textureLod(hViews,vec3(uv,layer),lod).rgb;
  x*=x;
  return x/(1.-.83*x);
}

vec3 homeRoom(vec2 pane,vec2 slope,float which,float turn,float lod) {
  vec2 halfRoom=vec2(2.17,1.42);
  vec2 side=(halfRoom-sign(slope)*pane)/max(abs(slope),vec2(.0001));
  float reach=min(3.72,min(side.x,side.y));
  vec3 ray=vec3(pane+reach*slope,reach-1.78);
  return homeView(ray,which,turn,lod);
}

// The far shell retains whole panes but omits the two projecting sash
// planes. Integrate the missing painted rails at their actual depths. At
// shallow angles the meeting rail crosses the glass before the muntins.
vec3 homeSash(vec3 glass,vec2 uv,vec2 size,vec2 slope,vec2 px,float seed,float fill,float distanceM) {
  #ifdef HOUSE_LOW
    float weight=smoothstep(27.,56.,distanceM);
  #else
    float weight=smoothstep(57.,111.,distanceM);
  #endif
  if(weight<.001 || size.y<.73 || size.x<.41) return glass;
  int style=8;
  #ifdef HOUSE_LOTS
    int site=houseMatch(seed);
    if(site>0)style=int(houseData(site+4).z);
  #endif
  bool prairie=(style&1)!=0;
  float line=prairie?.675:.487;
  vec2 q=(uv-.5)*size;
  vec2 footprint=max(vec2(.012),px*size);
  float meeting=homeBand(q.y-slope.y*.06-(line-.5)*size.y,.052,footprint.y);
  vec2 front=q-slope*.064;
  vec2 edge=abs(front)-.5*size;
  float jamb=homeBand(edge.x+.026,.066,footprint.x);
  float end=homeBand(edge.y+.024,.059,footprint.y);
  vec2 grid=q-slope*.044;
  float mid=(style>>3)==3 && size.x>.68?size.x*.157:0.;
  float bar=homeBand(abs(grid.x)-mid,.024,footprint.x);
  float lower=prairie?smoothstep(-footprint.y,footprint.y,grid.y-(line-.5)*size.y):1.;
  float crossRail=homeBand(grid.y-(prairie?.335:.252)*size.y,.023,footprint.y);
  if((style>>3)==2)crossRail+=homeBand(grid.y+.258*size.y,.022,footprint.y);
  float cover=1.-(1.-meeting)*(1.-end)*(1.-jamb)*(1.-bar*lower)*(1.-crossRail);
  vec3 frame=(style&4)==0?vec3(.491,.465,.408):vec3(.068,.073,.071);
  // Oblique panes can occupy just a handful of pixels. The dark glazing
  // bed and the two return faces stay visible between the painted rails.
  float soft=1.-.33*smoothstep(.078,.338,max(px.x,px.y));
  return mix(glass,frame*fill,cover*weight*soft);
}

vec3 homePane(bool frosted,vec3 N,vec3 eye,vec3 U,vec3 V,vec2 size,float distanceM,
              vec2 px,float day,float wet,float seed,float loss,inout vec2 ripple) {
  vec2 uv=vHouseUV;
  float night=1.-smoothstep(.085,.68,day);
  // Project the physical centre onto the wall. Adjoining panes in the same
  // room see different parts of one panorama.
  vec3 centre=-vViewPosition+U*(.5-uv.x)+V*(.5-uv.y);
  centre=cameraPosition+centre*mat3(viewMatrix);
  vec3 facade=inverseTransformDirection(N,viewMatrix);
  bool rooflight=abs(facade.y)>.55;
  vec2 along=vec2(facade.z,-facade.x);
  float station=dot(centre.xz,along)+seed*8.;
  float bay=floor(station/2.84+.5);
  float key=homeHash(vec2(bay,floor((centre.y+.17)/2.98)+dot(floor(facade.xz+.5),vec2(3.,4.)))+seed*95.);
  float lamp=step(.32,fract(key*29.73))*(1.-smoothstep(.11,.38,loss));
  float privateRoom=fract(key*9.137);
  vec3 light=mix(vec3(1.,.43,.135),vec3(.81,.82,.75),privateRoom*.91);
  float powerLevel=lamp*night;
  float facing=max(.055,dot(N,eye));
  float fresnel=pow(max(.0,1.-facing),3.25);
  float roomKind=rooflight?1.:fract(key*13.9);
  float fogged=frosted?1.:0.;
  float fill=.024+day*(.884-.381*wet);
  vec3 farColour=mix(vec3(.003,.007,.012),vec3(.044,.061,.077),day);
  farColour*=.673+.612*privateRoom+.69*fresnel;
  farColour+=light*powerLevel*(.132+.461*key);
  float visible=1.-smoothstep(205.,336.,distanceM);
  if(visible<=.001) return farColour;
  float lod=max(.0,log2(max(px.x,px.y)*68.));
  vec2 tangent=vec2(dot(U,eye),dot(V,eye))/size;
  vec2 slope=clamp(-tangent/facing,vec2(-5.),vec2(5.));
  vec2 pane=(uv-.5)*clamp(size,vec2(.24),vec2(2.45,2.18));
  pane.x+=clamp(station-bay*2.84,-1.,1.);
  pane.x=clamp(pane.x,-2.12,2.12);
  float which=min(3.,floor(key*4.));
  float turn=fract(key*31.27);
  #ifdef HOUSE_LOW
    float detailed=1.-smoothstep(59.,133.,distanceM);
  #else
    float detailed=1.-smoothstep(107.,198.,distanceM);
  #endif
  // Keep the room tint and occupancy after the box projection is smaller
  // than a few pixels. The two closer parallax planes remain independent.
  vec3 wall=mix(vec3(.009,.015,.024),vec3(.052,.055,.057),privateRoom)*day;
  wall*=1.-.34*wet;
  wall+=vec3(.003)+light*powerLevel*(.137+.391*turn);
  if(detailed>.001 && !rooflight) {
    vec3 room=homeRoom(pane,slope,which,turn,lod+fogged*4.7);
    vec3 interior=room*(vec3(.096,.105,.11)*day*(1.-.46*wet)+vec3(.005)+light*powerLevel*.99);
    wall=mix(wall,interior,detailed);
  }

  // Drapes behind the glass have a second, shallower parallax plane. Others
  // have a part-drawn Venetian blind, with a bottom rail and two lift cords.
  vec2 shade=uv+slope*.061/size;
  float hem=shade.y-(.19+.81*fract(61.85*key));
  vec3 cloth=mix(vec3(.73,.605,.46),vec3(.86,.9,.87),turn);
  cloth*=vec3(.002)+day*(.27-.105*wet)+powerLevel*light*.63;
  if (roomKind<.332&&!frosted) {
    float pitch=clamp(31.*size.y,12.,64.);
    float slat=fract(shade.y*pitch);
    float aa=1.-smoothstep(.19,.78,px.y*pitch);
    float ridge=mix(.79,.57+.46*slat,aa);
    ridge*=1.-.36*smoothstep(.26,.49,slat)*aa;
    float stringEdge=abs(abs(shade.x-.5)-.338);
    ridge*=1.-.3*(1.-smoothstep(.002,.004+px.x,stringEdge));
    vec3 blind=cloth*ridge;
    blind*=1.-.36*(1.-smoothstep(.006,.016+px.y,hem));
    wall=mix(wall,blind,.93*smoothstep(-px.y,px.y+.001,hem));
  } else if (roomKind<.724 || frosted) {
    float x=abs(shade.x-.5);
    float edge=privateRoom*.286+.071*sin(3.11*shade.y);
    float fullness=smoothstep(edge-.007,edge+.018+px.x,x);
    float folds=shade.x*86.+sin(shade.y*2.9+key*21.)*1.24;
    float rippleShade=(.235*sin(folds)+.074*sin(2.*folds+.6))*(1.-smoothstep(.016,.092,px.x));
    wall=mix(wall,cloth*(.77+rippleShade),frosted?.48:fullness*.84);
  }
  wall=mix(wall,vec3(dot(wall,vec3(.27,.61,.12))),fogged*.58);
  // Dark edge seals, small deviations in the pane, and vertical rain tracks.
  vec2 edgeMetres=min(uv,1.-uv)*size;
  float border=min(edgeMetres.x,edgeMetres.y);
  float seal=smoothstep(.002,.024,border);
  vec2 warp=(uv-.5)*(.003+.011*turn);
  #ifndef HOUSE_LOW
    if (wet>.015 && distanceM<35.) {
      vec2 flow=pane*vec2(9.1,1.16)+vec2(key*11.,hWeather.z*.245);
      vec2 drops=textureLod(hRelief,vec3(flow,4.),lod).rg-.5;
      warp+=drops*wet*.19;
    }
  #endif
  ripple=warp;
  vec3 hit=reflect(-eye,normalize(N+vec3(warp,0.)));
  vec3 worldRay=inverseTransformDirection(hit,viewMatrix);
  // Approximate the reflected garden as an enclosure at street width.
  // Higher windows reflect more sky. A single mip-filtered panorama fetch
  // retains coloured treetops as the room projection fades.
  worldRay.y+=(centre.y-2.95)*.047;
  worldRay.xz+=along*clamp((station-bay*2.84)*.048,-.081,.081);
  vec3 reflection=homeView(worldRay,4.+step(.51,seed),.36+seed*.23,lod+fogged*2.9);
  reflection*=mix(vec3(.009,.02,.046),vec3(.705,.805,.874),day)*(1.-.49*wet);
  reflection/=1.+reflection*.22;
  float distant=smoothstep(20.,86.,distanceM);
  float sky=clamp(.325+.58*worldRay.y+.12*key,.0,1.);
  float green=dot(reflection,vec3(.223,.701,.076));
  reflection=mix(reflection,green*vec3(.783,.949,1.06),.27+.423*distant);
  reflection+=vec3(.05,.105,.175)*sky*day;
  wall*=1.-distant*day*(.433+.303*turn);
  float reflectance=.114+.432*fresnel+.061*turn;
  vec3 result=mix(wall,reflection,reflectance);
  result*=mix(vec3(1.),vec3(.691,.789,.863),distant*day);
  result*=mix(.39,1.,seal)*(.84+.16*smoothstep(.0,.089,border));
  if(rooflight) {
    // Pitched rooflights are sealed at the curb and braced by one metal
    // rail. Their glass reflects the sky over a shaded light well.
    vec2 width=px*size;
    float rim=max(homeBand(edgeMetres.x-.019,.042,width.x),
                  homeBand(edgeMetres.y-.022,.051,width.y));
    float bar=homeBand((uv.y-.5)*size.y,.036,width.y);
    vec3 well=vec3(.009,.016,.023)*day+light*powerLevel*.144;
    vec3 lite=well+reflection*vec3(.137,.197,.232)*(.64+.56*fresnel);
    result=mix(lite,vec3(.14,.139,.132)*fill,max(rim,bar));
  }else{
    result=homeSash(result,uv,size,slope,px,seed,fill,distanceM);
  }
  // A short radial fracture with a dark void in its centre. This uses pane
  // UVs so broken glass stays attached to the moving section.
  if (loss>.16) {
    vec2 offset=(uv-.25-.47*vec2(seed,fract(seed*23.)))*size;
    float radius=length(offset);
    float phase=atan(offset.y,offset.x)*1.918+sin(radius*42.)*.09;
    float shard=abs(fract(phase)-.5);
    float cracks=(1.-smoothstep(.003,.009+px.x,shard*radius))*smoothstep(.17,.51,loss);
    result+=vec3(.33,.36,.41)*cracks*(day+.05);
    result*=mix(.064,1.,smoothstep(loss*.54-.14,loss*.54+.08,radius+shard*.11));
  }
  return mix(farColour,result,visible);
}
`


