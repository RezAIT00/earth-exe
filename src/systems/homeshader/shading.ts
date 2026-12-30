import { Finish as F } from '../homes/contract'

export const shading = /* glsl */ `
  int homeCode=int(vHousePart.x+.5);
  float homeSeed=vHousePart.y;
  float loss=clamp(vHousePart.z,.0,1.);
  float heat=clamp(vHousePart.w,.0,1.);
  float day=hWeather.x, wet=hWeather.y;
  float rangeM=length(vViewPosition);
  vec3 homeEye=vViewPosition/max(rangeM,.0001);
  vec2 hu=dFdx(vHouseUV),hv=dFdy(vHouseUV),pixel=max(abs(hu)+abs(hv),vec2(1e-6));
  vec3 homeU,homeV;
  houseBasis(dFdx(-vViewPosition),dFdy(-vViewPosition),hu,hv,homeU,homeV);
  vec2 span=max(vec2(length(homeU),length(homeV)),vec2(.00001));
  vec3 restX=dFdx(vHouseRest),restY=dFdy(vHouseRest);
  vec2 relief=vec2(0.);
  float homeAO=1.;
  bool transparentPane=homeCode==${F.Glass} || homeCode==${F.Frosted};
  metalnessFactor=.0;
  if (transparentPane) {
    bool frosted=homeCode==${F.Frosted};
    vec3 radiance=homePane(frosted,normal,homeEye,homeU,homeV,span,rangeM,pixel,day,wet,homeSeed,loss,relief);
    totalEmissiveRadiance+=radiance;
    diffuseColor.rgb=diffuseColor.rgb*.013+vec3(.002,.003,.005);
    roughnessFactor=frosted?.335:.119;
  } else if (homeCode==${F.Broken}) {
    // The aggregate has a world scale independent of the wreckage mesh.
    // Project steep sides along their dominant free axis. Matching explicit
    // gradients avoid sampling a coarser mip at every single shard edge.
    vec3 N=abs(inverseTransformDirection(normal,viewMatrix));
    mat3 axes=N.y>max(N.x,N.z)?mat3(1.):N.x>N.z?
      mat3(0.,1.,0.,0.,0.,1.,1.,0.,0.):mat3(1.,0.,0.,0.,0.,1.,0.,1.,0.);
    vec2 p=(axes*vHouseRest).xz;
    vec2 dx=(axes*restX).xz,dy=(axes*restY).xz;
    vec2 bed=p*.382+vec2(homeSeed,homeSeed*.43);
    vec3 rock=textureGrad(hRubble,bed,dx*.382,dy*.382).rgb;
    vec2 crag=textureGrad(hBrokenNormal,bed,dx*.382,dy*.382).rg*2.-1.;
    mat2 turn=mat2(.274,-.181,.181,.274);
    vec3 grit=textureGrad(hRelief,vec3(turn*p+homeSeed,11.),turn*dx,turn*dy).rgb;
    float deposit=textureGrad(hRelief,vec3(p*.083-homeSeed,9.),dx*.083,dy*.083).b;
    float oxide=smoothstep(.086,.337,grit.r-grit.g);
    float gritLevel=clamp(.59+deposit*.81,.61,1.19);
    vec3 slab=max(vec3(.021),rock*1.47-.117)*vec3(1.,.913,.819);
    vec3 dust=grit*grit*vec3(.814,.706,.624);
    vec3 earth=mix(slab,dust,.23+.32*deposit+.31*oxide);
    diffuseColor.rgb=earth*(.536+diffuseColor.rgb*2.13)*gritLevel*(1.-.53*wet);
    float fine=1.-smoothstep(29.,102.,rangeM);
    vec3 fissure=mat3(viewMatrix)*(vec3(crag.x,.0,crag.y)*axes);
    normal=normalize(normal+(fissure-normal*dot(normal,fissure))*(1.226*fine));
    roughnessFactor=.917-.326*wet;
    homeAO=.49+.31*smoothstep(.144,.56,grit.g);
  } else if (homeCode==${F.Lamp}) {
    float powered=(1.-smoothstep(.18,.48,loss))*(1.-smoothstep(.16,.71,day));
    vec3 filament=mix(vec3(1.,.426,.119),vec3(1.,.78,.421),homeSeed);
    totalEmissiveRadiance+=filament*powered*(2.41+1.86*pow(max(.0,dot(normal,homeEye)),3.));
    roughnessFactor=.31;
  } else {
    houseCladding(homeCode,homeSeed,rangeM,hu,hv,pixel,diffuseColor.rgb,roughnessFactor,metalnessFactor,relief);
    vec3 wallNormal=inverseTransformDirection(normal,viewMatrix);
    float height=vHouseRest.y;
    float exposure=clamp(.3+wallNormal.y+.19*dot(wallNormal.xz,hWind),.0,1.);
    float damp=wet*exposure;
    if (height<1.15) {
      float footprint=textureLod(hFinishes,vec3(vHouseRest.xz*.215,4.),2.).r;
      float stain=clamp(.49+(footprint-.5)*6.,.0,1.);
      float splash=1.-smoothstep(.164,.29+stain*.61,height);
      homeAO=1.-.64*(1.-smoothstep(.116,.61,height));
      float moss=(.034+.3*stain)*splash;
      diffuseColor.rgb*=vec3(1.)-vec3(.96,.74,1.24)*moss;
      diffuseColor.rgb*=mix(1.,homeAO,.65);
      damp=max(damp,splash*(.27+.47*wet));
    }
    // A film of water darkens porous finishes and fills roughness valleys.
    diffuseColor.rgb*=1.-damp*(.285-.175*metalnessFactor);
    roughnessFactor=mix(roughnessFactor,min(.198,roughnessFactor),damp*.71);
    #ifdef HOUSE_LOTS
      houseLocation(homeCode,homeSeed,loss,day,rangeM,wallNormal,pixel,diffuseColor.rgb,homeAO,totalEmissiveRadiance);
    #endif
  }
  vec3 adjusted=normal+homeU*(relief.x/span.x)+homeV*(relief.y/span.y);
  normal=normalize(adjusted);
  if (loss>.015 || heat>.005) {
    // Soot follows rising plumes. Keep the broad burn front and the small
    // incandescent seams in rest space even after a slab has fallen.
    vec2 p=vHouseRest.xz+vHouseRest.y*vec2(.357,-.439);
    float plume=textureLod(hFinishes,vec3(p*.035+homeSeed,4.),4.83).g;
    float grain=textureLod(hFinishes,vec3(p.yx*.153-homeSeed,4.),1.71).g;
    float soot=clamp(.48+(.5-plume)*13.+(.51-grain)*2.84,.0,1.);
    float burn=smoothstep(.35,1.23,.47*loss+.62*heat+.91*(soot-.47));
    float coating=transparentPane?.53:1.;
    float charred=burn*coating;
    vec3 charColour=diffuseColor.rgb*.106+vec3(.014,.011,.01)*(.63+grain);
    diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.22*loss),charColour,charred);
    totalEmissiveRadiance*=1.-.89*charred;
    if (heat>.52 && !transparentPane && homeCode!=${F.Lamp}) {
      float seam=(1.-smoothstep(.288,.426,grain))*smoothstep(.21,.84,burn);
      float fuel=(homeCode==${F.Brick} || homeCode==${F.Concrete} || homeCode==${F.Stone})?.19:1.;
      totalEmissiveRadiance+=vec3(1.39,.131,.008)*seam*fuel*smoothstep(.52,.99,heat);
    }
    roughnessFactor=mix(roughnessFactor,.915,charred);
    metalnessFactor*=1.-.77*charred;
  }
`

