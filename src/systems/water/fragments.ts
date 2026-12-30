import {lampFields,reflectedFlame} from './light'
import {harborCode} from './planar'
import { surfaceVaryings } from './vertices'
import { shoaling } from './shoal'
import {bows,rings} from './fountain-layout'

const fanWakes=bows.map(([x,z,bx,bz,ex,ez,n],i)=>
  `fanWake(point,vec2(${x}.,${z}.),vec2(${bx}.,${bz}.),vec2(${ex}.,${ez}.),${n}.,valves[${i+rings.length}],grain,s,wake);`
).join('\n      ')

const common = /* glsl */`
  #include <fog_pars_fragment>
  ${lampFields}
  uniform sampler2D waves;
  uniform float daylight, storm, dusk, flash;
  uniform vec3 sun, horizon;
  vec3 sunTint() {
    vec3 lamp=mix(vec3(.39,.58,.91),vec3(1.,.815,.604),smoothstep(.08,.57,daylight));
    return mix(mix(lamp,vec3(1.,.475,.176),dusk),vec3(.47,.62,.79),.83*storm);
  }
`
const output = /* glsl */`
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export const surfaceFragment = common + surfaceVaryings + /* glsl */`
  #ifdef LAKE_FETCH
    ${shoaling}
  #endif
  uniform samplerCube sky;
  uniform bool hasSky;
  uniform mat3 skyRotation;
  uniform sampler2D district;
  uniform float mapScale;
  uniform float seconds;
  uniform vec2 wind;
  uniform vec4 launch;
  #ifdef BURJ_LAKE
    uniform vec4 valves[7],pools[5];
    // Mix only the water that just emerged and its slow decaying wash.
    // The submerged steelwork is visible even after power has failed.
    void entrain(float d,float phase,vec2 normal,float steel,vec4 supply,float grain,inout vec2 s,inout vec4 wake){
      float source=exp(-d*d*.47);
      float trail=exp(-d*.186)*supply.w;
      float bubble=clamp(.5+.5*sin(d*3.-seconds*6.4+grain*3.),0.,1.);
      float diffuser=.5+.5*cos(phase);
      s+=normal*trail*(.031*bubble+.051*(grain-.5));
      wake.x+=trail*(.17+.13*bubble+source*.29)*(.58+grain*.72);
      wake.y+=supply.z*((.14+.86*diffuser*diffuser)*source*.87+exp(-d*.44)*.049);
      float rim=abs(d-.9);
      float rail=(1.-smoothstep(.19,.70,rim))*.63;
      float mount=(1.-smoothstep(.39,1.3,d))*(.29+.69*diffuser);
      wake.z=max(wake.z,max(steel,rail+mount*(1.-rail)));
    }
    // Both curved arrays share their control points and valve numbers with
    // the particle emitters. Project a water sample onto the array using
    // the chord as an initial estimate, followed by two tangent corrections.
    void fanWake(vec2 p,vec2 a,vec2 b,vec2 c,float count,vec4 valve,float grain,inout vec2 s,inout vec4 wake){
      if(any(greaterThan(abs(p-.5*(a+c)),.5*abs(c-a)+abs(b-.5*(a+c))+18.)))return;
      vec2 v=b-a,h=a-2.*b+c,q=p-a;
      float t=clamp(dot(q,c-a)/dot(c-a,c-a),0.,1.);
      for(int i=0;i<2;i++){
        vec2 u=v+t*h;
        t=clamp(t+.5*dot(q-t*(2.*v+t*h),u)/dot(u,u),0.,1.);
      }
      vec2 offset=q-t*(2.*v+t*h);
      float d=length(offset);
      if(d>18.)return;
      wake.w=max(wake.w,1.-smoothstep(13.,18.,d));
      entrain(d,t*6.2831853*(count-1.),offset/(d+.12),0.,valve,grain,s,wake);
    }
    vec4 lakeFoam(vec2 point,float grain,inout vec2 s){
      vec4 wake=vec4(0.);
      for(int j=0;j<5;j++){
        vec4 pool=pools[j];
        vec2 delta=point-pool.xy;
        float r=length(delta);
        if(r>pool.z+18.)continue;
        float outer=r-pool.z,inner=r-.595*pool.z;
        wake.w=max(wake.w,1.-smoothstep(10.,17.,outer));
        float offset=abs(outer)<abs(inner)?outer:inner;
        float d=abs(offset);
        float az=atan(delta.y,delta.x+.0001)-float(j)*.932;
        float phase=abs(outer)<abs(inner)?az*pool.w:(az-.45)*ceil(pool.w*.56);
        float spokes=1.-smoothstep(.18,.81,abs(sin(az*4.))*r*.25);
        float steel=.50*spokes*(1.-smoothstep(-.5,.7,outer));
        if(r<d+1.6){
          offset=max(0.,r-1.6);
          d=offset;
          phase=(az-.90)*(j==3?8.:5.);
        }
        entrain(d,phase,sign(offset)*delta/(r+.1),steel,valves[j],grain,s,wake);
      }
      ${fanWakes}
      return wake;
    }
  #endif
  #ifndef WATER_LOW
    uniform sampler2D cityColour, lowCloud, stormCloud;
    uniform vec2 weatherReady;
    uniform bool useCityColour;
    uniform mat4 worldClip;
    #if !defined(SPLASH) && !defined(TSUNAMI)
      ${harborCode}
    #endif
  #endif

  vec4 chart(vec2 uv) {
    vec2 edge=abs(uv-.5);
    return textureLod(district,uv,0.)*(1.-smoothstep(.484,.5,max(edge.x,edge.y)));
  }
  float obstruction(vec2 uv, vec2 stepUV, float rise, float d, float level) {
    vec3 height=chart(uv+stepUV*d).rgb;
    float y=level<.5 ? height.r : (level<1.5 ? height.g : height.b);
    return smoothstep(0.,6.+.078*d,y*510.-max(vPoint.y,0.)-d*rise);
  }
  // Closest confident roof hit. Keep the distance for projecting the sample
  // into the already-lit opaque scene. Widen the footprint on longer rays.
  void testTower(inout vec2 best,vec2 uv,vec2 dir,float rise,float d,float level) {
    float hit=obstruction(uv,dir,rise,d,level)*(1.-.38*smoothstep(135.,900.,d));
    if(hit>best.x)best=vec2(hit,d);
  }
  vec2 buildings(vec2 uv,vec3 ray) {
    float planar=max(.04,length(ray.xz));
    vec2 dir=ray.xz*mapScale/planar;
    float grade=max(.018,ray.y/planar);
    vec2 hit=vec2(0.);
    testTower(hit,uv,dir,grade,12.,0.);
    testTower(hit,uv,dir,grade,33.,1.);
    testTower(hit,uv,dir,grade,67.,1.);
    testTower(hit,uv,dir,grade,119.,2.);
    testTower(hit,uv,dir,grade,211.,2.);
    testTower(hit,uv,dir,grade,367.,2.);
    #ifndef WATER_LOW
      testTower(hit,uv,dir,grade,48.,1.);
      testTower(hit,uv,dir,grade,89.,1.);
      testTower(hit,uv,dir,grade,162.,2.);
      testTower(hit,uv,dir,grade,277.,2.);
      testTower(hit,uv,dir,grade,476.,2.);
      testTower(hit,uv,dir,grade,669.,2.);
    #endif
    return hit;
  }
  vec3 atmosphere(vec3 ray,float rough) {
    float y=clamp(ray.y,0.,1.);
    float mu=max(0.,dot(ray,sun));
    vec3 upper=mix(vec3(.59,.679,.73),vec3(.085,.19,.38),sqrt(y));
    if(hasSky) upper=textureLod(sky,skyRotation*vec3(ray.x,abs(ray.y),ray.z),1.25+rough).rgb;
    vec3 duskSky=mix(vec3(.16,.192,.29),vec3(1.38,.58,.169),pow(mu,6.));
    vec3 stormSky=vec3(.082,.122,.17)*(.72+.51*upper.g);
    #ifndef WATER_LOW
      // Match the dome's azimuth and log-radiance encoding. Explicit LOD
      // avoids a seam where the longitude crosses the texture wrap.
      vec2 bearing=normalize(sun.xz+vec2(.0001,0.));
      float h=max(.001,length(ray.xz));
      float lon=.5+atan(dot(ray.xz,vec2(-bearing.y,bearing.x)),dot(ray.xz,bearing)+.00001)*.15915494;
      if(dusk*weatherReady.x>.002) {
        float scale=clamp(.10658*length(sun.xz)/max(.052,sun.y),.47,2.4);
        vec2 coord=vec2(lon,atan(y*scale,h)*.63661977);
        vec3 sunset=(exp2(textureLod(lowCloud,coord,3.35+rough).rgb*6.)-1.)*.125;
        duskSky=mix(duskSky,sunset*mix(vec3(.62,.69,.87),vec3(1.04,.55,.263),pow(mu,4.)),weatherReady.x);
      }
      if(storm*weatherReady.y>.002) {
        vec2 coord=vec2(lon,atan(y*1.21,h)*.63661977);
        vec3 over=(exp2(textureLod(stormCloud,coord,3.24+rough).rgb*6.)-1.)*.125;
        float silver=dot(over,vec3(.25,.63,.12));
        stormSky=mix(stormSky,vec3(.07,.094,.122)*(.47+min(1.93,2.68*silver*silver))
          +vec3(.078,.11,.144)*smoothstep(.63,3.,silver),weatherReady.y);
      }
    #endif
    vec3 base=mix(vec3(.019,.031,.061),upper,daylight*daylight);
    base=mix(base,duskSky,.87*dusk);
    base=mix(base,stormSky*(.23+.82*daylight+1.24*flash),storm);
    return mix(horizon,base,smoothstep(-.021,.125,y));
  }
  // Shadow and reflection of the nearest hull. Its orientation and scale
  // are the same columns used by the launch instance matrix.
  float vessel(vec3 ray,inout vec3 colour) {
    float scale=length(launch.zw);
    vec2 rel=vPoint.xz-launch.xy;
    if(scale<.4 || dot(rel,rel)>4900. || vPoint.y>.2) return 0.;
    vec2 axis=launch.zw/scale, side=vec2(axis.y,-axis.x);
    vec2 p=vec2(dot(rel,side),dot(rel,axis))/scale;
    vec2 d=vec2(dot(ray.xz,side),dot(ray.xz,axis));
    float beam=mix(3.49,.31,smoothstep(4.1,11.5,p.y));
    float s=max(abs(p.x)-beam,max(-p.y-11.,p.y-11.3));
    float ao=.67*exp2(-.77*max(0.,s));
    vec2 inv=sign(d)/max(vec2(.001),abs(d));
    vec2 halfSize=vec2(3.12,10.4);
    vec2 a=(-p-halfSize)*inv,b=(-p+halfSize)*inv;
    vec2 nearSide=min(a,b),farSide=max(a,b);
    float t=max(0.,max(nearSide.x,nearSide.y));
    if(t<min(farSide.x,farSide.y)) {
      float y=max(0.,t*ray.y);
      vec2 at=p+d*t;
      float cabin=(1.-smoothstep(7.4,9.4,abs(at.y+.95)))*smoothstep(1.1,1.55,y);
      float pane=cabin*smoothstep(1.97,2.13,y)*(1.-smoothstep(3.28,3.53,y));
      float silhouette=1.-smoothstep(1.28+2.3*cabin,1.6+2.5*cabin,y);
      vec3 paint=mix(vec3(.018,.035,.058),vec3(.58,.58,.52),cabin);
      vec3 lighted=mix(vec3(.82,.414,.168),vec3(.041,.084,.123),smoothstep(.09,.74,daylight));
      vec3 reflected=mix(paint*(.067+.79*daylight),lighted,pane);
      colour=mix(colour,reflected,.91*silhouette);
    }
    return ao;
  }

  void main() {
    vec3 eye=cameraPosition-vPoint;
    float range=max(length(eye),.001);
    vec3 V=eye/range;
    vec2 uv=vPoint.xz*mapScale+.5;
    vec4 local=chart(uv);
    vec2 p=vFlow.xy;
    vec2 current=wind*seconds;
    #ifdef TSUNAMI
      p=vPoint.xz+vTravel*(vPoint.y+1.8)*.43;
    #endif
    // Several independently transported wave bands. Warp the short waves by
    // the long swell to make the crests bunch together in gusts.
    mat2 gust=mat2(.94868,.31623,-.31623,.94868);
    mat2 crosswind=mat2(.81915,-.57358,.57358,.81915);
    vec4 tide=texture2D(waves,crosswind*(p-current*.16)*vec2(.00084,.0014),-.45);
    vec4 fetch=texture2D(waves,gust*(p-current*.71+(tide.rg-.5)*9.)*vec2(.0051,.0042),-1.15);
    vec4 chop=texture2D(waves,crosswind*(p-current*.37+(fetch.rg-.5)*1.75)*vec2(.021,.017),-1.0);
    vec4 shortWave=texture2D(waves,gust*(p-current*.123+(chop.rg-.5)*.44)*vec2(.083,.059),-.72);
    #ifdef TSUNAMI
      float flowing=smoothstep(.002,.13,vFlow.w);
      vec2 turbulent=vFlow.xy+vec2(5.,2.6)*(fetch.rg-.5);
      chop=mix(chop,texture2D(waves,turbulent*vec2(.008,.021)),flowing);
      shortWave=mix(shortWave,texture2D(waves,(turbulent+chop.rg)*vec2(.049,.085)),flowing);
    #endif
    float ripple=smoothstep(50.,650.,range);
    vec2 slope=transpose(gust)*((fetch.rg-.502)*.128+(shortWave.rg-.502)*.216)
      +transpose(crosswind)*((chop.rg-.502)*.204+(tide.rg-.502)*.039);
    #ifndef WATER_LOW
      vec4 fine=texture2D(waves,crosswind*(p-current*.047)*vec2(.39,.32),-.49);
      slope+=transpose(crosswind)*(fine.rg-.502)*.118;
    #endif
    float cloud=fetch.b*.3+chop.b*.44+shortWave.b*.26;
    float lace=chop.a*.56+shortWave.a*.44;
    float air=0.,crest=0.,bore=0.,shade=1.;
    vec3 geometryNormal=normalize(vNormalWater);
    float bank=4.*local.a*(1.-local.a);
    float whitecap=smoothstep(.658-.13*storm,.92,.39*fetch.b+.24*chop.b+.31*shortWave.b+.06*chop.r+vFlow.z*.083);
    float background=.19*bank+(.54+.33*storm)*whitecap;
    #ifdef TSUNAMI
      vec2 drop=vec2(vFlow.y,vPoint.y+seconds*31.);
      vec4 curtain=texture2D(waves,drop*vec2(.030,.008));
      float thread=.68*curtain.b+.23*curtain.r+.09*curtain.a;
      if (vCurtain>.18+thread*.91+.18*(shortWave.a-.63)) discard;
      crest=clamp(vFlow.w,0.,1.);
      bore=smoothstep(.002,.09,vFlow.w);
      air=mix(background,vFlow.z,smoothstep(.0,.019,vFlow.w));
      float falling=.5+.5*dot(vTravel,geometryNormal.xz);
      air*=1.-.34*smoothstep(.22,.76,crest)*(1.56-thread);
      geometryNormal=normalize(mix(vec3(0.,1.,0.),geometryNormal,smoothstep(.0,.04,vFlow.w)));
      vec2 across=vec2(-vTravel.y,vTravel.x);
      vec2 driftUV=uv+across*mapScale*((fetch.g-.5)*29.+(chop.r-.5)*8.);
      vec4 lee=chart(driftUV-vTravel*mapScale*(18.+16.*fetch.b));
      float obstacle=smoothstep(vPoint.y-1.,vPoint.y+17.,max(lee.g,local.r)*510.);
      air+=bore*obstacle*(.29+.29*(1.-crest))*(.53+.76*chop.b);
      float stream=smoothstep(.4,.95,chop.b*.72+shortWave.b*.28+crest*.18);
      air+=stream*bore*mix(.17,.35,crest);
      // Aerated filaments survive at different depths. Break up the lip
      // along its arc, leaving windows of translucent green below the froth.
      vec4 frothBand=texture2D(waves,(vFlow.xy+2.1*(chop.rg-.5))*vec2(.026,.034),-1.01);
      vec4 micro=texture2D(waves,(vFlow.xy+.71*(frothBand.rg-.5))*vec2(.085,.119),-.96);
      float filament=.49*frothBand.b+.29*micro.b+.22*micro.a;
      float plume=.22+.78*smoothstep(.23,.6,falling);
      air+=bore*plume*((filament-.6)*1.27+.36*(thread-.52));
      air+=.12*smoothstep(.68,.99,crest);
      air*=1.-.21*plume*smoothstep(.32,.76,air);
      air+=.19*max(.0,vCurtain);
      // Long streaks run up the back of the swell and shear around towers.
      // In the shallower tail the same motion leaves a broken wake over land.
      float rear=bore*(1.-smoothstep(.33,.64,falling));
      float streak=smoothstep(.38,.87,.42*fetch.b+.37*chop.b+.21*frothBand.b);
      air+=rear*(.062+.34*streak+.11*crest)+.13*bore*(1.-local.a)*(1.-crest);
      lace=mix(lace,micro.a,.49*bore);
      cloud=mix(cloud,filament,.44*bore);
      slope+=(micro.rg-.5)*.284*bore;
      float underLip=smoothstep(.19,.67,crest)*(1.-smoothstep(.67,.96,crest));
      shade=1.-.65*underLip*max(dot(vTravel,geometryNormal.xz),0.);
    #elif defined(SPLASH)
      air=max(background,vFlow.z);
      float crown=step(1.,vFlow.w);
      float intensity=clamp((vFlow.w-crown)*1.11,0.,1.);
      crest=crown*intensity*.58;
      bore=intensity*(.14+.86*crown);
      vec3 face=normalize(cross(dFdx(vPoint),dFdy(vPoint)));
      geometryNormal=normalize(mix(geometryNormal,face,crown*intensity));
    #else
      vec4 lee=chart(uv-wind*mapScale*(3.+2.*chop.b));
      air=background+.21*local.a*(1.-lee.a);
    #endif
    #ifdef LAKE_FETCH
      vec4 surf=shoal(p,seconds,storm);
      float legible=1.-smoothstep(330.,1120.,range);
      geometryNormal.xz+=surf.yz*legible;
      float bubbles=smoothstep(.44,.94,lace+.63*(shortWave.b-.5)+.29*(fetch.r-.5));
      air+=surf.w*(.41+.92*bubbles)*legible;
      shade*=1.-.37*max(0.,-surf.y*3.)*legible;
    #endif
    #ifdef BURJ_LAKE
      float basin=1.-smoothstep(281.,435.,length(vPoint.xz-vec2(68.,199.)));
      vec4 wake=vec4(0.);
      if(basin>.0){
        wake=lakeFoam(vPoint.xz+.97*(chop.rg-.5),cloud,slope);
        air+=wake.x;
        slope*=1.-.41*basin*(1.-storm);
        geometryNormal.xz*=1.-.47*basin;
      }
    #endif
    slope*=(.68+.62*tide.b+.37*storm+.48*bore);
    vec3 N=normalize(geometryNormal+vec3(slope.x,.34*slope.y,slope.y));
    if (dot(N,V)<0.) N=-N;
    vec3 R=reflect(-V,N);
    float nv=clamp(dot(V,N),0.,1.);
    float fresnel=.031+.87*pow(1.-nv,4.35);
    float facing=clamp(dot(N,sun),0.,1.);
    vec3 L=sunTint();
    float visibility=1.;
    #ifndef WATER_LOW
      vec2 towardSun=sun.xz*mapScale;
      float blocked=obstruction(uv,towardSun,sun.y,23.,1.);
      blocked=max(blocked,obstruction(uv,towardSun,sun.y,67.,2.));
      blocked=max(blocked,obstruction(uv,towardSun,sun.y,141.,2.));
      blocked=max(blocked,obstruction(uv,towardSun,sun.y,246.,2.));
      visibility=1.-.88*blocked*(1.-.54*bore);
    #endif
    vec3 reflected=atmosphere(R,bore+storm*.84);
    #ifdef LAKE_FETCH
      // In a long, unobstructed view most of the slopes that reflect the
      // truest horizon are hidden behind the next wave. Short wavelets sample
      // the darker blue sky above it. Retain bright cloud and sun detail.
      float clearWater=smoothstep(.57,.96,daylight)*(1.-storm);
      float lowAngle=1.-smoothstep(.035,.51,max(V.y,0.));
      float reach=smoothstep(36.,490.,range);
      float leeSlope=clamp(.515+3.85*dot(N.xz,V.xz)+.82*(tide.g-.5),.0,1.);
      float occlusion=min(.98,.55*lowAngle+.24*reach+.30*(1.-leeSlope));
      vec3 opening=vec3(.10,.237,.387)*(.61+.77*leeSlope);
      vec3 lakeLight=opening*min(reflected,vec3(1.1))+.38*max(vec3(0.),reflected-1.1);
      reflected=mix(reflected,lakeLight,occlusion*clearWater);
    #endif
    vec3 trace=normalize(mix(vec3(-V.x,abs(V.y),-V.z),R,.54+.45*bore));
    vec2 city=buildings(uv,trace);
    if(city.x>.005) {
      vec3 hit=vPoint+trace*city.y/max(.05,length(trace.xz));
      // Vertical strips of cool glazing and warm windows follow the
      // reflected facade. The footprint fallback also works off screen.
      // Group fallback colours by the reflected bearing. Quantising both
      // ground axes would project a checkerboard onto the river whenever
      // the screen-space colour source is off or a tower is out of frame.
      vec2 az=hit.xz-cameraPosition.xz;
      float bearing=.5+atan(az.y,az.x+.0001)*.15915494;
      float bay=bearing*192.;
      float id=floor(bay);
      float tint=fract(52.982*fract(id*.06711056+.117));
      float stripe=fract(floor(bay*8.)*.6142);
      float night=1.-smoothstep(.11,.81,daylight);
      float windows=smoothstep(.48,.97,fract(tint*7.12+.36*floor(hit.y*.261)+stripe*.83))
        *smoothstep(.45,11.2,hit.y);
      vec3 tower=mix(vec3(.066,.089,.123),vec3(.21,.206,.184),tint)*(.061+.939*daylight)
        *(.84+.29*stripe);
      tower+=mix(vec3(.2,.39,.62),vec3(.89,.54,.209),tint)*(.094+.78*night)*windows*windows;
      #ifndef WATER_LOW
        if(useCityColour) {
          vec4 projected=worldClip*vec4(hit,1.);
          vec2 coord=.5+.5*projected.xy/max(.001,projected.w);
          vec2 edge=abs(coord-.5);
          float fade=(1.-smoothstep(.42,.5,max(edge.x,edge.y)))*step(.01,projected.w);
          vec3 scene=textureLod(cityColour,coord,0.).rgb;
          // The coarse height lookup covers some open water beside a hull.
          // An untouched color sample contains only the horizon clear color.
          // Preserve the sky reflection in those holes, including at night.
          vec3 contrast=scene-horizon;
          float solid=smoothstep(0.0000009,0.000054,dot(contrast,contrast));
          tower=mix(tower,min(scene,vec3(3.8))*(.93+night*.56),.86*fade);
          tower=mix(tower,reflected,(1.-solid)*fade);
        }
      #endif
      reflected=mix(reflected,tower,.93*city.x);
    }
    #if !defined(WATER_LOW) && !defined(SPLASH) && !defined(TSUNAMI)
      vec3 flatRay=vec3(-V.x,abs(V.y),-V.z);
      reflected=mirrorHarbor((R-flatRay)*range*(.237+.181*storm),reflected,daylight);
    #endif
    float hullShade=vessel(R,reflected);
    vec3 H=normalize(sun+V);
    float nh=clamp(dot(N,H),0.,1.);
    float rough=.025+.034*ripple+.059*bore+.038*storm;
    float a2=rough*rough;
    float div=1.-nh*nh*(1.-a2);
    float glints=.008*a2/(div*div*max(.16,nv));
    glints+=.19*pow(max(dot(R,sun),0.),34.);
    float sunPower=smoothstep(.08,.54,daylight)*(1.-.975*storm);
    vec3 light=L*glints*visibility*smoothstep(0.,.21,facing)*sunPower;
    vec3 deep=mix(vec3(.008,.027,.039),vec3(.034,.074,.077),tide.b);
    deep=mix(deep,vec3(.023,.041,.035),bank*.53);
    #ifdef LAKE_FETCH
      // Silt and shallow blue-green water along the sand shelf. Read the
      // existing foreshore mask in the upwind directions, without a new map.
      float shoal=1.-min(chart(uv+mapScale*vec2(-26.,11.)).a,chart(uv+mapScale*vec2(-35.,-15.)).a);
      shoal*=local.a*(.76+.37*fetch.g);
      vec3 basin=mix(vec3(.004,.045,.088),vec3(.023,.137,.149),shoal);
      deep=mix(deep,basin*(.64+.72*tide.b),clearWater);
    #endif
    #ifdef BURJ_LAKE
      // An excavated bed houses the pumps below the shallower turquoise shelf.
      vec3 lagoon=mix(vec3(.010,.178,.211),vec3(.026,.344,.389),.8*tide.b+.20*bank);
      lagoon*=mix(vec3(1.),vec3(.65,.56,.64),wake.w);
      deep=mix(deep,lagoon*(.77+.33*cloud)*(1.-.81*wake.z),basin*(1.-.74*storm));
    #endif
    vec3 body=deep*(.56+.81*visibility*facing);
    float transmitted=pow(max(0.,-dot(V,sun)),2.);
    vec3 aerated=mix(vec3(.008,.046,.059),vec3(.028,.141,.143),crest);
    aerated*=.29+visibility*facing+.62*cloud+transmitted*crest;
    float illumination=(.062+.938*daylight)*(1.-.39*storm)+flash*.81;
    body=mix(body,aerated,bore)*illumination;
    vec3 water=(mix(body,reflected,fresnel)+light)*shade*(1.-hullShade);
    float density=air+1.02*(cloud-.5)+.76*(lace-.69);
    float foam=smoothstep(.37,1.,density)*smoothstep(.045,.35,air);
    vec3 froth=mix(vec3(.29,.428,.48),vec3(.926,.977,1.),clamp(density,0.,1.));
    froth*=(vec3(.44,.518,.625)+L*(.25+.66*facing)*visibility)
      *illumination*(.36+.50*cloud+.32*lace)*(.23+.77*shade);
    #ifdef BURJ_LAKE
      vec3 lamps=vec3(1.,.692,.312)*wake.y*(1.-smoothstep(.18,.94,daylight));
      water+=lamps*.93;
      froth+=lamps*.77;
    #endif
    ${reflectedFlame}
    gl_FragColor=vec4(mix(water,froth,foam),1.);
` + output

export const sprayFragment = common + /* glsl */`
  varying vec4 vMist;
  varying vec3 vSpray,vDroplet;
  varying vec2 vUV;
  void main() {
    vec2 uv=vUV*.5+.5;
    vec2 st=vUV*vec2(.19,.127)+vMist.yz-vec2(.06,.32)*vMist.w;
    vec4 roll=texture2D(waves,st,-.75);
    vec4 spray=texture2D(waves,(st+.062*roll.rg)*vec2(4.9,2.6),-.6);
    float width=1.-.26*uv.y;
    float skew=(roll.r-.5)*.56+vMist.z*(spray.g-.5)*.26;
    float x=(vUV.x+skew*vSpray.x)/width;
    float density=1.-x*x-vUV.y*vUV.y;
    float ragged=.66*roll.b+.34*spray.b+.41*(spray.a-.7);
    float edge=smoothstep(.0,.21,1.-max(abs(vUV.x),abs(vUV.y)));
    float fume=smoothstep(.02,.87,density+(ragged-.58)*1.61);
    float streams=.17+smoothstep(.27,.91,ragged)*1.09;
    float jet=fume*(.22+.64*streams)*(.85-.22*vSpray.z);
    float alpha=mix(smoothstep(.03,.87,density),jet,vSpray.x)*edge*vMist.x;
    vec3 sky=mix(vec3(.33,.518,.62),vec3(.78,.874,.9),clamp(.63*ragged+.27*uv.y,0.,1.));
    vec3 tint=sky*(.82-.48*vSpray.y)+sunTint()*(.42+.31*uv.y-.29*storm);
    tint*=(.063+.94*daylight)*(1.-.29*storm)+flash;
    for(int i=0;i<WATER_LIGHTS;i++){
      if(i>=waterCount)break;
      vec3 delta=waterSources[i].xyz-vDroplet;
      float r2=waterSources[i].w*waterSources[i].w;
      tint+=waterFlux[i]*(.37+.53*roll.b)*r2/(r2+dot(delta,delta));
    }
    gl_FragColor=vec4(tint,alpha);
` + output

