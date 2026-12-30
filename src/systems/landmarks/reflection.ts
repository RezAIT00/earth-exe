import {glazing} from '../sky/glass'

export const streets=/* glsl */`
${glazing}
  uniform sampler2D landScan,landStone,landName;
  uniform highp sampler2D landGrid,landBoxes;
  uniform vec4 landExtent;
  uniform vec3 landSun;
  uniform vec2 landLoaded;
  uniform float landSize,landStorm,landWater;

  // Mip selection uses continuous metre derivatives before the tile wraps.
  // Inset vertically by one filtered texel to prevent neighbouring layers
  // bleeding through the eight rows of the common architectural sheet.
  vec3 landPlate(vec2 uv,float layer,float mip){
    float lod=clamp(mip,0.,log2(landSize)-2.);
    float margin=.62*exp2(ceil(lod))/landSize;
    vec2 p=vec2(fract(uv.x),(layer+clamp(fract(uv.y),margin,1.-margin))*.125);
    return mix(vec3(.116,.135,.142),textureLod(landScan,p,lod).rgb,landLoaded.x);
  }
  vec3 landField(vec2 uv,float footprint) {
    return (textureLod(landStone,uv,clamp(log2(max(1.,512.*footprint)),0.,8.)).rgb-.5)*landLoaded.y;
  }
  float landId(vec2 p){
    vec2 st=(p-landExtent.xy)*landExtent.z;
    if(any(lessThan(st,vec2(0.)))||any(greaterThanEqual(st,vec2(1.))))return 0.;
    return dot(floor(textureLod(landGrid,st,0.).rg*255.+.5),vec2(1.,256.));
  }
  vec4 landBox(float id,int index){
    return texelFetch(landBoxes,ivec2((int(id)%128)*2+index,int(id)/128),0);
  }
  float landShadow(vec2 p,float h,float id,float reach){
    float neighbor=landId(p);
    if(neighbor==0.||neighbor==id||neighbor==landWater)return 0.;
    return smoothstep(-.08,.96,(landBox(neighbor,1).z-h)/reach);
  }
  vec3 landSky(vec3 dir,float pixel){
    float y=clamp(dir.y,0.,1.);
    float sun=max(dot(dir,landSun),0.);
    vec3 blue=glazingClouds(dir,landSun,pixel);
    float dusk=4.*landDay*(1.-landDay);
    // The photograph includes the broad halo. Putting the solar glint
    // inside this sky term allows nearer walls to eclipse it.
    blue=blue/(1.+.16*blue.g)+vec3(.57,.32,.138)*pow(sun,21.);
    blue+=vec3(3.8,2.63,1.44)*pow(sun,1400.)*(1.-landStorm);
    blue=mix(blue,vec3(1.43,.65,.28)*(.28+.9*pow(sun,4.)),dusk*exp2(-3.5*y)*.86);
    blue=mix(blue,vec3(.18,.23,.295)*(.72+.58*blue.b),landStorm);
    vec3 sky=mix(vec3(.014,.024,.049),blue,landDay*(.44+.56*landDay));
    vec3 ground=mix(vec3(.051,.067,.086),vec3(.118,.165,.206),smoothstep(-.65,-.14,dir.y));
    ground*=(.083+.917*landDay)*(1.-.49*landStorm);
    return mix(ground,sky,smoothstep(-.248,.029,dir.y));
  }
  // Sun reaches upper walls first. Glazed blocks return a cool band
  // of sky above the street, modulated by the photographed windows.
  vec3 landElevation(float u,float y,float rayY,float footprint,float direct,float finish){
    float style=floor(finish),seed=fract(finish);
    float lod=log2(max(1.,footprint*landSize/14.));
    vec3 plate=landPlate(vec2(u/(14.+seed*3.),y/15.+seed),style,lod);
    float value=dot(plate,vec3(.24,.67,.09));
    float high=smoothstep(6.,136.,y);
    direct*=(.27+.73*high)*(1.-landStorm);
    vec3 shade=mix(vec3(.265,.32,.382),vec3(.62,.77,.94),high);
    vec3 wall=plate*(shade+vec3(1.84,1.52,1.19)*direct);
    if(style==4.||style==6.||style==7.){
      float exposure=smoothstep(-.27,.094,rayY)*(.24+.76*high);
      vec3 horizon=mix(vec3(.034,.052,.075),vec3(.235,.348,.465),exposure);
      float grade=style==6.?.30:style==7.?.59:.94;
      wall=mix(wall,horizon*(.34+3.65*value)*grade,.63);
    }
    float row=landHash(floor(vec2(u*.23,y*.262))+seed);
    float room=(1.-smoothstep(.018,.107,value))*smoothstep(.79,.96,row);
    return wall*(.065+.935*landDay)*(1.-.52*landStorm)+vec3(.26,.146,.067)*room*(1.-landDay);
  }
  // Trace the reflected ray in the real district. The oriented slab test
  // recovers the point on the reflected facade and the correct window scale.
  vec3 landTrace(vec3 pos,vec3 ray,float id,float pixel,vec3 wall){
    vec3 local=vec3(0.);
    float coverage=0.;
    float ambient=(.091+.909*landDay)*(1.-.54*landStorm);
    vec3 origin=pos+wall*.72;
    // Keep close walls within reach while reducing gaps between the
    // later samples. Both tiers cover the first couple of city blocks.
    float start=5.,last=id;
    #ifdef LAND_HIGH
      const int count=15;
      const float growth=1.181, stride=5.6;
    #else
      const int count=8;
      const float growth=1.48, stride=6.;
    #endif
    float ground=ray.y<-.001?max(0.,-origin.y/ray.y):1.e5;
    for(int i=0;i<count;i++){
      if(start>ground||(origin.y>landExtent.w&&ray.y>=0.))break;
      vec3 testPoint=origin+start*ray;
      float index=landId(testPoint.xz);
      // The slab intersection covers the entire box. Consecutive grid
      // samples on that building cannot contribute a different hit.
      if(index!=0. && index!=id && index!=landWater && index!=last){
        last=index;
        vec4 info=landBox(index,1);
        if(info.z>0. && (ray.y<0.||origin.y<info.z)) {
          vec4 tower=landBox(index,0);
          mat2 axes=mat2(info.x,info.y,-info.y,info.x);
          vec2 p=axes*(origin.xz-tower.xy);
          vec2 v=axes*ray.xz;
          // Test both ends of the slab. The reflected ray can cross a
          // roof beyond this grid sample, or pass it just above the eave.
          vec2 inv=(step(vec2(0.),v)*2.-1.)/max(abs(v),vec2(.00001));
          vec2 centre=-p*inv,span=tower.zw*abs(inv);
          vec2 nearXZ=centre-span,farXZ=centre+span;
          float front=max(nearXZ.x,nearXZ.y);
          float top=ray.y<-.0001?(origin.y-info.z)/-ray.y:-1.;
          float t=max(front,max(top,1.));
          vec2 face=p+t*v;
          float y=origin.y+t*ray.y;
          if(t<=min(farXZ.x,farXZ.y)&&y<=info.z+.001&&y>=0.){
            if(top>=max(front,1.)){
              float roof=landField(face*.065,.001+pixel*.065).g;
              local=vec3(.205,.21,.222)*(.96+roof*.81)*ambient;
            }else{
              float axis=step(nearXZ.x,nearXZ.y);
              vec2 n=sign(face)*vec2(1.-axis,axis);
              float direct=max(0.,dot(axes*landSun.xz,n));
              float footprint=pixel*(1.+.0009*t)+.0038*t;
              local=landElevation(mix(face.y,face.x,axis),y,ray.y,footprint,direct,info.w);
            }
            // A nearby opaque wall hides both the sky and distant city.
            // Defer both texture reads until one of them can contribute.
            if(t<=147.)return local;
            coverage=1.-.66*smoothstep(147.,385.,t);
            break;
          }
        }
      }
      start=start*growth+stride;
    }
    if(coverage==0.&&ground<825.){
      vec2 p=origin.xz+ray.xz*ground;
      vec2 edge=abs((p-landExtent.xy)*landExtent.z-.5);
      float mapped=1.-smoothstep(.447,.50,max(edge.x,edge.y));
      if(mapped>0.&&landId(p)==landWater){
        // Open water is dark beneath a window and silvery towards the
        // horizon. The specular path follows the actual sun bearing.
        float shallow=pow(clamp(1.+ray.y,0.,1.),3.);
        float sun=max(0.,dot(ray*vec3(1.,-1.,1.),landSun));
        vec3 water=mix(vec3(.029,.085,.115),vec3(.50,.691,.824),shallow);
        water+=vec3(.97,.707,.425)*pow(sun,38.)*(1.-landStorm);
        local=water*ambient;
        coverage=.89*mapped*(1.-smoothstep(580.,825.,ground));
      }else if(ground<490.){
        float tile=landField(p*.11,.001+pixel*.11).r;
        vec3 pavement=vec3(.119,.128,.136)*(.68+tile*.83+.29*smoothstep(19.,154.,ground));
        local=pavement*ambient;
        coverage=1.-smoothstep(32.,490.,ground);
      }
    }
    vec3 env=glazingCity(pos,ray,landSky(ray,pixel),pixel);
    return mix(env,local,coverage);
  }

`
