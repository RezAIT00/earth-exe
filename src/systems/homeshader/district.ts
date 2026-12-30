import {Finish as F} from '../homes/contract'

// Visible from several blocks away, a house still uses the photographed
// finish, metric course width, paint, wetness and the actual damaged slab.
// A far pane no longer needs a projected room, relief or a lot lookup.
export const districtShade=/* glsl */`
  int code=int(vHousePart.x+.5);
  float seed=vHousePart.y;
  float loss=vHousePart.z;
  float heat=vHousePart.w;
  float day=hWeather.x,wet=hWeather.y;
  vec2 du=dFdx(vHouseUV),dv=dFdy(vHouseUV);
  vec2 footprint=abs(du)+abs(dv);
  float y=vHouseRest.y;
  if(code==${F.Glass}||code==${F.Frosted}){
    vec3 U,V;
    houseBasis(dFdx(-vViewPosition),dFdy(-vViewPosition),du,dv,U,V);
    vec3 axis=inverseTransformDirection(normal,viewMatrix);
    vec3 centre=-vViewPosition+U*(.5-vHouseUV.x)+V*(.5-vHouseUV.y);
    centre=cameraPosition+centre*mat3(viewMatrix);
    float bay=floor((dot(centre.xz,vec2(axis.z,-axis.x))+seed*8.)/2.84+.5);
    float key=homeHash(vec2(bay,floor((centre.y+.17)/2.98)+dot(floor(axis.xz+.5),vec2(3.,4.)))+seed*95.);
    float lamp=step(.32,fract(key*29.73))*(1.-smoothstep(.11,.38,loss))*(1.-smoothstep(.085,.68,day));
    float room=fract(key*9.137);
    vec3 light=mix(vec3(1.,.43,.135),vec3(.81,.82,.75),room*.91);
    float grazing=pow(1.-clamp(dot(normal,normalize(vViewPosition)),.055,1.),3.25);
    vec3 glass=mix(vec3(.003,.007,.012),vec3(.044,.061,.077),day);
    totalEmissiveRadiance+=glass*(.673+.612*room+.69*grazing)+light*lamp*(.132+.461*key);
    diffuseColor.rgb=vec3(.012,.015,.022);
    vec2 sill=min(vHouseUV,1.-vHouseUV);
    vec2 bar=1.-smoothstep(vec2(.013),vec2(.047)+footprint,sill);
    vec2 visible=1.-smoothstep(vec2(.102),vec2(.418),footprint);
    diffuseColor.rgb+=.154*max(bar.x*visible.x,bar.y*visible.y);
  }else{
    float rough=.72,metal=.0;
    vec2 slope=vec2(0.);
    houseCladding(code,seed,350.,du,dv,max(footprint,vec2(.00001)),diffuseColor.rgb,rough,metal,slope);
    float facing=(normal*mat3(viewMatrix)).y;
    float garden=.624+.376*smoothstep(.09,.89,y);
    diffuseColor.rgb*=garden*(1.-wet*clamp(.31+facing,0.,1.)*.285);
    if(code==${F.Lamp})totalEmissiveRadiance+=vec3(1.47,.78,.34)*(1.-smoothstep(.16,.71,day));
  }
  // Approximate the broad ground and sky bounce of the close material.
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.089,.106,.133)*day*(1.-.37*wet);
  if(loss>.015||heat>.005){
    vec2 p=vHouseRest.xz+vHouseRest.y*vec2(.357,-.439);
    float cinder=textureLod(hFinishes,vec3(p*.035+seed,4.),4.83).g;
    float black=smoothstep(.17,1.2,.49*loss+.64*heat+clamp((.51-cinder)*11.,-.42,.42));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.082+vec3(.015,.011,.009),black);
    totalEmissiveRadiance*=1.-black*.87;
    totalEmissiveRadiance+=vec3(.57,.067,.009)*smoothstep(.51,1.,heat)*smoothstep(.51,.578,cinder);
  }
`
